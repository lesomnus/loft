// Package refusal is an error that is the caller's to read: its words, and
// the gRPC status that says what kind of refusal it is.
//
// payday answers an error that carries no status as its own failure,
// `Internal`, in words of its own (lesomnus/payday's grpcx), so that a
// database's or a network's words never reach a caller. A sentence Loft wrote
// for an operator or a member -- the workspace is not here yet, they are a
// member already, the file is not what its manifest says -- is lost the same
// way unless it says its status. One made here does, and reads as its words
// alone wherever it is logged or wrapped; a status of `status.Error` would
// read as `rpc error: code = ... desc = ...` once wrapped.
//
// An error wrapping one keeps its status (gRPC reads it through `%w`) and is
// told in the wrapper's words; one wrapped here takes this status, whatever
// the one inside it says. [errors.Is] finds a sentinel made with [New] through
// any wrapping, as it found the plain one.
package refusal

import (
	"errors"
	"fmt"

	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

// Error is a refusal: `err`'s words, answered as `code`.
type Error struct {
	code codes.Code
	err  error
}

func (e *Error) Error() string { return e.err.Error() }
func (e *Error) Unwrap() error { return e.err }

// GRPCStatus is what a caller is told: the code, and the words.
func (e *Error) GRPCStatus() *status.Status { return status.New(e.code, e.err.Error()) }

// New is a refusal of kind `code` in the words `text`.
func New(code codes.Code, text string) error { return &Error{code: code, err: errors.New(text)} }

// Errorf is [New] in words made as [fmt.Errorf] makes them, `%w` and all.
func Errorf(code codes.Code, format string, args ...any) error {
	return &Error{code: code, err: fmt.Errorf(format, args...)}
}
