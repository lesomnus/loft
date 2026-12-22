package cli

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

// TestTheLoopsAndTheServerStopTogether: whichever of the two stops first stops
// the other, both are waited for, and what the first to fail said is what the
// command fails with.
func TestTheLoopsAndTheServerStopTogether(t *testing.T) {
	broken := errors.New("broken")
	fails := func(context.Context) error { return broken }

	for name, run := range map[string]func(stopped func(context.Context) error) error{
		"the loops fail": func(stopped func(context.Context) error) error {
			return together(t.Context(), time.Minute, fails, stopped)
		},
		"the server fails": func(stopped func(context.Context) error) error {
			return together(t.Context(), time.Minute, stopped, fails)
		},
	} {
		t.Run(name, func(t *testing.T) {
			ended := false
			err := run(func(ctx context.Context) error {
				<-ctx.Done()
				ended = true
				return nil
			})
			require.ErrorIs(t, err, broken)
			require.True(t, ended, "the other was not waited for")
		})
	}
}

// TestALoopThatDoesNotEndHoldsNoStop: a loop in the middle of something that
// does not look at its context is waited for as long as the server may take, and
// then left; the stop was asked for, so it is no failure.
func TestALoopThatDoesNotEndHoldsNoStop(t *testing.T) {
	x := require.New(t)

	leave := make(chan struct{})
	defer close(leave)
	ctx, stop := context.WithCancel(t.Context())
	stop()

	ended := make(chan error, 1)
	go func() {
		ended <- together(ctx, 50*time.Millisecond,
			func(context.Context) error { <-leave; return nil },
			func(ctx context.Context) error { <-ctx.Done(); return nil })
	}()
	select {
	case err := <-ended:
		x.NoError(err)
	case <-time.After(5 * time.Second):
		x.FailNow("the stop waits on a loop that does not end")
	}
}
