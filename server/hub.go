package main

import (
	"bufio"
	"bytes"
	"crypto/sha1"
	"encoding/base64"
	"encoding/binary"
	"errors"
	"io"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

// Пересыльщик сообщений поверх WebSocket (RFC 6455), без сторонних библиотек.
// От браузера: "S<тема>" подписаться, "U<тема>" отписаться, "P<тема>\n<текст>" отправить остальным подписчикам.
// Браузеру: "<тема>\n<текст>".
const maxMessage = 64 << 10

type client struct {
	conn   net.Conn
	out    chan []byte
	topics map[string]bool
	once   sync.Once
}

func (c *client) close() { c.once.Do(func() { c.conn.Close() }) }

type hub struct {
	mu      sync.RWMutex
	clients map[*client]bool
	hello   func() []byte
}

func newHub(hello func() []byte) *hub { return &hub{clients: map[*client]bool{}, hello: hello} }

func frame(op byte, data []byte) []byte {
	b := []byte{0x80 | op}
	switch n := len(data); {
	case n < 126:
		b = append(b, byte(n))
	case n < 65536:
		b = binary.BigEndian.AppendUint16(append(b, 126), uint16(n))
	default:
		b = binary.BigEndian.AppendUint64(append(b, 127), uint64(n))
	}
	return append(b, data...)
}

func readFrame(r *bufio.Reader) (fin bool, op byte, data []byte, err error) {
	var h [2]byte
	if _, err = io.ReadFull(r, h[:]); err != nil {
		return
	}
	fin, op = h[0]&0x80 != 0, h[0]&0x0f
	n := uint64(h[1] & 0x7f)
	if n == 126 {
		var b [2]byte
		if _, err = io.ReadFull(r, b[:]); err != nil {
			return
		}
		n = uint64(binary.BigEndian.Uint16(b[:]))
	} else if n == 127 {
		var b [8]byte
		if _, err = io.ReadFull(r, b[:]); err != nil {
			return
		}
		n = binary.BigEndian.Uint64(b[:])
	}
	if h[1]&0x80 == 0 || n > maxMessage {
		return fin, op, nil, errors.New("недопустимый кадр")
	}
	var mask [4]byte
	if _, err = io.ReadFull(r, mask[:]); err != nil {
		return
	}
	data = make([]byte, n)
	if _, err = io.ReadFull(r, data); err != nil {
		return
	}
	for i := range data {
		data[i] ^= mask[i&3]
	}
	return
}

func (h *hub) serve(w http.ResponseWriter, r *http.Request) {
	key := r.Header.Get("Sec-WebSocket-Key")
	hj, ok := w.(http.Hijacker)
	if key == "" || !ok || !strings.EqualFold(r.Header.Get("Upgrade"), "websocket") {
		http.Error(w, "websocket", http.StatusBadRequest)
		return
	}
	conn, rw, err := hj.Hijack()
	if err != nil {
		return
	}
	conn.SetDeadline(time.Time{})
	sum := sha1.Sum([]byte(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"))
	conn.Write([]byte("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + base64.StdEncoding.EncodeToString(sum[:]) + "\r\n\r\n"))

	c := &client{conn: conn, out: make(chan []byte, 256), topics: map[string]bool{}}
	h.mu.Lock()
	h.clients[c] = true
	h.mu.Unlock()
	stop := make(chan struct{})
	defer func() { h.mu.Lock(); delete(h.clients, c); h.mu.Unlock(); close(stop); c.close() }()

	go func() { // запись и проверка, что телефон ещё на связи
		ping := time.NewTicker(5 * time.Second)
		defer ping.Stop()
		for {
			var b []byte
			select {
			case b = <-c.out:
			case <-ping.C:
				b = frame(9, nil)
			case <-stop:
				return
			}
			conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
			if _, err := conn.Write(b); err != nil {
				c.close()
				return
			}
		}
	}()
	c.out <- frame(1, append([]byte("$hello\n"), h.hello()...))

	var msg []byte
	for {
		conn.SetReadDeadline(time.Now().Add(20 * time.Second))
		fin, op, data, err := readFrame(rw.Reader)
		if err != nil {
			return
		}
		switch op {
		case 0, 1, 2:
			if msg = append(msg, data...); len(msg) > maxMessage {
				return
			}
			if fin {
				h.handle(c, msg)
				msg = nil
			}
		case 8:
			return
		case 9:
			c.push(frame(10, data), false)
		}
	}
}

// Повторяет приветствие страницам на самом ноутбуке: в нём число телефонов, открывших игру
func (h *hub) refresh() {
	b := frame(1, append([]byte("$hello\n"), h.hello()...))
	h.mu.RLock()
	defer h.mu.RUnlock()
	for c := range h.clients {
		if isLoopback(c.conn.RemoteAddr().String()) {
			c.push(b, false)
		}
	}
}

func (c *client) push(b []byte, droppable bool) {
	if droppable && len(c.out) > 24 { // телефон не успевает: положение игроков устареет, пропускаем
		return
	}
	select {
	case c.out <- b:
	default:
		c.close()
	}
}

func (h *hub) handle(from *client, m []byte) {
	if len(m) < 2 {
		return
	}
	switch rest := m[1:]; m[0] {
	case 'S':
		h.mu.Lock()
		if len(from.topics) < 32 {
			from.topics[string(rest)] = true
		}
		h.mu.Unlock()
	case 'U':
		h.mu.Lock()
		delete(from.topics, string(rest))
		h.mu.Unlock()
	case 'P':
		topic, _, ok := bytes.Cut(rest, []byte("\n"))
		if !ok {
			return
		}
		b, name := frame(1, rest), string(topic)
		h.mu.RLock()
		for c := range h.clients {
			if c != from && c.topics[name] {
				c.push(b, strings.HasSuffix(name, "/g"))
			}
		}
		h.mu.RUnlock()
	}
}
