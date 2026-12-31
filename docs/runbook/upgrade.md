# 판을 올릴 때 한 번 할 일 (운영자)

새 빌드로 올리는 순서는 [운영자 안내서](../guide/operator.md#새-버전-올리기)와 `deploy/compose`, `deploy/k8s` 의 README에 있습니다. 이 문서는 어떤 판을 넘을 때 **한 번** 해야 하는 일을 적는 곳입니다.

**출시 전에는 여기에 적는 것이 없습니다**(대표의 결정, 2026-11-09). 이전 빌드가 저장하거나 내보내거나 설정으로 받던 것을 깨는 변경도 이전 빌드를 위한 길을 두지 않습니다. 그런 변경은 호환 세대(`.github/compat-epoch`)를 하나 올리고, 스테이징은 처음부터 다시 만듭니다. 세대가 다른 빌드의 DB, 내보내기, 설정은 이 빌드가 옮기지도 읽지도 않습니다.

**출시부터는** 운영자가 한 번 해야 할 일이 있는 판마다 여기에 절을 하나 둡니다. 무엇이 바뀌는지, 올리기 전에 할 일(DB 백업, 미리 짓는 인덱스, 먼저 넣을 비밀), 되돌릴 수 있는지를 적습니다. 세대는 대표의 말 없이 올리지 않습니다.

운영에서는 서버가 테이블을 직접 바꾸지 않습니다(`db.migrate: false`). 새 빌드를 띄우기 전에 `loft migrate` 로 테이블을 맞추고, 모양이 다르면 `serve` 는 시작하지 않습니다. 언제나 하는 일은 다른 곳에 있습니다.

- 새 비밀이 필요한 판은 그 비밀을 먼저 넣고 올립니다. 순서는 `deploy/compose/README.md` 와 `deploy/k8s/README.md` 의 "새 버전" 절에 있습니다.
- 행이 많은 표에 새 인덱스를 미리 짓는 법과, 짓다 만 인덱스(`INVALID`)나 이 빌드가 선언하지 않은 NOT NULL 열이 있으면 `loft migrate` 가 멈추는 것은 [PostgreSQL](../dev/postgres.md#마이그레이션)에 있습니다.
- 감사 기록의 서명 키를 처음 둘 때 한 번 받아들이는 것은 [감사 기록 위변조 감지 대응](trail-integrity.md#서명-키를-처음-둘-때)에 있습니다.

## SSO 경로가 /oidc로

`auth.sso.issuer` 를 둔 배포만 할 일이 있습니다. SSO가 없는 배포는 할 것이 없습니다.

SSO 로그인이 payday의 `authoidc.Page` 로 옮겨 가며(D94) 브라우저가 지나는 경로가 바뀝니다.

| 이전 | 이후 |
| --- | --- |
| `GET /sso/login?with=…&next=…` | `GET /oidc/login?with=…&next=…` |
| `GET /sso/callback` (issuer에 등록한 redirect) | `GET /oidc/callback` |
| `POST /sso/logout` | `POST /oidc/logout`, 이 배포의 화면에서 보낸 것만(다른 출처는 403) |
| 왕복의 쿠키 `loft_sso`(경로 `/sso`, state만) | `__Host-pd_oidc`(https가 아니면 `pd_oidc`, 경로 `/`, 봉한 왕복 전부) |

바뀌지 않는 것: 설정 키(`auth.sso.issuer`, `client_id`, `client_secret`, `providers`, `auth.sso_only`), 버튼을 그리는 `GET /sso`, 로그아웃 뒤 돌아오는 곳(`<app_url>/`, issuer의 `post_logout_redirect_uris`), 요청하는 scope(`openid`), 비밀을 보내는 방법(`client_secret_basic`), 세션 쿠키와 세션 표. 데이터베이스 이전은 없습니다.

**순서**

1. **올리기 전에, issuer에서**: roster의 Hydra에 있는 Loft 클라이언트의 `redirect_uris` 에 `<app_url>/oidc/callback` 을 **더합니다**. `<app_url>/sso/callback` 은 아직 지우지 않습니다. `<app_url>` 은 브라우저가 Loft에 오는 주소(`app.app_url`, 없으면 `app.public_url`)의 스킴과 호스트입니다. 클라이언트는 지금처럼 비밀이 있는 것(`token_endpoint_auth_method: client_secret_basic`)이어야 합니다. 비밀이 없는 클라이언트면 이 빌드는 시작하지 않습니다(`auth.sso: authoidc: client_secret: …`).
2. **설정을 확인합니다**: `auth.sso.issuer` 는 `https://` 여야 하고, `app.app_url`(없으면 `app.public_url`)은 경로가 없는 `https://` 주소여야 합니다. 아니면 이 빌드는 시작하면서 `auth.sso: authoidc: …` 로 멈춥니다. 체크아웃만 루프백 IP의 `http://127.0.0.1:…` 이 됩니다(`localhost` 라는 이름은 안 됨).
3. **올립니다**: 늘 하는 순서대로(`loft migrate` 는 할 것이 없음, 그다음 `serve`). 복제본이 여럿이어도 됩니다. 로그인의 왕복이 브라우저의 쿠키에 있어서 콜백이 어느 복제본으로 가도 됩니다.
4. **모두 올라가고 10분이 지난 뒤, issuer에서**: `redirect_uris` 에서 `<app_url>/sso/callback` 을 뺍니다. 이전 빌드로 되돌릴 일이 생기면 그 빌드는 `/sso/callback` 이 다시 있어야 하므로, 되돌릴 일이 없다고 정한 뒤에 뺍니다.

**로그인해 있던 사람**: 그대로 로그인해 있습니다. 세션 쿠키도 세션 행도 바뀌지 않고, issuer에서 들어온 세션이 옆에 둔 ID 토큰도 같은 이름(`id_token`)이라 새 빌드에서 로그아웃하면 issuer의 세션까지 끝납니다.

**올리는 그 사이에**

- 이전 빌드에서 로그인을 시작하고 새 빌드로 돌아온 사람(또는 그 반대)은 로그인되지 않고 로그인 화면으로 돌아옵니다. 버튼을 한 번 더 누르면 됩니다. 남는 것은 10분짜리 쿠키 `loft_sso` 뿐이고, 저절로 사라집니다.
- 이전 화면을 열어 둔 탭의 로그아웃은 `POST /sso/logout` 이라 405입니다. 새로 고치면 새 화면이 되고 로그아웃이 됩니다.
- `/sso/login` 을 즐겨찾기한 사람은 Loft의 화면에 닿고, 로그인하지 않았으면 로그인 화면이 나옵니다.

## 터미널의 로그인이 roster로

`loft auth login` 이 앱에서 승인받던 길이 없어지고 roster에서 로그인합니다(D98). 순서대로 합니다.

1. **roster를 먼저 올립니다.** 키가 로그인으로 생긴 것인지 말하는 roster여야 합니다(이 빌드의 `go.mod` 가 가리키는 판부터). `deploy/compose` 는 그 이미지를 이미 고릅니다. 사람 화면의 파일이 이미지에서 `/usr/share/roster/user` 에서 `/usr/share/roster/console` 로 옮겨졌으므로, roster의 설정을 따로 갖고 있으면 `server.console.dir` 도 함께 고칩니다. 그대로 두면 roster가 뜨지 않습니다.
2. **설치를 다시 하고 키를 새로 만듭니다**(외부 roster). Loft가 roster에 `/payday.TokenService/Introspect` 를 더 묻습니다. [설치 문서](../../deploy/roster/app.yaml)로 같은 설치를 다시 하고, 설치가 말하는 `roster key add` 줄로 Loft의 키를 새로 만들어 바꿉니다([roster에 더 묻는 판으로 올릴 때](../dev/identity.md#roster에-더-묻는-판으로-올릴-때)). 하지 않아도 브라우저는 그대로이고, roster의 키로 부르는 것만 `Unavailable` 입니다.
3. **터미널이 로그인할 곳을 적습니다**: `auth.terminal`([터미널](../dev/identity.md#터미널)). 적지 않으면 터미널에서 로그인하지 못합니다. 발급자에 터미널의 클라이언트를 등록하거나([본](../../deploy/roster/cli.json)) 계정 앱의 `account.terminal` 을 켜는 것은 그 전에 합니다.
   - **`deploy/compose`** 는 계정 앱을 함께 냅니다. `.env` 에 `ACCOUNT_DOMAIN` 이 없는 배포는 그대로 올라가고, 계정 앱이 뜨지 않아 터미널에서 로그인하지 못할 뿐입니다(종료 코드 6). 켜려면 그 이름의 DNS와 `.env` 의 줄, roster의 `Host` 행을 더합니다([새 버전으로 올리기](../../deploy/compose/README.md#새-버전으로-올리기)).
4. 서버를 모두 올린 뒤 새 `loft` 를 나눠 줍니다. 이전 `loft` 는 새 서버에서 로그인하지 못합니다. 새 `loft` 는 저장해 둔 세션을 쓰지 않으므로 사람마다 `loft auth login` 을 다시 합니다.

- 이전 `loft` 가 만든 세션은 서버에 남아 그 기한까지(`app.session`, 기본 하루 쓰지 않으면, 길어도 7일) 이전 `loft` 에서 쓰입니다. 바로 끝내려면 roster에서 그 사람을 모든 곳에서 로그아웃시킵니다.
- 표 `clilogin` 은 아무도 읽거나 쓰지 않은 채 남습니다. 마이그레이션은 표를 지우지 않습니다. 로그인에 쓸 수 있는 것은 담겨 있지 않고, 지우고 싶으면 `DROP TABLE clilogin` 합니다.
- `loft auth login --allow` 는 메서드의 이름과 묶음 `read` 만 받고, 패턴(`/loft.*/Get`)은 받지 않습니다. `read` 에는 모든 역할이 가진 읽기만 있어, 감사 기록과 작업 기록은 이름으로 더합니다([좁혀서 로그인하기](../guide/terminal.md#좁혀서-로그인하기---allow)).
- 운영자의 연결은 `loft auth add --key` 로 둡니다. 저장해 둔 것은 그대로 쓰입니다.
- 스크립트가 `loft` 의 실패를 `1` 로 견주고 있으면 고칩니다. 종료 코드가 까닭마다 다릅니다([종료 코드](../guide/terminal.md#종료-코드)).
