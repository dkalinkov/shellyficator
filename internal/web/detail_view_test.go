package web

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"net/url"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"shellyficator/internal/domain"

	"golang.org/x/net/html"

	"ganigeorgiev.com/pocketbase/pocketbase/core"
	"ganigeorgiev.com/pocketbase/pocketbase/tools/router"
)

func detailEvent(s *testServer, id, method, action string, form url.Values) (*core.RequestEvent, *httptest.ResponseRecorder) {
	response := httptest.NewRecorder()
	request := httptest.NewRequest(method, "/devices/"+id+action, strings.NewReader(form.Encode()))
	request.SetPathValue("id", id)
	if method == "POST" {
		request.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	}
	return &core.RequestEvent{App: s.store.App, Event: router.Event{Request: request, Response: response}}, response
}

func TestDeviceDetailChannelOrderAndReadings(t *testing.T) {
	device := domain.Device{
		Reachable: true, StatusAvailable: true, ConfigAvailable: true,
		Status: map[string]any{
			"switch:3":  map[string]any{"output": true, "temperature": map[string]any{"tC": nil}},
			"switch:10": map[string]any{"output": false},
			"input:9":   map[string]any{"state": nil},
			"input:10":  map[string]any{"state": false},
			"wifi":      map[string]any{"rssi": 0.0},
			"sys":       map[string]any{"uptime": 0.0},
		},
		Config: map[string]any{
			"switch:3": map[string]any{"input_id": 9.0, "in_mode": "detached"},
			"input:9":  map[string]any{"type": "button"},
			"input:10": map[string]any{"type": "switch"},
		},
	}
	view := detailDevice(device, device.Config, domain.ConfigurationComparison{}, map[string]string{"input:9": "Physical switch note"})
	if len(view.Outputs) != 2 || len(view.Inputs) != 2 || view.Outputs[0].Key != "switch:3" || view.Outputs[1].Key != "switch:10" {
		t.Fatalf("incorrect grouping/order: %+v", view)
	}
	if view.Inputs[0].State != "Not reported" || view.Inputs[1].State != "Off" || view.Outputs[0].State != "On" || view.Outputs[1].State != "Off" {
		t.Fatalf("incorrect channel states: %+v", view)
	}
	if view.Inputs[0].Notes != "Physical switch note" {
		t.Fatal("note missing from its physical input")
	}
	if !slices.Contains(view.Outputs[0].Values, Metric{"Temperature", "Not reported"}) {
		t.Fatalf("null temperature: %+v", view.Outputs[0].Values)
	}
	summary := map[string]string{}
	for _, metric := range view.Summary {
		summary[metric.Label] = metric.Value
	}
	if summary["Wi-Fi signal"] != "0" || summary["Uptime"] != "0s" {
		t.Fatalf("zero reading lost: %+v", summary)
	}

	for _, test := range []struct {
		name      string
		reachable bool
		statusOK  bool
	}{
		{"offline with a saved status", false, true},
		{"reachable but status failed", true, false},
	} {
		t.Run(test.name, func(t *testing.T) {
			reading := device
			reading.Reachable, reading.StatusAvailable = test.reachable, test.statusOK
			result := detailDevice(reading, device.Config, domain.ConfigurationComparison{}, nil)
			output := result.Outputs[0]
			if output.State != "Unavailable" || output.StateTone != "muted" || !slices.Contains(output.Values, Metric{"Temperature", "Unavailable"}) {
				t.Fatalf("cached status presented as current: %+v", output)
			}
			for _, metric := range result.Summary {
				if metric.Label == "Wi-Fi signal" && metric.Value != "Unavailable" {
					t.Fatalf("cached signal presented as current: %+v", metric)
				}
			}
		})
	}
}

func TestDeviceDetailRendersFailureAndEmptyStates(t *testing.T) {
	s, id := refreshTestServer(t, func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(404) })
	for _, test := range []struct {
		name   string
		mutate func(*core.Record)
		want   string
	}{
		{"ordinary", func(r *core.Record) { r.Set("name", "Kitchen <lamp>") }, "Kitchen &lt;lamp&gt;"},
		{"offline", func(r *core.Record) { r.Set("reachable", false) }, "Offline"},
		{"configuration failed", func(r *core.Record) { r.Set("reachable", true); r.Set("config_available", false) }, "Comparison unavailable"},
		{"missing baseline", func(r *core.Record) { r.Set("baseline", "") }, "Set approved baseline"},
		{"empty", func(r *core.Record) { r.Set("status", nil); r.Set("config", nil) }, "No channel data yet"},
	} {
		t.Run(test.name, func(t *testing.T) {
			r, _ := s.record(id)
			test.mutate(r)
			if err := s.store.App.Save(r); err != nil {
				t.Fatal(err)
			}
			event, response := detailEvent(s, id, "GET", "", nil)
			if err := s.detail(event); err != nil {
				t.Fatal(err)
			}
			body := response.Body.String()
			if response.Code != 200 || !strings.Contains(body, test.want) {
				t.Fatalf("render failed: %d %s", response.Code, body)
			}
			if test.name == "ordinary" && !strings.Contains(body, `id="note-input:0"`) {
				t.Fatal("input note editor target missing")
			}
		})
	}
}

func TestDeviceDetailRendersSavedSettingsWithoutMutingLiveChannels(t *testing.T) {
	s, id := refreshTestServer(t, func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(404) })
	record, _ := s.record(id)
	record.Set("status", map[string]any{
		"switch:0":      map[string]any{"output": true},
		"temperature:0": map[string]any{"tC": 0},
	})
	record.Set("config", map[string]any{
		"switch:0":      map[string]any{"initial_state": "off"},
		"temperature:0": map[string]any{"enable": false},
	})
	if err := s.store.App.Save(record); err != nil {
		t.Fatal(err)
	}
	if err := s.store.SaveChannelNote(id, "temperature:0", "Sensor note"); err != nil {
		t.Fatal(err)
	}
	for _, test := range []struct {
		name            string
		configAvailable bool
	}{
		{"failed configuration", false},
		{"current configuration", true},
	} {
		t.Run(test.name, func(t *testing.T) {
			record.Set("config_available", test.configAvailable)
			if err := s.store.App.Save(record); err != nil {
				t.Fatal(err)
			}
			event, response := detailEvent(s, id, "GET", "", nil)
			if err := s.detail(event); err != nil {
				t.Fatal(err)
			}
			body := response.Body.String()
			if response.Code != http.StatusOK || strings.Contains(body, "Settings unavailable · showing saved copy") == test.configAvailable {
				t.Fatal("configuration availability warning did not follow the latest read")
			}
			for _, channel := range []struct{ key, reading, setting, note string }{
				{"switch:0", "On", "After power loss Off", "Add note"},
				{"temperature:0", "0 °C", "Enabled No", "Edit note"},
			} {
				card := renderedChannelArticle(body, channel.key)
				if card == "" || !strings.Contains(renderedText(card), channel.reading) || strings.Contains(card, "Unavailable") || !strings.Contains(renderedText(card), channel.setting) {
					t.Fatalf("%s lost its current reading or preserved setting: %s", channel.key, card)
				}
				_, noteLink, _ := strings.Cut(card, `href="#note-`)
				href, _, _ := strings.Cut(noteLink, `"`)
				href = "#note-" + href
				anchor, err := url.PathUnescape(href)
				if err != nil || anchor != "#note-"+channel.key || !strings.Contains(noteLink, channel.note) || renderedAttribute(body, "textarea", "note-"+channel.key, "name") != "notes" {
					t.Fatalf("%s note link lost its editor or saved-note state: %s", channel.key, noteLink)
				}
			}
		})
	}
}

func renderedChannelArticle(markup, key string) string {
	document, err := html.Parse(strings.NewReader(markup))
	if err != nil {
		return ""
	}
	for node := range document.Descendants() {
		if node.Type != html.TextNode || strings.TrimSpace(node.Data) != key {
			continue
		}
		for parent := range node.Ancestors() {
			if parent.Type == html.ElementNode && parent.Data == "article" {
				var result strings.Builder
				if html.Render(&result, parent) == nil {
					return result.String()
				}
			}
		}
	}
	return ""
}

func TestDeviceDetailReportedFaults(t *testing.T) {
	device := domain.Device{Reachable: true, StatusAvailable: true,
		Status: map[string]any{"switch:0": map[string]any{"output": false, "errors": []any{"overtemp"}}}}
	view := detailDevice(device, nil, domain.ConfigurationComparison{}, nil)
	if len(view.Faults) != 1 || !strings.Contains(view.Faults[0], "overtemp") {
		t.Fatalf("fault lost: %+v", view)
	}
	device.StatusAvailable = false
	if view = detailDevice(device, nil, domain.ConfigurationComparison{}, nil); len(view.Faults) != 0 {
		t.Fatalf("cached fault presented as current: %+v", view)
	}
}

func TestDeviceDetailKeepsSettingsWithTheirOwners(t *testing.T) {
	device := domain.Device{Reachable: true, StatusAvailable: true, ConfigAvailable: true,
		Config: map[string]any{
			"input:9":  map[string]any{"type": "button", "enable": false, "invert": true},
			"switch:0": map[string]any{"input_id": 9.0, "in_mode": "detached", "in_locked": true, "initial_state": "restore_last"},
			"switch:1": map[string]any{"in_mode": "follow", "in_locked": true, "initial_state": "off"},
		},
		Status: map[string]any{
			"switch:0": map[string]any{"output": true, "tC": 18.0, "temperature": map[string]any{"tC": 22.0}},
			"switch:1": map[string]any{"output": false, "tC": 0.0},
		},
	}
	view := detailDevice(device, nil, domain.ConfigurationComparison{}, nil)
	find := func(metrics []Metric, label string) (string, bool) {
		for _, metric := range metrics {
			if metric.Label == label {
				return metric.Value, true
			}
		}
		return "", false
	}
	input := view.Inputs[0].Input
	if input.Mode != "Detached" {
		t.Fatalf("input lost mapped relay behavior: %+v", input)
	}
	if locked, _ := find(input.Values, "Locked"); locked != "Yes" {
		t.Fatal("input lock state was hidden")
	}
	if enabled, _ := find(input.Values, "Enabled"); enabled != "No" {
		t.Fatal("disabled input state was hidden")
	}
	if _, exists := find(input.Values, "After power loss"); exists {
		t.Fatal("relay power-loss setting is duplicated under the input")
	}
	if powerLoss, _ := find(view.Outputs[0].Settings, "After power loss"); powerLoss != "Restore last" {
		t.Fatal("relay lost its power-loss setting")
	}
	for _, label := range []string{"Input behavior", "Input locked"} {
		if _, exists := find(view.Outputs[0].Settings, label); exists {
			t.Fatalf("mapped input setting duplicated on relay: %s", label)
		}
		if _, exists := find(view.Outputs[1].Settings, label); !exists {
			t.Fatalf("unmapped relay setting lost: %s", label)
		}
	}
	if len(view.Outputs[0].Values) != 1 || view.Outputs[0].Values[0].Value != "22 °C" || view.Outputs[1].Values[0].Value != "0 °C" {
		t.Fatalf("temperature aliases duplicated or zero reading lost: %+v", view.Outputs)
	}
}

func TestDeviceDetailShowsDistinctLastSeenTime(t *testing.T) {
	templates, err := parseTemplates()
	if err != nil {
		t.Fatal(err)
	}
	checked := time.Date(2026, 10, 2, 17, 0, 0, 500_000_000, time.UTC)
	for _, test := range []struct {
		name string
		seen time.Time
		show bool
	}{
		{"same displayed time", checked.Add(-100 * time.Millisecond), false},
		{"older successful contact", checked.Add(-24 * time.Hour), true},
		{"never seen", time.Time{}, false},
	} {
		t.Run(test.name, func(t *testing.T) {
			device := domain.Device{LastChecked: checked, LastSeen: test.seen}
			page := DevicePage{Detail: detailDevice(device, nil, domain.ConfigurationComparison{}, nil)}
			var body bytes.Buffer
			if err := templates.ExecuteTemplate(&body, "detail-connection", page); err != nil {
				t.Fatal(err)
			}
			if strings.Contains(renderedText(body.String()), "Last seen") != test.show {
				t.Fatalf("incorrect last contact visibility: %s", renderedText(body.String()))
			}
			if test.show {
				stamp := renderedAttribute(body.String(), "time", "", "datetime")
				got, err := time.Parse(time.RFC3339Nano, stamp)
				if err != nil || !got.Equal(test.seen) {
					t.Fatalf("last contact = %q, want %v", stamp, test.seen)
				}
			}
		})
	}
}

func TestSelectedDeviceRefreshPreservesHistoryAndIdentity(t *testing.T) {
	for _, mode := range []string{"success", "status-failed", "identity-mismatch"} {
		t.Run(mode, func(t *testing.T) {
			s, id := refreshTestServer(t, func(w http.ResponseWriter, r *http.Request) {
				if r.Method != "GET" {
					t.Errorf("device mutation attempted: %s", r.Method)
				}
				switch r.URL.Path {
				case "/shelly":
					mac := "AABBCCDDEEFF"
					if mode == "identity-mismatch" {
						mac = "FFEEDDCCBBAA"
					}
					_, _ = w.Write([]byte(`{"id":"test-device","mac":"` + mac + `","gen":4}`))
				case "/rpc/Shelly.GetStatus":
					if mode == "status-failed" {
						w.WriteHeader(503)
						return
					}
					_, _ = w.Write([]byte(`{"switch:0":{"output":true},"input:0":{"state":false}}`))
				default:
					t.Errorf("unexpected request during status-only refresh: %s", r.URL.Path)
					w.WriteHeader(404)
				}
			})
			before, err := s.store.Device(id)
			if err != nil {
				t.Fatal(err)
			}
			event, response := detailEvent(s, id, "POST", "/refresh", nil)
			if err := s.refreshDevice(event); err != nil {
				t.Fatal(err)
			}
			after, err := s.store.Device(id)
			if err != nil {
				t.Fatal(err)
			}
			snapshots, err := s.store.Snapshots(id)
			if err != nil {
				t.Fatal(err)
			}
			if after.BaselineID != before.BaselineID || len(snapshots) != 1 || snapshots[0].ID != before.BaselineID || !reflect.DeepEqual(after.Config, before.Config) || !after.LastCaptured.Equal(before.LastCaptured) {
				t.Fatal("refresh changed configuration, baseline or snapshots")
			}
			if after.MAC != "AABBCCDDEEFF" {
				t.Fatal("identity mismatch rebound device")
			}
			notice := map[string]string{"success": "Status refreshed.", "status-failed": "Device reached, but status could not be read.", "identity-mismatch": "Refresh failed. Check device access."}[mode]
			location, err := url.Parse(response.Header().Get("Location"))
			if err != nil || response.Code != http.StatusSeeOther || location.Path != "/devices/"+id || location.Query().Get("notice") != notice {
				t.Fatalf("unexpected refresh response: status=%d location=%v err=%v", response.Code, location, err)
			}
			output, _ := after.Status["switch:0"].(map[string]any)
			if mode == "success" && (!after.Reachable || !after.StatusAvailable || output["output"] != true) {
				t.Fatal("status was not updated")
			}
			if mode == "status-failed" && (!after.Reachable || after.StatusAvailable) {
				t.Fatal("read failure mistaken for offline device")
			}
			if mode == "identity-mismatch" && after.Reachable {
				t.Fatal("identity mismatch accepted as current status")
			}
		})
	}
}
