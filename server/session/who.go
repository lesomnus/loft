package session

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/lesomnus/otx/log"
	"github.com/lesomnus/payday/auth"
	"github.com/lesomnus/payday/auth/authsession"
	"github.com/lesomnus/payday/pdid"

	"github.com/lesomnus/loft/internal/ent"
	"github.com/lesomnus/loft/internal/ent/holder"
	"github.com/lesomnus/loft/internal/identity"
)

// Answer is what `GET /session` says of the session asking: who it is, what
// it is narrowed to, and the workspace -- the page's first question, which it
// asks before any RPC, since a closed workspace answers no RPC at all (D83).
type Answer struct {
	// Id is the member, which is their holder at roster too (D85); Login and
	// Name what the workspace calls them.
	Id    string `json:"id"`
	Login string `json:"login"`
	Name  string `json:"name"`
	// Billing says the deployment bills its workspace, by levyan: the page
	// offers its billing (design 7.9). Absent for one that bills nobody.
	Billing bool `json:"billing,omitempty"`
	// Identity is what the session asking lets its caller see, named as
	// `authsession.IdentityOf` names it: what the page keeps what it was
	// answered and what it has not sent yet for, and says on every call it
	// makes (`payday-identity`). A call saying it is served only as a session
	// of that name (`authsession.Sessions.Handler`), so a page left behind by
	// somebody else's sign-in in this browser is refused, rather than served
	// as them.
	Identity string `json:"identity"`

	Workspace Workspace `json:"workspace"`
}

// Workspace is the workspace a session is in, as the page is told it before
// it calls anything: enough to draw what a closed one shows.
type Workspace struct {
	Id    string `json:"id"`
	Alias string `json:"alias"`
	// Name is what it is called as it keeps it, or its address for one that
	// keeps none: what a closed one is called, which no RPC is there to say
	// otherwise. Open, the page reads `PartyService.Me`.
	Name string `json:"name"`
	// Timezone is where its dates are drawn: its own, or the deployment's
	// (`app.locale`) while it says none (design 7.9).
	Timezone string `json:"timezone"`
	// Closed is when it was closed and Destroy when it goes unless an
	// operator restores it, for one that is closed (D29, D83).
	Closed  *time.Time `json:"closed,omitempty"`
	Destroy *time.Time `json:"destroy,omitempty"`
}

// Who is `GET /session`.
type Who struct {
	Sessions *authsession.Sessions
	Db       *ent.Client

	// Zone is the deployment's zone, what a workspace that says none of its
	// own is told in.
	Zone *time.Location
	// Billing says the deployment bills (`app.billing.levyan`).
	Billing bool
}

func (a Who) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	h, s, ok := reading(w, r, a.Sessions, a.Db)
	if !ok {
		return
	}
	t := h.Edges.Tenant
	v := Answer{
		Id: pdid.Id(h.Id).String(), Login: h.Alias, Name: h.Name,
		Billing:  a.Billing,
		Identity: authsession.IdentityOf(s),
		Workspace: Workspace{
			Id: pdid.Id(t.Id).String(), Alias: t.Alias, Name: or(t.Name, t.Alias),
			Timezone: t.Timezone,
		},
	}
	if v.Workspace.Timezone == "" && a.Zone != nil {
		v.Workspace.Timezone = a.Zone.String()
	}
	if t.DateClosed != nil {
		v.Workspace.Closed, v.Workspace.Destroy = t.DateClosed, t.DateDestroyed
	}
	answer(w, http.StatusOK, v)
}

func or(v, otherwise string) string {
	if v == "" {
		return otherwise
	}
	return v
}

// reading is the member the request's session names, with their workspace, and
// the session, or false with the answer written.
func reading(w http.ResponseWriter, r *http.Request, sessions *authsession.Sessions, db *ent.Client) (*ent.Holder, authsession.Session, bool) {
	ctx := r.Context()
	key := sessions.KeyOf(r.Header.Values("Cookie"))
	if key == "" {
		http.Error(w, "who is asking?", http.StatusUnauthorized)
		return nil, authsession.Session{}, false
	}
	v, err := sessions.Read(ctx, key)
	switch {
	case errors.Is(err, authsession.ErrNoSession):
		http.Error(w, "who is asking?", http.StatusUnauthorized)
		return nil, authsession.Session{}, false
	case err != nil:
		fail(w, r, err)
		return nil, authsession.Session{}, false
	}
	id, err := pdid.Parse(v.Id)
	if err != nil {
		http.Error(w, "who is asking?", http.StatusUnauthorized)
		return nil, authsession.Session{}, false
	}
	h, err := db.Holder.Query().Where(holder.Id(id.Uuid()), holder.DateErasedIsNil()).WithTenant().Only(ctx)
	switch {
	case ent.IsNotFound(err):
		// A membership ended here since the session began is nobody's
		// session any more.
		http.Error(w, "who is asking?", http.StatusUnauthorized)
		return nil, authsession.Session{}, false
	case err != nil:
		fail(w, r, err)
		return nil, authsession.Session{}, false
	}

	return h, v, true
}

func answer(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

// fail is an error nobody asked for: roster not answering is one to come back
// after, and anything else is this server's.
func fail(w http.ResponseWriter, r *http.Request, err error) {
	if errors.Is(err, auth.ErrUnavailable) || errors.Is(err, identity.ErrUnreachable) {
		http.Error(w, "cannot say just now", http.StatusServiceUnavailable)
		return
	}
	log.From(r.Context()).ErrorContext(r.Context(), "session", slog.Any("err", err))
	http.Error(w, "something went wrong", http.StatusInternalServerError)
}
