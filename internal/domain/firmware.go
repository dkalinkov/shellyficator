package domain

import "time"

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

func (r Reading) FirmwareStepPending(stage, target string) bool {
	sys, _ := r.Status["sys"].(map[string]any)
	available, _ := sys["available_updates"].(map[string]any)
	release, _ := available[stage].(map[string]any)
	version, _ := release["version"].(string)
	_, pending := release["nsteps"].(float64)
	return pending && version == target
}
