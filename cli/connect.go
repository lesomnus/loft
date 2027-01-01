package cli

import (
	"bufio"
	"bytes"
	"context"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/lesomnus/roster/signin"
	spb "google.golang.org/genproto/googleapis/rpc/status"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/credentials"
	"google.golang.org/grpc/metadata"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/types/known/anypb"
	"google.golang.org/protobuf/types/known/emptypb"
)

// connectConn is a connection to a deployment through the address a browser
// reaches it at, speaking the Connect protocol: what the page speaks, served
// by the same transcoder in front of the same gRPC server (payday `web`).
//
// It is what the terminal's commands use, rather than dialing gRPC, because
// the browser's address is the one a deployment certainly serves -- behind a
// proxy, under the app's own TLS -- and a gRPC port is one it may not expose
// at all. It speaks protobuf on the wire, so nothing here reads JSON a field
// at a time.
//
// Unary calls and server streams, which is every shape the API has.
type connectConn struct {
	base   string
	client *http.Client
	// header is sent with every call: an operator's key, for one.
	header http.Header
	// cred is a person's credential, asked for as each call begins and not
	// once: an access token lasts an hour or so, and is renewed by the asking.
	// Nil for a connection that has none. A stream keeps the one it was opened
	// with, and ends with it.
	cred credentials.PerRPCCredentials
	// kind is whose connection this is, for what a call that went to the
	// wrong kind is told ([refusal]); empty tells it nothing more.
	kind Kind
}

var _ grpc.ClientConnInterface = (*connectConn)(nil)

func (c *connectConn) request(ctx context.Context, method, contentType string, body io.Reader) (*http.Request, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.base+method, body)
	if err != nil {
		return nil, err
	}
	for k, vs := range c.header {
		for _, v := range vs {
			req.Header.Add(k, v)
		}
	}
	if md, ok := metadata.FromOutgoingContext(ctx); ok {
		for k, vs := range md {
			for _, v := range vs {
				// A `-bin` key is any bytes, base64 on the wire as gRPC
				// sends it: a header is ASCII, and a reason written in
				// Korean is not (`access.ReasonKey`).
				if strings.HasSuffix(k, "-bin") {
					v = base64.RawStdEncoding.EncodeToString([]byte(v))
				}
				req.Header.Add(k, v)
			}
		}
	}
	if c.cred != nil {
		md, err := c.cred.GetRequestMetadata(ctx, c.base+method)
		if err != nil {
			return nil, unsigned(err)
		}
		for k, v := range md {
			req.Header.Set(k, v)
		}
	}
	req.Header.Set("Content-Type", contentType)
	req.Header.Set("Connect-Protocol-Version", "1")
	// The deadline, in the protocol's own header: a server keeps a call to
	// the one it names, and caps only one that names none.
	if at, ok := ctx.Deadline(); ok {
		if ms := time.Until(at).Milliseconds(); ms > 0 {
			req.Header.Set("Connect-Timeout-Ms", strconv.FormatInt(ms, 10))
		}
	}
	return req, nil
}

// unsigned is a credential that could not be had, as the status the call fails
// with: Unauthenticated, as the server would have said of none and as gRPC has
// it, unless it says of itself that it may be had if asked again.
func unsigned(err error) error {
	if errors.Is(err, signin.ErrNotSignedIn) {
		return errNoLogin
	}
	if _, ok := status.FromError(err); ok {
		return err
	}
	return status.Error(codes.Unauthenticated, err.Error())
}

// unsent is a request that could not be made: what the credential said
// ([unsigned]), as it said it, and anything else this program's own.
func unsent(err error) error {
	if _, ok := status.FromError(err); ok {
		return err
	}
	return status.Errorf(codes.Internal, "connect: %v", err)
}

func (c *connectConn) Invoke(ctx context.Context, method string, args, reply any, _ ...grpc.CallOption) error {
	return refusal(c.kind, method, c.invoke(ctx, method, args, reply))
}

func (c *connectConn) invoke(ctx context.Context, method string, args, reply any) error {
	in, ok := args.(proto.Message)
	if !ok {
		return status.Errorf(codes.Internal, "connect: %T is not a message", args)
	}
	out, ok := reply.(proto.Message)
	if !ok {
		return status.Errorf(codes.Internal, "connect: %T is not a message", reply)
	}
	body, err := proto.Marshal(in)
	if err != nil {
		return status.Errorf(codes.Internal, "connect: %v", err)
	}
	req, err := c.request(ctx, method, "application/proto", bytes.NewReader(body))
	if err != nil {
		return unsent(err)
	}
	res, err := c.client.Do(req)
	if err != nil {
		return status.Errorf(codes.Unavailable, "%v", err)
	}
	defer res.Body.Close()
	data, err := io.ReadAll(io.LimitReader(res.Body, 64<<20))
	if err != nil {
		return status.Errorf(codes.Unavailable, "%v", err)
	}
	if res.StatusCode != http.StatusOK {
		return errorOf(res.StatusCode, data)
	}
	if err := proto.Unmarshal(data, out); err != nil {
		return status.Errorf(codes.Internal, "connect: the answer: %v", err)
	}
	return nil
}

func (c *connectConn) NewStream(ctx context.Context, desc *grpc.StreamDesc, method string, _ ...grpc.CallOption) (grpc.ClientStream, error) {
	switch {
	case desc.ClientStreams && desc.ServerStreams:
		// Both ways at once is HTTP/2's, and this speaks HTTP/1.1 as well.
		return nil, status.Error(codes.Unimplemented, "connect: a stream both ways is not something sent here")
	case desc.ClientStreams:
		return told{newClientStream(ctx, c, method), c.kind, method}, nil
	}
	return told{&serverStream{ctx: ctx, c: c, method: method}, c.kind, method}, nil
}

// told is a stream whose refusal says which connection it wanted, as a unary
// call's does ([refusal]): a stream is refused at whichever of these first
// hears the answer.
type told struct {
	grpc.ClientStream
	kind   Kind
	method string
}

func (s told) SendMsg(m any) error { return refusal(s.kind, s.method, s.ClientStream.SendMsg(m)) }
func (s told) RecvMsg(m any) error { return refusal(s.kind, s.method, s.ClientStream.RecvMsg(m)) }
func (s told) CloseSend() error    { return refusal(s.kind, s.method, s.ClientStream.CloseSend()) }

// clientStream is one client stream: every message sent is the next envelope
// of the request's body, which goes out as it is written, and the answer is
// read once the body is closed -- a file uploaded a part at a time, never all
// of it in memory.
type clientStream struct {
	ctx    context.Context
	c      *connectConn
	method string

	body *io.PipeWriter
	// answered is the response, once the server has begun one.
	answered chan answered
	answer   *serverStream
}

type answered struct {
	res *http.Response
	err error
}

func newClientStream(ctx context.Context, c *connectConn, method string) *clientStream {
	r, w := io.Pipe()
	s := &clientStream{ctx: ctx, c: c, method: method, body: w, answered: make(chan answered, 1)}
	go func() {
		req, err := c.request(ctx, method, "application/connect+proto", r)
		if err != nil {
			r.CloseWithError(err)
			s.answered <- answered{err: unsent(err)}
			return
		}
		res, err := c.client.Do(req)
		if err != nil {
			r.CloseWithError(err)
			s.answered <- answered{err: status.Errorf(codes.Unavailable, "%v", err)}
			return
		}
		if res.StatusCode != http.StatusOK {
			// Answered before the body was read, as a refusal is: what is
			// still being sent goes nowhere.
			data, _ := io.ReadAll(io.LimitReader(res.Body, 1<<20))
			res.Body.Close()
			err := errorOf(res.StatusCode, data)
			r.CloseWithError(err)
			s.answered <- answered{err: err}
			return
		}
		s.answered <- answered{res: res}
	}()
	return s
}

func (s *clientStream) Header() (metadata.MD, error) { return metadata.MD{}, nil }
func (s *clientStream) Trailer() metadata.MD         { return metadata.MD{} }
func (s *clientStream) Context() context.Context     { return s.ctx }

func (s *clientStream) SendMsg(m any) error {
	v, ok := m.(proto.Message)
	if !ok {
		return status.Errorf(codes.Internal, "connect: %T is not a message", m)
	}
	b, err := proto.Marshal(v)
	if err != nil {
		return status.Errorf(codes.Internal, "connect: %v", err)
	}
	env := make([]byte, 5+len(b))
	binary.BigEndian.PutUint32(env[1:5], uint32(len(b)))
	copy(env[5:], b)
	if _, err := s.body.Write(env); err != nil {
		// The server answered already, and that answer is what to say.
		if a := s.wait(); a.err != nil {
			return a.err
		}
		return status.Errorf(codes.Unavailable, "connect: %v", err)
	}
	return nil
}

func (s *clientStream) CloseSend() error { return s.body.Close() }

func (s *clientStream) RecvMsg(m any) error {
	if s.answer == nil {
		s.body.Close()
		a := s.wait()
		if a.err != nil {
			return a.err
		}
		s.answer = &serverStream{ctx: s.ctx, c: s.c, method: s.method, res: a.res, body: bufio.NewReader(a.res.Body)}
	}
	if err := s.answer.RecvMsg(m); err != nil {
		return err
	}
	// The one answer, and then how it ended: a stream that sent one and
	// then failed failed.
	if err := s.answer.RecvMsg(&emptypb.Empty{}); err != nil && !errors.Is(err, io.EOF) {
		return err
	}
	return nil
}

// wait is the answer, once there is one; asked again, the same.
func (s *clientStream) wait() answered {
	a := <-s.answered
	s.answered <- a
	return a
}

// serverStream is one server stream: the request goes out when it is closed
// for sending, and every message after that is one envelope of the answer.
type serverStream struct {
	ctx    context.Context
	c      *connectConn
	method string

	req  []byte
	res  *http.Response
	body *bufio.Reader
	done error
}

func (s *serverStream) Header() (metadata.MD, error) { return metadata.MD{}, nil }
func (s *serverStream) Trailer() metadata.MD         { return metadata.MD{} }
func (s *serverStream) Context() context.Context     { return s.ctx }

func (s *serverStream) SendMsg(m any) error {
	v, ok := m.(proto.Message)
	if !ok {
		return status.Errorf(codes.Internal, "connect: %T is not a message", m)
	}
	b, err := proto.Marshal(v)
	if err != nil {
		return status.Errorf(codes.Internal, "connect: %v", err)
	}
	s.req = b
	return nil
}

func (s *serverStream) CloseSend() error {
	env := make([]byte, 5+len(s.req))
	binary.BigEndian.PutUint32(env[1:5], uint32(len(s.req)))
	copy(env[5:], s.req)
	req, err := s.c.request(s.ctx, s.method, "application/connect+proto", bytes.NewReader(env))
	if err != nil {
		return unsent(err)
	}
	res, err := s.c.client.Do(req)
	if err != nil {
		return status.Errorf(codes.Unavailable, "%v", err)
	}
	if res.StatusCode != http.StatusOK {
		data, _ := io.ReadAll(io.LimitReader(res.Body, 1<<20))
		res.Body.Close()
		return errorOf(res.StatusCode, data)
	}
	s.res = res
	s.body = bufio.NewReader(res.Body)
	return nil
}

func (s *serverStream) RecvMsg(m any) error {
	if s.done != nil {
		return s.done
	}
	if s.body == nil {
		if err := s.CloseSend(); err != nil {
			s.done = err
			return err
		}
	}
	out, ok := m.(proto.Message)
	if !ok {
		return status.Errorf(codes.Internal, "connect: %T is not a message", m)
	}
	head := make([]byte, 5)
	if _, err := io.ReadFull(s.body, head); err != nil {
		s.finish(status.Errorf(codes.Unavailable, "connect: the stream ended without saying so: %v", err))
		return s.done
	}
	n := binary.BigEndian.Uint32(head[1:5])
	if n > 64<<20 {
		s.finish(status.Error(codes.ResourceExhausted, "connect: a message too large"))
		return s.done
	}
	data := make([]byte, n)
	if _, err := io.ReadFull(s.body, data); err != nil {
		s.finish(status.Errorf(codes.Unavailable, "connect: %v", err))
		return s.done
	}
	if head[0]&0x02 != 0 {
		// The end of the stream, and how it ended.
		var end struct {
			Error *connectError `json:"error"`
		}
		_ = json.Unmarshal(data, &end)
		if end.Error != nil {
			s.finish(end.Error.status())
		} else {
			s.finish(io.EOF)
		}
		return s.done
	}
	if err := proto.Unmarshal(data, out); err != nil {
		s.finish(status.Errorf(codes.Internal, "connect: %v", err))
		return s.done
	}
	return nil
}

func (s *serverStream) finish(err error) {
	s.done = err
	if s.res != nil {
		s.res.Body.Close()
	}
}

// connectError is an error as the Connect protocol writes one.
type connectError struct {
	Code    string `json:"code"`
	Message string `json:"message"`

	// Details are gRPC's, each a message by its name and its bytes. The reason
	// a refusal has is one of them: `auth status` tells a sign-in that ended
	// from one narrowed by it, and `watch --retry` goes on past the end of a
	// credential.
	Details []struct {
		Type  string `json:"type"`
		Value string `json:"value"`
	} `json:"details"`
}

func (e *connectError) status() error {
	p := &spb.Status{Code: int32(codeOf(e.Code)), Message: e.Message}
	for _, d := range e.Details {
		// Without padding as the protocol writes it, and with, which it has
		// clients take.
		b, err := base64.RawStdEncoding.DecodeString(strings.TrimRight(d.Value, "="))
		if err != nil {
			continue
		}
		p.Details = append(p.Details, &anypb.Any{TypeUrl: "type.googleapis.com/" + d.Type, Value: b})
	}
	return status.ErrorProto(p)
}

// errorOf is a failed unary answer as the status it says.
func errorOf(httpStatus int, body []byte) error {
	var e connectError
	if err := json.Unmarshal(body, &e); err == nil && e.Code != "" {
		return e.status()
	}
	msg := strings.TrimSpace(string(body))
	if msg == "" {
		msg = http.StatusText(httpStatus)
	}
	switch httpStatus {
	case http.StatusUnauthorized:
		return status.Error(codes.Unauthenticated, msg)
	case http.StatusForbidden:
		return status.Error(codes.PermissionDenied, msg)
	case http.StatusNotFound:
		return status.Error(codes.Unimplemented, fmt.Sprintf("%s (is this a Loft deployment?)", msg))
	case http.StatusTooManyRequests:
		return status.Error(codes.ResourceExhausted, msg)
	case http.StatusServiceUnavailable, http.StatusBadGateway, http.StatusGatewayTimeout:
		return status.Error(codes.Unavailable, msg)
	}
	return status.Error(codes.Unknown, msg)
}

var connectCodes = map[string]codes.Code{
	"canceled":            codes.Canceled,
	"unknown":             codes.Unknown,
	"invalid_argument":    codes.InvalidArgument,
	"deadline_exceeded":   codes.DeadlineExceeded,
	"not_found":           codes.NotFound,
	"already_exists":      codes.AlreadyExists,
	"permission_denied":   codes.PermissionDenied,
	"resource_exhausted":  codes.ResourceExhausted,
	"failed_precondition": codes.FailedPrecondition,
	"aborted":             codes.Aborted,
	"out_of_range":        codes.OutOfRange,
	"unimplemented":       codes.Unimplemented,
	"internal":            codes.Internal,
	"unavailable":         codes.Unavailable,
	"data_loss":           codes.DataLoss,
	"unauthenticated":     codes.Unauthenticated,
}

func codeOf(v string) codes.Code {
	if c, ok := connectCodes[v]; ok {
		return c
	}
	return codes.Unknown
}

// signedOut is nobody signed in here, in words of what to do about it. It is
// Unauthenticated, which is what the server would have said, so that a command
// exits with the same code whichever of the two said it.
type signedOut string

func (e signedOut) Error() string              { return string(e) }
func (e signedOut) GRPCStatus() *status.Status { return status.New(codes.Unauthenticated, string(e)) }

var errNoLogin error = signedOut("not signed in: `loft auth login`")
