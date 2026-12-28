// CF Attach. One native message in, one reply out. No HTTP client or server.
package main

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"time"
)

const origin = "chrome-extension://ieckgllagiikdboflafdlefjcbalpcih/"
const maxResponse = 800000

var validID = regexp.MustCompile("^[0-9a-f]{64}$")

type descriptor struct {
	ID    string `json:"id"`
	Token string `json:"token"`
}

func readFrame(from io.Reader, limit uint32) ([]byte, error) {
	var size uint32
	if err := binary.Read(from, binary.LittleEndian, &size); err != nil {
		return nil, err
	}
	if size == 0 || size > limit {
		return nil, errors.New("invalid length")
	}
	buf := make([]byte, size)
	_, err := io.ReadFull(from, buf)
	return buf, err
}
func frame(out io.Writer, msg []byte) error {
	if err := binary.Write(out, binary.LittleEndian, uint32(len(msg))); err != nil {
		return err
	}
	_, err := out.Write(msg)
	return err
}
func descriptorAt(name string) (descriptor, error) {
	var d descriptor
	f, err := os.Open(name)
	if err != nil {
		return d, err
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, 512))
	if err != nil || json.Unmarshal(data, &d) != nil || !validID.MatchString(d.ID) || !validID.MatchString(d.Token) {
		return d, errors.New("bad session")
	}
	return d, nil
}

type openPipe func(string) (io.ReadWriteCloser, error)

func forward(path, kind string, open openPipe) []byte {
	offline := []byte("{\"state\":\"offline\"}")
	d, err := descriptorAt(path)
	if err != nil {
		return offline
	}
	pipe, err := open(d.ID)
	if err != nil {
		return offline
	}
	defer pipe.Close()
	if _, err = io.WriteString(pipe, d.Token+" "+kind+"\n"); err != nil {
		return offline
	}
	answer, err := readFrame(pipe, maxResponse)
	if err != nil || !json.Valid(answer) {
		return offline
	}
	// Never return a file from a window that lost ownership mid-request.
	latest, err := descriptorAt(path)
	if err != nil || latest != d {
		return offline
	}
	return answer
}

func serve(args []string, in io.Reader, out io.Writer, path string, open openPipe) error {
	if len(args) < 1 || (args[0] != origin && args[0]+"/" != origin) {
		return errors.New("wrong caller")
	}
	data, err := readFrame(in, 128)
	if err != nil {
		return err
	}
	var request struct{ Kind string }
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	if !json.Valid(data) || decoder.Decode(&request) != nil || (request.Kind != "status" && request.Kind != "attach") {
		return errors.New("invalid request")
	}
	return frame(out, forward(path, request.Kind, open))
}
func main() {
	time.AfterFunc(4*time.Second, func() { os.Exit(1) })
	local := os.Getenv("LOCALAPPDATA")
	if !filepath.IsAbs(local) {
		os.Exit(1)
	}
	err := serve(os.Args[1:], os.Stdin, os.Stdout, filepath.Join(local, "CFAttach", "active.json"),
		func(id string) (io.ReadWriteCloser, error) {
			return os.OpenFile("\\\\.\\pipe\\cfattach-"+id, os.O_RDWR, 0)
		})
	if err != nil {
		os.Exit(1)
	}
}
