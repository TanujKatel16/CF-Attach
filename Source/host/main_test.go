package main

import (
	"bytes"
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

type fakePipe struct {
	*bytes.Reader
	received bytes.Buffer
}

func (p *fakePipe) Write(b []byte) (int, error) { return p.received.Write(b) }
func (p *fakePipe) Close() error                { return nil }
func packet(body string) *bytes.Buffer          { b := new(bytes.Buffer); frame(b, []byte(body)); return b }
func TestMessaging(t *testing.T) {
	path := filepath.Join(t.TempDir(), "active.json")
	d := descriptor{strings.Repeat("a", 64), strings.Repeat("b", 64)}
	marker, _ := json.Marshal(d)
	os.WriteFile(path, marker, 0600)
	for _, kind := range []string{"status", "attach"} {
		want := "{\"state\":\"ready\",\"name\":\"abc.cpp\"}"
		pipe := &fakePipe{Reader: bytes.NewReader(packet(want).Bytes())}
		out := new(bytes.Buffer)
		err := serve([]string{origin, "--parent-window=0"}, packet("{\"kind\":\""+kind+"\"}"), out, path, func(id string) (io.ReadWriteCloser, error) {
			if id != d.ID {
				t.Fatal("wrong pipe")
			}
			return pipe, nil
		})
		if err != nil || pipe.received.String() != d.Token+" "+kind+"\n" || !bytes.Equal(out.Bytes(), packet(want).Bytes()) {
			t.Fatalf("message mismatch %v", err)
		}
	}
}
func TestRefuseBadInput(t *testing.T) {
	for _, c := range []struct{ caller, body string }{
		{"https://codeforces.com", "{\"kind\":\"attach\"}"},
		{origin, "{\"kind\":\"read\"}"}, {origin, "{\"kind\":\"attach\",\"path\":\"foo\"}"},
		{origin, strings.Repeat("!", 300)}, {origin, ""}, {origin, "{\"kind\":\"attach\"}{}"},
	} {
		if serve([]string{c.caller}, packet(c.body), io.Discard, "", nil) == nil {
			t.Fatal("accepted bad input")
		}
	}
}
func TestSessionChanged(t *testing.T) {
	path := filepath.Join(t.TempDir(), "active.json")
	marker, _ := json.Marshal(descriptor{strings.Repeat("a", 64), strings.Repeat("b", 64)})
	os.WriteFile(path, marker, 0600)
	result := forward(path, "attach", func(id string) (io.ReadWriteCloser, error) {
		os.Remove(path)
		return &fakePipe{Reader: bytes.NewReader(packet("{\"state\":\"ready\"}").Bytes())}, nil
	})
	if !bytes.Contains(result, []byte("offline")) {
		t.Fatal("stale file returned")
	}
}
func TestHostileMarker(t *testing.T) {
	path := filepath.Join(t.TempDir(), "active.json")
	marker, _ := json.Marshal(descriptor{"../../invalid", strings.Repeat("b", 64)})
	os.WriteFile(path, marker, 0600)
	if !bytes.Contains(forward(path, "status", nil), []byte("offline")) {
		t.Fatal("invalid pipe accepted")
	}
}
