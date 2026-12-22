// Программа для ноутбука ведущего: раздаёт игру телефонам по Wi-Fi и пересылает сообщения партии.
// Интернет не нужен. Папка site/ вкладывается внутрь программы при сборке (см. build.sh).
package main

import (
	"embed"
	"encoding/json"
	"flag"
	"fmt"
	"io/fs"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path"
	"runtime"
	"slices"
	"strings"
	"time"
)

//go:embed all:site
var site embed.FS

var types = map[string]string{".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".md": "text/plain; charset=utf-8"}

// Адреса ноутбука в местных сетях. Первым — тот, через который идёт основной маршрут.
func lanAddresses() []string {
	var list []string
	seen := map[string]bool{}
	add := func(ip net.IP) {
		if v4 := ip.To4(); v4 != nil && !v4.IsLoopback() && !v4.IsLinkLocalUnicast() && !seen[v4.String()] {
			seen[v4.String()] = true
			list = append(list, v4.String())
		}
	}
	if c, err := net.Dial("udp4", "8.8.8.8:53"); err == nil { // пакеты не отправляются, только выбор маршрута
		add(c.LocalAddr().(*net.UDPAddr).IP)
		c.Close()
	}
	ifaces, _ := net.Interfaces()
	for pass := 0; pass < 2; pass++ { // виртуальные адаптеры — в конец
		for _, f := range ifaces {
			name := strings.ToLower(f.Name)
			virtual := strings.Contains(name, "virtual") || strings.Contains(name, "vethernet") || strings.Contains(name, "vmware") || strings.Contains(name, "docker") || strings.Contains(name, "wsl")
			if f.Flags&net.FlagUp == 0 || virtual != (pass == 1) {
				continue
			}
			addrs, _ := f.Addrs()
			for _, a := range addrs {
				if n, ok := a.(*net.IPNet); ok {
					add(n.IP)
				}
			}
		}
	}
	return list
}

func openBrowser(url string) {
	switch runtime.GOOS {
	case "windows":
		exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
	case "darwin":
		exec.Command("open", url).Start()
	}
}

func main() {
	port := flag.Int("port", 8080, "порт")
	quiet := flag.Bool("quiet", false, "не открывать браузер")
	allow := flag.Bool("allow", false, "открыть доступ в брандмауэре Windows (нужны права администратора)")
	flag.Parse()
	if *allow {
		if err := addFirewallRule(); err != nil {
			fmt.Println(err)
			os.Exit(1)
		}
		return
	}

	root, _ := fs.Sub(site, "site")
	var ln net.Listener
	var err error
	for i := 0; i < 10; i++ {
		if ln, err = net.Listen("tcp4", fmt.Sprintf(":%d", *port+i)); err == nil {
			*port += i
			break
		}
	}
	if err != nil {
		fmt.Println("Не удалось запустить игру:", err)
		fmt.Println("Нажмите Enter, чтобы закрыть окно.")
		fmt.Scanln()
		os.Exit(1)
	}
	urls := func() []string {
		var out []string
		for _, ip := range lanAddresses() {
			out = append(out, fmt.Sprintf("http://%s:%d", ip, *port))
		}
		if len(out) == 0 {
			out = append(out, fmt.Sprintf("http://localhost:%d", *port))
		}
		return out
	}

	guests := &guestBook{seen: map[string]bool{}}
	hub := newHub(func() []byte {
		b, _ := json.Marshal(map[string]any{"urls": urls(), "seen": guests.count(), "win": runtime.GOOS == "windows"})
		return b
	})
	mux := http.NewServeMux()
	mux.HandleFunc("/ws", hub.serve)
	mux.HandleFunc("/allow", func(w http.ResponseWriter, r *http.Request) {
		// Только с этого ноутбука и только со страницы самой игры
		if r.Method != http.MethodPost || !isLoopback(r.RemoteAddr) || r.Header.Get("Origin") != "http://"+r.Host {
			http.Error(w, "нельзя", http.StatusForbidden)
			return
		}
		if err := askFirewall(); err != nil {
			http.Error(w, err.Error(), http.StatusConflict)
		}
	})
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		name := strings.TrimPrefix(path.Clean(r.URL.Path), "/")
		if name == "" {
			name = "index.html"
			if ip := remoteIP(r.RemoteAddr); !isLoopback(r.RemoteAddr) && !slices.Contains(lanAddresses(), ip) && guests.add(ip) {
				fmt.Println("Игру открыл телефон", ip)
				hub.refresh()
			}
		}
		data, err := fs.ReadFile(root, name)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		if t := types[path.Ext(name)]; t != "" { // не полагаемся на настройки Windows
			w.Header().Set("Content-Type", t)
		}
		w.Header().Set("Cache-Control", "no-cache")
		w.Write(data)
	})

	home := fmt.Sprintf("http://localhost:%d/#host", *port)
	fmt.Println("Особняк живых слов: игра запущена на этом ноутбуке.")
	fmt.Println()
	fmt.Println("  Страница ведущего:   ", home)
	for _, u := range urls() {
		fmt.Println("  Адрес для телефонов: ", u)
	}
	fmt.Println()
	fmt.Println("Телефоны и ноутбук должны быть в одной сети Wi-Fi. Интернет не нужен.")
	fmt.Println("Если Windows спросит про сеть, нажмите «Разрешить доступ», отметив и частные, и общественные сети.")
	fmt.Println("Когда телефон откроет игру, здесь появится строка. Нет строки — телефон не дошёл до ноутбука:")
	fmt.Println("на странице ведущего раскройте «Телефон не открывает страницу?».")
	fmt.Println("Не закрывайте это окно до конца праздника.")
	if !*quiet {
		go func() { time.Sleep(400 * time.Millisecond); openBrowser(home) }()
	}
	srv := &http.Server{Handler: mux, ReadHeaderTimeout: 10 * time.Second}
	if err := srv.Serve(ln); err != nil {
		fmt.Println(err)
	}
}
