package storage

import (
	"bytes"
	"context"
	"io"
	"sync"
)

// Memory is a Store in this process, gone with it: for the sandbox (`wasm`),
// which has no filesystem.
type Memory struct {
	mu    sync.RWMutex
	files map[string][]byte
}

func (m *Memory) Put(_ context.Context, key string, r io.Reader) (int64, error) {
	b, err := io.ReadAll(r)
	if err != nil {
		return 0, err
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.files == nil {
		m.files = map[string][]byte{}
	}
	m.files[key] = b
	return int64(len(b)), nil
}

func (m *Memory) Open(_ context.Context, key string) (io.ReadSeekCloser, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	b, ok := m.files[key]
	if !ok {
		return nil, ErrNoFile
	}
	return struct {
		io.ReadSeeker
		io.Closer
	}{bytes.NewReader(b), io.NopCloser(nil)}, nil
}

func (m *Memory) Delete(_ context.Context, key string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.files, key)
	return nil
}
