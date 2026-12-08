package web

import (
	"ganigeorgiev.com/pocketbase/pocketbase/core"
	"shellyficator/internal/devices"
	"shellyficator/internal/inventory"
)

type testServer struct {
	*Server
	store   *inventory.Store
	devices *devices.Service
}

func (s *testServer) record(id string) (*core.Record, error) {
	return s.store.App.FindRecordById("devices", id)
}

func (s *testServer) records() ([]*core.Record, error) {
	return s.store.App.FindRecordsByFilter("devices", "", "name,device_id", 0, 0)
}

func (s *testServer) channelNotes(id string) map[string]string {
	notes, err := s.store.ChannelNotes(id)
	if err != nil {
		panic(err)
	}
	return notes
}
