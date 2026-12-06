package shellytest

import (
	"net"
	"net/http"
	"testing"
)

func TestServerListensOffTheProbeAddress(t *testing.T) {
	server := Server(t, http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	host, _, err := net.SplitHostPort(server.Listener.Addr().String())
	if err != nil || host != "127.0.0.2" {
		t.Fatalf("fake device on %s; want 127.0.0.2 so probes of 127.0.0.1 miss it", server.Listener.Addr())
	}
}
