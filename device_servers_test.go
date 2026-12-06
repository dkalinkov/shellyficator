package main

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

// Packages that stand up fake Shelly devices must not call httptest.NewServer
// or httptest.NewUnstartedServer. Those helpers bind 127.0.0.1, and the
// resulting listener answers workstation readiness probes as device traffic.
// internal/oidc is exempt: its test provider has to be on 127.0.0.1 because
// HTTP issuers are accepted only for localhost, 127.0.0.1, and ::1.
func TestFakeDeviceServersAreOffTheProbeAddress(t *testing.T) {
	_, filename, _, _ := runtime.Caller(0)
	root := filepath.Join(filepath.Dir(filename), "internal")
	started := "httptest.New" + "Server("
	unstarted := "httptest.New" + "UnstartedServer("
	err := filepath.WalkDir(root, func(path string, entry os.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if entry.IsDir() {
			if entry.Name() == "oidc" && filepath.Base(filepath.Dir(path)) == "internal" {
				return filepath.SkipDir
			}
			return nil
		}
		if !strings.HasSuffix(entry.Name(), "_test.go") {
			return nil
		}
		text, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		rel, err := filepath.Rel(filepath.Dir(filename), path)
		if err != nil {
			return err
		}
		for lineNo, line := range strings.Split(string(text), "\n") {
			if strings.Contains(line, started) || strings.Contains(line, unstarted) {
				t.Errorf("%s:%d: %s binds 127.0.0.1, where workstation readiness probes are answered as device traffic. Start the fake device with shellyficator/internal/shellytest.Server.", rel, lineNo+1, strings.TrimSpace(line))
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}
