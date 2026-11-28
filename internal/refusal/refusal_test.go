package refusal_test

import (
	"errors"
	"fmt"
	"testing"

	"github.com/stretchr/testify/require"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	"github.com/lesomnus/loft/internal/identity"
	"github.com/lesomnus/loft/internal/refusal"
	"github.com/lesomnus/loft/server/lifecycle"
	"github.com/lesomnus/loft/server/offboard"
	"github.com/lesomnus/loft/server/tenancy"
)

// TestARefusalSaysItsKind: what Loft refuses an operator or a member in words
// of its own is answered with the status of its kind, in those words, and not
// as payday's own failure (`Internal`, "the server failed to answer this"),
// which is what an error with no status became. Through the wrapping a
// handler gives it (`roster: %w`, `%w: detail`) too, and still found by
// [errors.Is].
func TestARefusalSaysItsKind(t *testing.T) {
	for _, c := range []struct {
		err  error
		code codes.Code
	}{
		{identity.ErrNoTenant, codes.FailedPrecondition},
		{identity.ErrExternal, codes.FailedPrecondition},
		{identity.ErrSecondFactor, codes.FailedPrecondition},
		{identity.ErrRoleGone, codes.NotFound},
		{tenancy.ErrNoWorkspace, codes.FailedPrecondition},
		{tenancy.ErrRecord, codes.FailedPrecondition},
		{tenancy.ErrMember, codes.AlreadyExists},
		{tenancy.ErrNoRole, codes.PermissionDenied},
		{tenancy.ErrRole, codes.InvalidArgument},
		{offboard.ErrNotNew, codes.AlreadyExists},
		{offboard.ErrNotServed, codes.FailedPrecondition},
		{offboard.ErrNoArchive, codes.FailedPrecondition},
		{offboard.ErrUnsigned, codes.InvalidArgument},
		{offboard.ErrUntrusted, codes.InvalidArgument},
		{offboard.ErrForged, codes.InvalidArgument},
		{offboard.ErrAltered, codes.InvalidArgument},
		{offboard.ErrFormat, codes.InvalidArgument},
		{&lifecycle.NobodyError{Members: 3}, codes.FailedPrecondition},
	} {
		t.Run(c.err.Error(), func(t *testing.T) {
			x := require.New(t)
			s, ok := status.FromError(c.err)
			x.True(ok, "a status")
			x.Equal(c.code, s.Code())
			x.Equal(c.err.Error(), s.Message(), "in its own words, and only those")

			wrapped := fmt.Errorf("roster: %w", fmt.Errorf("%w: @acme", c.err))
			s, ok = status.FromError(wrapped)
			x.True(ok)
			x.Equal(c.code, s.Code(), "wrapped")
			x.Equal("roster: "+c.err.Error()+": @acme", s.Message())
			x.ErrorIs(wrapped, c.err)
		})
	}

	t.Run("a refusal around another status is its own kind", func(t *testing.T) {
		x := require.New(t)
		err := refusal.Errorf(codes.FailedPrecondition, "roster said: %w", status.Error(codes.NotFound, "no such person"))
		x.Equal(codes.FailedPrecondition, status.Code(err))
		x.Equal(codes.NotFound, status.Code(errors.Unwrap(err)))
	})
}
