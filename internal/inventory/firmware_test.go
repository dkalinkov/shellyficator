package inventory

import (
	"testing"

	"shellyficator/internal/domain"
)

func TestReadingClearsResolvedFirmwareFailure(t *testing.T) {
	store := testStore(t)
	reading := domain.Reading{
		Identity: domain.Identity{ID: "test-device", MAC: "AABBCCDDEEFF", Gen: 4, Version: "2.2.0"},
		Status:   map[string]any{"sys": map[string]any{}},
	}
	// The production record may already contain the target version alongside the failure.
	device, err := store.SaveReading(reading, false)
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		phase, version string
		status         map[string]any
		clear          bool
	}{
		{"failed", "2.2.0", reading.Status, true},
		{"unconfirmed", "2.2.0", reading.Status, true},
		{"failed", "2.1.0", reading.Status, false},
		{"failed", "2.2.0", nil, false},
		{"failed", "2.2.0", map[string]any{"sys": map[string]any{"available_updates": map[string]any{"stable": map[string]any{"version": "2.2.0", "nsteps": float64(1)}}}}, false},
		{"verifying", "2.2.0", reading.Status, false},
		{"warning", "2.2.0", reading.Status, false},
		{"succeeded", "2.2.0", reading.Status, false},
	} {
		update := domain.FirmwareUpdate{ID: "attempt", Phase: tc.phase, Stage: "stable", FromVersion: "2.1.0", TargetVersion: "2.2.0"}
		if err := store.SaveFirmwareUpdates(map[string]domain.FirmwareUpdate{device.ID: update}); err != nil {
			t.Fatal(err)
		}
		next := reading
		next.Identity.Version, next.Status = tc.version, tc.status
		if _, err := store.SaveReading(next, false); err != nil {
			t.Fatal(err)
		}
		saved, err := store.Device(device.ID)
		if err != nil {
			t.Fatal(err)
		}
		if (saved.FirmwareUpdate == nil) != tc.clear || (!tc.clear && *saved.FirmwareUpdate != update) {
			t.Errorf("%s on %s with status %v: got %+v, want cleared=%v", tc.phase, tc.version, tc.status, saved.FirmwareUpdate, tc.clear)
		}
	}
}
