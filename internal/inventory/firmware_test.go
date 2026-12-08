package inventory

import (
	"testing"
	"time"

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
		check          *domain.FirmwareCheck
		clear          bool
	}{
		{"failed", "2.2.0", reading.Status, nil, true},
		{"unconfirmed", "2.2.0", reading.Status, nil, true},
		{"failed", "2.1.0", reading.Status, nil, false},
		{"failed", "2.2.0", nil, nil, false},
		{"failed", "2.2.0", map[string]any{"sys": map[string]any{"available_updates": map[string]any{"stable": map[string]any{"version": "2.2.0", "nsteps": float64(1)}}}}, nil, false},
		{"not_started", "2.1.0", map[string]any{"sys": map[string]any{"available_updates": map[string]any{"stable": map[string]any{"version": "2.2.0"}}}}, &domain.FirmwareCheck{Firmware: "2.1.0", Available: map[string]any{}}, true},
		{"not_started", "2.1.0", nil, &domain.FirmwareCheck{Firmware: "2.1.0", Available: map[string]any{}}, true},
		{"verifying", "2.2.0", reading.Status, nil, false},
		{"warning", "2.2.0", reading.Status, nil, false},
		{"succeeded", "2.2.0", reading.Status, nil, false},
	} {
		update := domain.FirmwareUpdate{UpdatedAt: time.Now().UTC(), ID: "attempt", Phase: tc.phase, Stage: "stable", FromVersion: "2.1.0", TargetVersion: "2.2.0"}
		if err := store.SaveFirmwareUpdates(map[string]domain.FirmwareUpdate{device.ID: update}); err != nil {
			t.Fatal(err)
		}
		next := reading
		next.Identity.Version, next.Status = tc.version, tc.status
		if tc.check != nil {
			check := *tc.check
			check.CheckedAt = time.Now().UTC().Add(time.Second)
			next.FirmwareCheck = &check
		}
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

func TestSavedStatusReconcilesLegacyFirmwareResultBeforeRefresh(t *testing.T) {
	store := testStore(t)
	now := time.Now().UTC().Truncate(time.Millisecond)
	for _, tc := range []struct {
		name, installed, message, wantPhase string
		offers                              map[string]any
		readAt                              time.Time
		check                               *domain.FirmwareCheck
		failed, mismatch                    bool
	}{
		{"already installed", "2.2.1", "No update command was sent.", "", map[string]any{}, now, nil, false, false},
		{"already installed then offline", "2.2.1", "No update command was sent.", "", map[string]any{}, now, nil, true, false},
		{"identity mismatch keeps result", "2.2.1", "No update command was sent.", "not_started", map[string]any{}, now, nil, true, true},
		{"moved beyond beta-only device's target", "2.2.2", "No update command was sent.", "", map[string]any{"beta": map[string]any{"version": "2.2.3-beta1"}}, now, nil, false, false},
		{"offer withdrawn", "2.2.0", "No update command was sent.", "", map[string]any{}, now, nil, false, false},
		{"empty offer entry", "2.2.0", "No update command was sent.", "", map[string]any{"stable": map[string]any{}}, now, nil, false, false},
		{"fresh check supersedes stale status offer", "2.2.0", "No update command was sent.", "", map[string]any{"stable": map[string]any{"version": "2.2.1"}}, now, &domain.FirmwareCheck{Firmware: "2.2.0", CheckedAt: now.Add(time.Second), Available: map[string]any{}}, false, false},
		{"older status", "2.2.1", "No update command was sent.", "not_started", map[string]any{}, now.Add(-2 * time.Hour), nil, false, false},
		{"release still offered", "2.2.0", "No update command was sent.", "not_started", map[string]any{"stable": map[string]any{"version": " 2.2.1 "}}, now, nil, false, false},
		{"real failure on unexpected version", "2.2.2", "Version unchanged or unexpected after restart", "failed", map[string]any{}, now, nil, false, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			device, err := store.SaveReading(domain.Reading{
				Identity: domain.Identity{ID: "test-device", MAC: "AABBCCDDEEFF", Gen: 4, Version: tc.installed},
				Status:   map[string]any{"sys": map[string]any{"available_updates": tc.offers}}, StatusReadAt: tc.readAt,
				FirmwareCheck: tc.check,
			}, false)
			if err != nil {
				t.Fatal(err)
			}
			if tc.failed {
				if err := store.Failed(device.ID, "unreachable", tc.mismatch); err != nil {
					t.Fatal(err)
				}
			}
			result := domain.FirmwareUpdate{ID: "attempt", Stage: "stable", FromVersion: "2.2.0", TargetVersion: "2.2.1", Phase: "failed", Message: tc.message, UpdatedAt: now.Add(-time.Hour)}
			if err := store.SaveFirmwareUpdates(map[string]domain.FirmwareUpdate{device.ID: result}); err != nil {
				t.Fatal(err)
			}
			got, err := store.Device(device.ID)
			if err != nil {
				t.Fatal(err)
			}
			phase := ""
			if got.FirmwareUpdate != nil {
				phase = got.FirmwareUpdate.Phase
			}
			if phase != tc.wantPhase {
				t.Fatalf("got phase %q, want %q", phase, tc.wantPhase)
			}
		})
	}
}
