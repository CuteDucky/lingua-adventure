package main

import (
	"errors"
	"fmt"
	"net"
	"os"
	"os/exec"
	"runtime"
	"strings"
	"sync"
)

// Кто уже открывал игру: помогает понять, дошёл ли телефон до ноутбука.
type guestBook struct {
	mu   sync.Mutex
	seen map[string]bool
}

func (g *guestBook) add(ip string) bool {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.seen[ip] {
		return false
	}
	g.seen[ip] = true
	return true
}
func (g *guestBook) count() int { g.mu.Lock(); defer g.mu.Unlock(); return len(g.seen) }

func remoteIP(addr string) string { h, _, _ := net.SplitHostPort(addr); return h }
func isLoopback(addr string) bool {
	ip := net.ParseIP(remoteIP(addr))
	return ip != nil && ip.IsLoopback()
}

const ruleName = "LinguaMansion"

// Разрешает входящие подключения только этой программе, только на её порты и только из местной сети.
// Запрещающие правила Windows сильнее разрешающих, поэтому прежние правила этой же программы сначала убираем:
// они появляются, если в вопросе Windows о сети нажать «Отмена».
func addFirewallRule() error {
	self, err := os.Executable()
	if err != nil {
		return err
	}
	exec.Command("netsh", "advfirewall", "firewall", "delete", "rule", "name=all", "program="+self).Run()
	exec.Command("netsh", "advfirewall", "firewall", "delete", "rule", "name="+ruleName).Run()
	out, err := exec.Command("netsh", "advfirewall", "firewall", "add", "rule", "name="+ruleName, "dir=in", "action=allow",
		"program="+self, "protocol=TCP", "localport=8080-8089", "remoteip=localsubnet", "profile=any", "enable=yes").CombinedOutput()
	if err != nil {
		return fmt.Errorf("брандмауэр: %v %s", err, out)
	}
	return nil
}

// Запускает саму себя с правами администратора: Windows покажет свой вопрос, решает человек.
func askFirewall() error {
	if runtime.GOOS != "windows" {
		return errors.New("Это нужно только на Windows.")
	}
	self, err := os.Executable()
	if err != nil {
		return err
	}
	path := strings.ReplaceAll(self, "'", "''")
	script := "$ErrorActionPreference='Stop'; $p = Start-Process -FilePath '" + path + "' -ArgumentList '-allow' -Verb RunAs -Wait -PassThru -WindowStyle Hidden; exit $p.ExitCode"
	if err := exec.Command("powershell", "-NoProfile", "-NonInteractive", "-Command", script).Run(); err != nil {
		return errors.New("Доступ не открыт: Windows не получила разрешение.")
	}
	return nil
}
