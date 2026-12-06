// Package shellytest starts fake Shelly devices for tests.
package shellytest

import (
	"net"
	"net/http"
	"net/http/httptest"
	"testing"
)

// Server listens on 127.0.0.2. httptest.NewServer binds 127.0.0.1, where
// workstation readiness probes are answered as Shelly device traffic.
func Server(t *testing.T, handler http.Handler) *httptest.Server {
	t.Helper()
	server := httptest.NewUnstartedServer(handler)
	if err := server.Listener.Close(); err != nil {
		t.Fatal(err)
	}
	listener, err := net.Listen("tcp", "127.0.0.2:0")
	if err != nil {
		t.Fatal(err)
	}
	server.Listener = listener
	server.Start()
	t.Cleanup(server.Close)
	return server
}
