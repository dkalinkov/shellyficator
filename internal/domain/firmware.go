package domain

import (
	"strings"
	"time"
)

type FirmwareAutoUpdate string

const (
	FirmwareAutoUpdateUnknown FirmwareAutoUpdate = ""
	FirmwareAutoUpdateOff     FirmwareAutoUpdate = "off"
	FirmwareAutoUpdateOn      FirmwareAutoUpdate = "on"
)

type FirmwareSelection struct {
	DeviceID, Stage, FromVersion, TargetVersion string
}

type FirmwareUpdate struct {
	ID, Stage, FromVersion, TargetVersion string
	Phase, Message                        string
	UpdatedAt                             time.Time
}

func (u *FirmwareUpdate) Active() bool {
	if u == nil {
		return false
	}
	switch u.Phase {
	case "queued", "capturing", "starting", "verifying":
		return true
	}
	return false
}

func firmwareOffers(status map[string]any) map[string]any {
	sys, _ := status["sys"].(map[string]any)
	offers, _ := sys["available_updates"].(map[string]any)
	return offers
}

func FirmwareStepPending(status map[string]any, stage, target string) bool {
	release, _ := firmwareOffers(status)[stage].(map[string]any)
	version, _ := release["version"].(string)
	_, pending := release["nsteps"].(float64)
	return pending && strings.TrimSpace(version) == target
}

func (d *Device) firmwareAvailability() (map[string]any, time.Time) {
	offers, readAt := firmwareOffers(d.Status), d.LastStatusRead
	if check := d.FirmwareCheck; check != nil && check.Firmware == d.Firmware && check.Problem == "" && check.Available != nil {
		if offers == nil || !check.CheckedAt.Before(readAt) {
			offers, readAt = check.Available, check.CheckedAt
		}
	}
	return offers, readAt
}

// ReconcileFirmwareResult also applies to status saved before an app upgrade.
// Only a verified read after the attempt can retire its result.
func (d *Device) ReconcileFirmwareResult() {
	u := d.FirmwareUpdate
	if u == nil || d.IdentityMismatch || d.Firmware == "" || u.TargetVersion == "" {
		return
	}
	switch u.Phase {
	case "not_started":
		offers, offersAt := d.firmwareAvailability()
		if u.FromVersion != "" && d.Firmware != u.FromVersion &&
			(d.LastStatusRead.After(u.UpdatedAt) || offersAt.After(u.UpdatedAt)) {
			d.FirmwareUpdate = nil
			return
		}
		if offers != nil && offersAt.After(u.UpdatedAt) {
			fields, _ := offers[u.Stage].(map[string]any)
			version, _ := fields["version"].(string)
			if strings.TrimSpace(version) != u.TargetVersion {
				d.FirmwareUpdate = nil
			}
		}
	case "failed", "unconfirmed":
		if d.StatusCurrent() && d.LastStatusRead.After(u.UpdatedAt) &&
			d.Firmware == u.TargetVersion && !FirmwareStepPending(d.Status, u.Stage, u.TargetVersion) {
			d.FirmwareUpdate = nil
		}
	}
}
