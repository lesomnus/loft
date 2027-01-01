# 사람과 로그인 (roster)

**사람**은 [roster](https://github.com/lesomnus/roster)의 것이고, 배포 하나가 roster **테넌트 하나**를 섬깁니다(design 9.10·9.11, D85). 그 테넌트가 곧 워크스페이스입니다. 사람과 비밀번호, 로그인할 수 있는지, 누가 무엇을 할 수 있는지(역할)는 roster가 정합니다(D89).

- 배포가 섬기는 테넌트는 `auth.roster.tenant` 입니다. 내장 roster는 비우면 `loft` 이고, 외부 roster는 그 테넌트의 키로 붙으므로 키의 테넌트입니다.
- Loft의 워크스페이스(`Tenant`)는 그 테넌트의 ID와 주소(alias)를 갖습니다. `loft init` 이 세웁니다.
- 구성원(`Holder`)은 그 테넌트의 holder이고 ID가 같습니다. roster가 Loft의 역할을 묶은 사람이 처음 로그인할 때 생기고, 무엇을 할 수 있는지는 그 역할입니다(아래 *Loft의 역할*).
- 구성원을 넣고 빼는 일과 비밀번호는 roster의 화면에서 합니다(D87). 역할도 roster에서 묶습니다(D89). Loft의 사람 화면은 사람 기록을 다루고, 초대도 로그인 발급도 없습니다.

화면에서 하는 일은 [관리자·소유자 안내서](../guide/admin.md), 운영자가 운영자 진입점에서 하는 일은 [운영자 안내서](../guide/operator.md#계정-roster)에 있습니다.

## 내장 roster

roster를 Loft 프로세스 안에서 함께 띄우는 **내장** 모드는 따로 설치할 것이 없어 시험과 개발, 써 보기에 씁니다(loft#327의 결정 5). roster의 DB는 Loft의 SQLite 파일 옆 `data/roster.db` 이고(PostgreSQL이면 `auth.roster.db`), 사람은 그 안의 테넌트(`auth.roster.tenant`, 기본 `loft`)에 있습니다. Loft는 그 roster를 roster가 앱에 내놓은 `embedded` 패키지로 띄우고 `bufconn` 으로 부릅니다. 따로 운영하는 roster에는 `tenancy` 패키지로 붙습니다(D95).

- `loft init` 은 테넌트와 첫 사람(소유자, 아이디 기본 `admin`, 이름 기본 "관리자")을 만들고 비밀번호를 한 번 보여 줍니다. `--password` 로 정할 수도 있습니다.
- 이 roster에는 사람을 넣는 화면이 없으므로, 운영자가 `loft holder add|password` 로 사람을 만들어 구성원으로 넣고 비밀번호를 정합니다. `loft init --demo` 의 사람도 같은 길로 만듭니다.

**운영처럼 보이는 배포에서 내장 roster를 쓰면 `loft serve` 가 시작할 때 경고합니다.** 거부하지는 않습니다. 운영처럼 보인다는 것은 DB가 PostgreSQL(`db.driver: pgx`)이거나, `app.public_url` 이 이 기계(`localhost`, `*.localhost`, 루프백 주소)가 아닌 경우입니다. 경고에는 둘 중 무엇 때문인지가 함께 나옵니다.

- 그 프로세스만 roster에 닿고, 사람과 비밀번호가 Loft의 데이터 옆에 있으며, 다른 앱은 그 사람들을 쓸 수 없습니다.
- roster의 화면(사람을 넣고 빼는 곳)이 없습니다. 사람이 쓰는 배포(self-hosted)는 loft와 roster를 따로 띄웁니다(아래, D91).

## roster를 따로 운영할 때

self-hosted의 순서입니다(D91). roster 운영자가 테넌트를 만들고, 사람 화면의 호스트가 그 테넌트의 것이라고 적고, Loft를 설치하고, 그 테넌트의 키를 만듭니다. Loft는 그 키로 붙어 `loft init` 을 합니다. 한 대에서 그대로 따라 하는 구성이 [`deploy/compose`](../../deploy/compose/README.md#처음-띄우기)이고, CI의 `bundle` 작업이 이 순서를 처음부터 로그인까지 돌립니다.

```sh
# roster 운영자 (roster의 상자에서)
roster init                                                   # roster 운영자 admin. 한 번만
roster --as admin tenant add @acme '{"name": "ACME"}'         # 테넌트와 그 관리자 admin
roster --as admin vouch reset @acme/admin                     # 그 관리자의 비밀번호, 한 번 출력
roster --as admin host add '{"tenant": {"alias": "acme"}, "name": "id.example.com"}'   # 사람 화면의 호스트
roster --as admin app install --tenant acme --file /dev/stdin --administer admin < deploy/roster/app.yaml   # Loft의 저장소의 파일
k=/roster.VouchService/Verify,/roster.HolderService/Get,/roster.TenantService/Get,/roster.MeService/Get
k=$k,/roster.EmailService/List,/roster.EmailService/Get,/roster.SyncService/Watch,/roster.HolderService/Reaches,/payday.TokenService/Introspect
k=$k,/roster.RoleService/Add,/roster.RoleService/Get,/roster.RoleService/Widen,/roster.BindingService/Add
roster --as admin key add --tenant acme --holder loft --name loft --allow "$k"   # rt_… 출력

# Loft: 그 키로 붙고, 그 테넌트를 워크스페이스로 세운다
export LOFT_AUTH_ROSTER_ADDR=roster.example.com:443 LOFT_AUTH_ROSTER_KEY=env:ROSTER_KEY ROSTER_KEY=rt_…
export LOFT_AUTH_ROSTER_TENANT=acme LOFT_AUTH_ROSTER_CONSOLE_URL=https://id.example.com/
loft init
loft serve
```

- Loft는 테넌트의 **앱**으로 설치됩니다(roster `docs/apps.md` 의 *Installing one*). 무엇으로 설치할지는 Loft가 내는 문서 [`deploy/roster/app.yaml`](../../deploy/roster/app.yaml)이 말합니다. roster의 상자에 파일을 둘 수 있으면 그 경로를, 아니면 표준 입력(`--file /dev/stdin`)으로 줍니다. 문서의 `allow` 는 Loft가 roster에 묻는 것이고, 설치가 이것으로 roster의 역할 `loft-app` 을 써서 Loft에 묶습니다. `serves` 는 Loft 자신의 메서드(`/loft.*/*`)이고, 설치가 그것을 Loft의 역할 `loft-everything` 으로 써서 Loft와 `--administer` 가 이름 댄 사람에게 묶습니다. 같은 이들에게 roster의 `app-administrator` 를 Loft의 것으로 묶습니다. Loft의 것인 역할과 그 묶음에 대한 roster의 동사이고, Loft가 처음 역할을 쓰고 넓히고 첫 소유자에게 묶는 것이 이것으로 됩니다(D89). 그 가운데 Loft가 부르는 것이 문서의 `itself` 입니다. Loft가 테넌트에 쓰는 역할(`loft-owner` 등)은 문서에 없습니다. Loft가 씁니다(D90).
- **`--administer admin`** 은 테넌트의 첫 관리자 `admin` 을 Loft의 관리자로 둡니다. 그 사람은 Loft가 역할에 줄 수 있게 한 메서드(`policy.Grantable`)를 모두 부를 수 있고, roster에서 Loft의 역할을 사람에게 묶을 수 있습니다. 다른 사람을 이름 대도 됩니다(별칭, 쉼표로 여럿). 이름 대지 않은 테넌트 관리자는 Loft에서 아무것도 쥐지 않고, Loft의 역할을 묶지도 못합니다.
- 목록 `k` 는 키가 부를 수 있는 것, 곧 Loft가 roster에서 부르는 것 전부이고(`identity.AgentMethods`), 문서의 `allow` 와 `itself` 를 더한 것입니다. 키는 허용한 메서드로도 좁혀집니다. 처음 설치가 끝에 말하는 `loft has no key yet: roster control key add --narrowed loft` 는 여러 테넌트를 섬기는 앱의 키이므로 따르지 않습니다. Loft는 테넌트의 키만 받습니다.
- 사람 화면은 roster의 설정에서 켭니다: `sign_in.enabled: true`, `server.console.dir: /usr/share/roster/console`. 데이터 플레인의 HTTP 리스너(`server.http`)가 그 화면을 내고, 앞의 프록시가 화면만의 호스트를 그리로 보냅니다. Loft와 다른 호스트입니다. 세션 쿠키(`__Host-`)가 호스트에만 붙고, roster는 그 이름으로 어느 테넌트인지 압니다(roster `docs/operating.md` 의 *The user console*).

- 키는 그 테넌트의 키(`rt_…`)입니다(roster `docs/apps.md` 의 C 모양). 키 하나가 테넌트 하나에만 닿습니다. `auth.roster.tenant` 는 비워 두면 키의 테넌트이고, 적으면 그것과 맞아야 합니다.
- `loft init` 은 그 테넌트를 같은 ID와 주소로 워크스페이스로 세우고, Loft의 처음 역할 다섯을 roster에 쓰고(아래 *Loft의 역할*), `--login` 의 사람(기본은 roster가 테넌트를 만들 때 넣는 `admin`)에게 `loft-owner` 를 묶어 소유자로 둡니다. 그 사람은 테넌트의 관리자가 roster에서 미리 비밀번호나 로그인 방법을 줍니다. `--password` 와 `--demo` 는 받지 않습니다.
- 이때 `loft holder add|password` 는 거부되고, 사람을 넣고 빼는 일과 비밀번호는 roster의 화면에서 합니다(아래 *roster의 화면*).
- 내장 roster에서 옮기는 순서와 Kubernetes에서 키를 붙이는 곳은 [`deploy/k8s`](../../deploy/k8s/README.md)의 12에 있습니다.
- roster의 박스에서 `tenant`, `role`, `app install`, `key add`, `vouch reset`·`set` 같은 명령을 할 때는 그 명령을 하는 운영자를 `--as <운영자>` 로 밝힙니다(control plane이 있는 roster, roster#221). roster의 접속기록이 그 사람을 남기고, 밝히지 않으면 거부됩니다.

### Loft가 roster에 묻는 것

위 `k` 의 목록이 Loft가 roster에서 부르는 메서드 전부입니다(`identity.AgentMethods`). 역할과 바인딩의 것은 `app-administrator` 가, 나머지는 `loft-app` 이 줍니다.

- `VouchService/Verify`: 비밀번호 로그인. `HolderService/Get`, `TenantService/Get`, `MeService/Get`: 사람과 테넌트, 키가 누구의 것인지를 읽습니다.
- `HolderService/Reaches`: 부르는 사람이 무엇을 부를 수 있는지 묻습니다(D89, roster의 `reach`). 이것이 없으면 아무 요청도 받지 못합니다.
- `RoleService/Add`·`Get`, `BindingService/Add`: `loft init` 이 처음 역할을 쓰고 첫 소유자에게 묶습니다. `RoleService/Widen` 은 다음 판이 처음 역할에 더한 메서드를 이미 쓴 역할에 더하는 데 씁니다. Loft가 쓰는 역할은 Loft의 것(`Role.app`)이고, 사람이나 Loft의 그룹에 묶이며 팀에는 담기지 않습니다.
- `/loft.*/*`(`loft-everything`): Loft가 쓰는 역할이 담는 메서드입니다. 역할과 바인딩은 자기가 가진 것만 남에게 줄 수 있어서 Loft도 이것을 갖습니다. Loft는 자기로서 불리는 일이 없으므로 이것으로 할 수 있게 되는 것은 없습니다.
- `TokenService/Introspect`(payday의 것): 터미널이나 스크립트가 낸 키(`rt_…`)가 누구의 것이고 무엇을 허용하는지 묻습니다. 이것이 없으면 그 키로 부르는 것만 되지 않습니다.
- `EmailService` 의 두 권한은 roster가 확인한 주소를 읽습니다. 처음 로그인한 사람의 사람 기록을 그 주소로 찾습니다.
- `SyncService/Watch` 는 roster의 동기화 스트림입니다. roster가 사람을 중지·삭제하거나 모든 곳에서 로그아웃시키면 Loft가 그 자리에서 세션을 끝내고, 삭제된 사람을 떠나는 중으로 표시합니다. 사람에게 묶은 역할이나 그 역할의 메서드가 바뀌면 Loft가 그 사람에 대해 기억한 답을 버리고 다음 요청에서 다시 묻습니다(모든 프로세스가 따릅니다). roster가 테넌트를 닫으면(`roster tenant close`, roster#105) 모든 사람의 세션이 끝나고, 닫혀 있는 동안은 아무도 로그인하지 못합니다. 아무것도 지우지 않으므로 테넌트를 복구하면 다시 로그인할 수 있습니다.

### 계정 페이지

`auth.roster.account_url` 에 roster의 계정 페이지(그 테넌트의 front door, 예: `https://id.example.com/`)를 주면, 내 정보 화면에 "로그인 방법 관리"와 "계정 탈퇴" 링크가 생깁니다. 탈퇴 링크는 그 페이지의 `#leave` 로 가고, 삭제는 roster에서 합니다(`MeService.Leave`, roster#106). 삭제는 테넌트가 허용할 때만 되므로, roster 운영자가 `TenantConfig.leave` 를 켭니다(관리 콘솔의 테넌트 화면, 또는 resources 파일의 `config.leave`). 삭제된 사람은 위의 스트림으로 Loft에 들어와 떠나는 중이 됩니다.

### roster의 화면

`auth.roster.console_url` 에 그 테넌트의 사람이 여는 roster의 화면(user console, roster `docs/operating.md` 의 *The user console*)을 주면, Loft의 사람 화면 위의 안내 "구성원과 로그인은 roster에서 관리합니다"에 그리로 가는 링크가 생깁니다. 테넌트의 관리자가 거기서 사람을 넣고 빼고 로그인 방법을 줍니다(D87). 비워 두면 안내만 보입니다. 내장 roster에는 그 화면이 없으므로, 내장 roster에 이것을 적으면 시작하지 않습니다(`account_url` 도 같습니다).

### Loft의 역할

누가 무엇을 할 수 있는지는 roster의 역할입니다(D89). `loft init` 이 테넌트에 처음 역할 다섯을 쓰고, 그 뒤로는 테넌트의 것입니다. 이미 같은 별칭의 역할이 있으면 그대로 둡니다.

| 별칭 | 이름 |
| --- | --- |
| `loft-owner` | Loft 소유자 |
| `loft-admin` | Loft 관리자 |
| `loft-manager` | Loft 매니저 |
| `loft-member` | Loft 구성원 |
| `loft-auditor` | Loft 감사자 |

- 처음 담는 메서드는 `server/policy/policy.go`(`policy.Roles`)이고, 메서드마다 어느 역할이 갖는지는 `server/policy/testdata/roles.txt` 에 있습니다. 메서드보다 잘게 나눈 권한은 `/loft.PermissionService/…` 이고([관리자·소유자 안내서의 역할](../guide/admin.md#역할)), 역할에 다른 메서드처럼 담깁니다.
- 테넌트의 관리자가 roster의 화면에서 사람에게 묶고 풉니다. 이름을 바꾸고, 메서드를 빼고 더하고, 새 역할을 만들어도 Loft는 그 역할이 담은 메서드대로 따릅니다. 처음 역할 어디에도 없는 메서드는 담아도 거부됩니다(`policy.Grantable`).
- Loft의 역할이 하나도 묶이지 않은 사람은 로그인이 거절되고(`POST /session` 의 403 `no role of loft's at roster`), 화면은 roster에서 역할을 받으라고 말합니다.
- 내장 roster도 같습니다. `loft init` 이 같은 다섯을 쓰고, `init --demo` 와 `loft holder add --role` 이 사람에게 묶습니다.
- **새 판이 처음 역할에 더한 것**은 그 더한 것만 테넌트의 역할에 더합니다(D90). 워크스페이스는 자기 역할이 몇 번째 판까지 받았는지 두고(`init` 이 적음), `serve` 가 시작할 때와 한 시간마다 받지 않은 판들이 더한 것을 `RoleService/Widen` 으로 더합니다. 지금 역할이 담은 것 전부로 넓히지 않으므로 테넌트가 뺀 메서드는 되살아나지 않습니다. 테넌트가 지운 역할은 건너뜁니다. 운영자는 `loft role widen` 으로 무엇을 더할지 보고, `--yes` 로 지금 합니다.

### roster에 더 묻는 판으로 올릴 때

Loft가 roster에 묻는 것은 설치 문서 [`deploy/roster/app.yaml`](../../deploy/roster/app.yaml)에 판마다 그 판이 더한 것만 적혀 있고, 테넌트는 마지막으로 받은 판을 Loft의 holder에 적어 둡니다(roster의 라벨 `roster.app.release`). 그래서 판을 올릴 때마다 roster 운영자가 새 판의 파일로 같은 설치를 다시 합니다. **새 Loft를 띄우기 전에** 합니다.

```sh
roster --as admin app install --tenant acme --file /dev/stdin < deploy/roster/app.yaml
```

- 받지 않은 판들이 더한 것만 `loft-app` 에 더합니다. 테넌트가 뺀 메서드는 되살아나지 않습니다. 새 판이 더한 것이 없으면 `the newest: nothing is widened` 라고 말하고, 없어진 설치의 역할이나 바인딩이 있으면 그것만 다시 놓습니다. `--dry-run` 을 붙이면 말하기만 합니다.
- `--administer` 는 적지 않습니다. 적으면 그 사람에게 다시 묶으므로, 테넌트가 그 사람에게서 거둔 것이 돌아옵니다.
- 메서드 목록으로 설치해(`--allow`, `--serves`) 받은 판이 적히지 않은 테넌트는 마지막 판을 받은 것으로 적고 아무것도 더하지 않습니다. 모자란 것이 있으면 `lacks …` 로 말합니다. 실제로 받은 판이 그보다 앞이면 처음 할 때 `--from <판>` 으로 말합니다.
- **키는 따라 넓어지지 않습니다.** 설치는 Loft의 키마다 문서가 부르는 것을 모두 덮는지 말하고, 모자라면(`does not cover …`) 덮는 키를 만드는 `roster key add … --allow '…'` 줄을 함께 말합니다. 그 줄을 `--as` 를 붙여 실행해 새 키를 Loft에 주고, 옛 키는 거둡니다.
- 내장 roster는 Loft가 같은 문서로 설치하므로 할 것이 없습니다. 뜬 뒤 처음 roster에 물을 때 받지 않은 판을 받습니다.

Loft가 roster에 새 메서드를 묻게 하는 변경은 `deploy/roster/app.yaml` 과 `internal/identity/document.go` 의 **끝에 판을 하나 더합니다**. 나간 판은 고치지 않습니다. 그 판을 받았다고 적힌 테넌트에는 고친 것이 닿지 않기 때문입니다. 둘이 같은지, 판들을 더한 것이 코드가 묻는 것과 같은지는 테스트가 봅니다.

역할에 메서드가 모자라면 이렇습니다. 테넌트가 `loft-app` 에서 뺀 것도 같고, 설치를 다시 해도 돌아오지 않으므로 roster에서 그 역할에 다시 더합니다(`roster --as <운영자> role widen`).

- `HolderService/Reaches` 가 없으면 아무 요청도 받지 못합니다(`Unavailable`).
- 키가 `RoleService`·`BindingService` 의 것을 허용하지 않거나, `loft-everything` 이 `/loft.*/*` 를 담지 않으면 `loft init` 이 역할을 쓰지 못해 실패합니다.
- 처음 로그인한 사람의 사람 기록을 roster가 확인한 주소로 찾지 못하고 새로 만듭니다.
- 세션은 다음 호출에서(30초 안에) 끝나며, 삭제된 사람은 떠나는 중으로 표시되지 않습니다. roster에서 바꾼 역할도 30초 안에야 따릅니다.

스트림을 거부당한 Loft는 서버 로그에 오류를 한 번 남기고 10분마다 다시 청하므로, 역할을 고친 뒤 다시 시작하지 않아도 됩니다. 키가 허용한 메서드에도 들어 있어야 하므로, 키가 모자랐으면 새로 만듭니다.

## 로그인과 세션

- 로그인은 아이디나 이메일로 합니다. 이메일은 roster가 그 사람의 것으로 확인한 주소입니다. 내장 roster의 사람에게는 확인된 주소가 없으므로 아이디로 합니다. 2단계 인증을 켠 사람은 비밀번호만으로 들어올 수 없고, SSO로 들어옵니다. roster의 테넌트가 모두에게 2단계 인증을 요구하면(`config.second_factor`) 아직 켜지 않은 사람도 그렇습니다. 그 설정은 roster의 로그인 화면에서 마칩니다. 이때 `POST /session` 은 403 `more than a password at roster` 이고, 화면은 비밀번호가 틀렸다고 하지 않고 SSO로 들어오라고 합니다. 틀린 비밀번호로 세지 않습니다. `auth.sso` 가 없는 배포에는 그런 사람이 들어올 길이 없으므로, 테넌트가 2단계 인증을 요구하기 전에 `auth.sso` 를 먼저 놓습니다.
- 브라우저는 `POST /session` 으로 로그인합니다(`server/session`). 비밀번호는 roster의 `VouchService.Verify` 로 가고, 세션은 그 **구성원**의 것입니다. 고를 워크스페이스는 없습니다. 요청에도 주소에도 워크스페이스가 없고, 화면은 앱의 뿌리(`/`)입니다.
- **처음 로그인하면 구성원이 됩니다**(`tenancy.Members`). roster의 holder ID로 Loft의 구성원 자격을 만듭니다. roster가 그 사람에게 Loft의 역할을 하나도 묶지 않았으면 만들지 않고 로그인을 거절합니다(403, D89). 사람 기록은 roster가 확인한 주소로 찾습니다. 그 주소의 사람 기록 가운데 로그인이 없는 것이 꼭 하나면 그것을 잇고, 없거나 여럿이면 새로 만듭니다. 확인되지 않은 주소로는 잇지 않습니다(누구나 아무 주소나 적을 수 있으니까요). 아이디는 roster의 것이고, 여기서 이미 누가 쓰면 `kim-2` 처럼 번호를 붙입니다.
- **여기서 끝낸 구성원 자격은 다시 들입니다**(D88). 개인정보를 삭제했거나 roster에서 지워진 뒤 유예가 지나 떠난 구성원도, roster가 그 holder를 아직 갖고 있어 로그인이 되면 같은 구성원 자격으로 돌아옵니다. 구성원이 누구인지는 roster가 말하기 때문입니다. 돌아온 자격은 roster가 부르는 이름과 아이디이고, 할 수 있는 것은 roster가 묶어 둔 역할 그대로이며(D89), 사람 기록은 처음 로그인할 때처럼 찾거나 새로 만듭니다. 잊은 사람 기록은 잊은 채로 둡니다. 그 전의 세션은 모두 끝나고, trail에는 `loft.holder.readmit` 로 남습니다. 운영자의 `loft holder add` 도 같은 일을 하되, roster가 그 사람을 멈춰 두었으면 거절합니다. 들어오지 못하게 하려면 roster에서 멈추거나 지웁니다.
- **사람 기록은 손으로도 잇습니다**(D88). 관리자는 사람 기록을 열어 **구성원과 잇기**로 구성원을 고릅니다(`PartyService.LinkMember`). 다른 기록과 이어져 있던 구성원은 이 기록으로 옮겨 오고, 원래 기록은 이력을 지닌 채 로그인 없는 기록이 됩니다. **구성원 연결 끊기**(`UnlinkMember`)는 기록에서 구성원을 떼고, 그 구성원은 다른 기록과 이을 때까지 사람 기록이 없습니다. 로그인해도 기록을 다시 찾지 않습니다(같은 주소로 같은 기록을 다시 찾을 것이기 때문입니다). 사람 화면이 그런 구성원을 따로 보여 줍니다. 개인정보를 삭제한 기록에는 잇지 않습니다. 둘 다 작업 기록(`party.link`, `party.unlink`)에 남습니다.
- `loft init` 전이라 워크스페이스가 없으면 로그인은 503입니다.
- 로그인한 사람이 roster에서 중지·삭제되거나 "모든 곳에서 로그아웃"되면 Loft의 세션도 끝납니다. 외부 roster면 roster가 말하는 즉시(roster의 동기화 스트림), 그렇지 않아도 30초 안에 끝납니다. roster에 물을 수 없으면 로그인과 세션이 거부됩니다(503).
- 화면이 가장 먼저 묻는 것은 `GET /session` 입니다(`session.Who`). 세션이 누구인지(구성원의 ID, 아이디, 이름), 결제를 다루는 배포인지, 워크스페이스(ID, 주소, 이름, 시간대, 닫혔으면 닫힌 때와 지워질 때)를 답합니다. 닫힌 워크스페이스는 RPC를 받지 않으므로 그 안내는 이것으로 그립니다.
- 터미널의 로그인(`loft auth login`)은 roster의 발급자나 계정 앱에서 하고, 세션이 아니라 거기서 받은 자격증명으로 부릅니다(아래의 *터미널*). 로그인 실패의 제한은 [보안](security.md#로그인-제한)에 있습니다.

## SSO

**SSO로 로그인할 때**(D28)는 roster의 issuer(Hydra와 Login App)를 거칩니다. 로그인 화면에 Google·Microsoft·GitHub 같은 버튼이 생기고, 누르면 roster를 잠깐 지나 그 IdP에서 로그인한 뒤 돌아옵니다. 돌아온 사람은 비밀번호로 들어온 사람과 같은 구성원이고, 처음이면 구성원이 됩니다. 로그아웃은 issuer의 세션까지 끝냅니다.

```yaml
auth:
  sso:
    issuer: https://id.loft.example      # roster 앞의 Hydra
    client_id: loft
    client_secret: env:LOFT_SSO_SECRET
    providers:                           # 버튼: 그 테넌트의 연결(Connection) 이름
      - { connection: google, label: Google, mark: google }
      - { connection: microsoft, label: Microsoft, mark: microsoft }
      - { connection: github, label: GitHub, mark: github }
  sso_only: true                         # 비밀번호 로그인을 끈다
```

Loft의 relying party는 payday의 `authoidc.Page` 이고(`server/sso`), Loft의 것은 버튼과 `sub` 가 누구인지뿐입니다.

| 경로 | 하는 일 |
| --- | --- |
| `GET /oidc/login?with=<연결>&next=<경로>` | 브라우저를 그 연결을 이름 붙인 Hydra로 보냅니다(state, nonce, PKCE). 화면이 그리지 않는 연결은 400입니다 |
| `GET /oidc/callback` | 코드를 바꾸고(비밀은 `Authorization` 헤더에만) ID 토큰을 확인한 뒤, `sub` 가 말하는 구성원의 세션을 만들고 ID 토큰을 그 옆에 둡니다(`Session.held`) |
| `POST /oidc/logout` | 세션을 끝내고, 브라우저를 issuer의 로그아웃으로 보내 ID 토큰을 `id_token_hint` 로 돌려준 뒤 `<app_url>/` 로 돌아오게 합니다 |
| `GET /sso` | 로그인 화면이 그리는 버튼(Loft의 것) |

- **로그인의 왕복은 브라우저가 들고 다닙니다.** state, nonce, PKCE verifier와 돌아갈 곳은 클라이언트 비밀에서 만든 키로 봉한 쿠키 `__Host-pd_oidc`(https가 아니면 `pd_oidc`, `HttpOnly`, `SameSite=Lax`, 10분)에 있고, 서버는 시작한 로그인에 대해 아무것도 들고 있지 않습니다. 그래서 콜백은 배포의 어느 프로세스로 와도 되고, 시작만 하고 돌아오지 않은 로그인은 서버에 남는 것이 없습니다. 콜백은 그것을 시작한 브라우저의 쿠키가 있어야 받고, 쿠키는 결과와 상관없이 지웁니다. 쿠키가 브라우저마다 하나라서, 다른 탭에서 로그인을 새로 시작하면 앞의 탭의 것은 돌아와도 받지 않습니다.
- **돌아갈 곳(`next`)은 이 주소의 경로뿐입니다.** 다른 사이트를 말하는 것(스킴, `//`, 백슬래시, 제어 문자)은 `/` 로 갑니다.
- **로그아웃은 Loft의 화면이 보내는 POST뿐입니다.** 브라우저가 말하는 `Origin`(없으면 `Sec-Fetch-Site: same-origin`)이 이 배포의 주소가 아니면 403이고, 세션도 쿠키도 issuer의 세션도 건드리지 않습니다. 화면의 로그아웃 버튼은 이 주소의 폼입니다.
- **`sub` 는 이 테넌트의 사람이고 Loft의 역할이 있어야 합니다.** roster에 없는 사람은 `?signin=failed`, Loft의 역할이 없는 사람은 `?signin=norole`, IdP에서 거절한 사람은 `?signin=refused`, issuer나 roster에 물을 수 없으면 `?signin=unavailable` 로 로그인 화면에 돌아옵니다. 왜 실패했는지는 서버 로그에만 남습니다(`authoidc: a sign-in did not complete`).
- **issuer와 이 배포의 주소는 https입니다.** 체크아웃에서는 루프백 IP의 http(`http://127.0.0.1:…`)도 됩니다. `localhost` 라는 이름은 루프백으로 치지 않으므로, SSO를 켜고 체크아웃을 돌릴 때는 `app.public_url`(그리고 `npm run dev` 면 `app.app_url`)을 `127.0.0.1` 로 씁니다.
- `auth.sso_only` 면 `POST /session` 은 403이고, `auth.terminal.account` 를 함께 적었으면 roster의 테넌트도 비밀번호를 받지 않아야 서버가 시작합니다(아래의 *터미널*).

roster 쪽에 필요한 것:

- **Hydra 클라이언트**: 비밀이 있는(confidential) 클라이언트로 `token_endpoint_auth_method: client_secret_basic`, `grant_types: ["authorization_code"]`, `redirect_uris: ["<app_url>/oidc/callback"]`, `post_logout_redirect_uris: ["<app_url>/"]`, `scope: openid`. `<app_url>` 은 브라우저가 Loft에 오는 주소(`app.app_url`, 없으면 `app.public_url`)의 스킴과 호스트입니다. `/sso/callback` 에서 옮겨 오는 배포는 [판을 올릴 때](../runbook/upgrade.md#sso-경로가-oidc로)를 봅니다.
- **테넌트에 앱 호스트의 `Host` 행**: Login App은 돌아갈 주소의 호스트로 테넌트를 찾습니다(`roster host add` 에 `{"tenant": {"alias": "acme"}, "name": "loft.example"}`).
- **테넌트의 연결** `google`·`microsoft`·`github`: roster `docs/operating.md` 의 *GitHub*, *Any Microsoft account*. 버튼이 이름 붙인 연결로 Login App이 바로 보내는 것은 roster#103부터이고, 테넌트에 없는 이름이면 roster의 로그인 화면이 나옵니다.

Go 테스트는 payday의 `auth/authoidc/oidctest` 로, 브라우저 테스트는 `internal/oidctest` 를 따로 띄운 issuer로 로그인합니다([테스트](testing.md)).

## 터미널

`loft auth login` 은 배포에 어디서 로그인하는지 묻고(`GET /.well-known/roster-terminal`), 배포는 `auth.terminal` 에 적힌 대로 답합니다(D98). 로그인 자체는 roster의 일입니다(`authcmd`, `signin`).

```yaml
auth:
  terminal:
    # roster의 발급자로. issuer는 auth.sso.issuer
    client_id: loft-cli                  # 터미널의 클라이언트. auth.sso.client_id가 아님
    audience: urn:example:loft:api       # 이 API의 이름. 어느 클라이언트의 이름과도 다르게
    # scopes: [openid, offline_access]
    # roster의 계정 앱으로. --allow로 좁힌 로그인은 발급자가 있어도 여기서 합니다
    account: https://me.example.com
```

- 둘 중 하나만 적어도, 둘 다 적어도 됩니다. **아무것도 적지 않으면** 그 주소는 404이고 터미널에서 로그인하지 못합니다. 반만 적었거나 맞지 않으면(발급자 없는 `client_id`, 클라이언트의 이름과 같은 `audience`) 서버가 시작하지 않습니다.
- 발급자 쪽에 필요한 것은 터미널의 클라이언트입니다(아래의 *발급자에 등록할 클라이언트*).
- 계정 앱 쪽에 필요한 것은 `account.terminal` 이 켜져 있는 것입니다.
- **`auth.sso_only` 와 `account` 를 함께 적으면 roster의 테넌트도 비밀번호를 받지 않아야 합니다.** 계정 앱에서 무엇으로 로그인하는지는 roster가 정하므로, `loft serve` 가 시작할 때 테넌트의 `config.password` 를 roster에 묻습니다(Loft의 키가 이미 부르는 `TenantService/Get`). 받으면(적지 않은 테넌트는 받는 것입니다) 시작하지 않고, roster에서 `config.password: false` 로 끄거나 `account` 를 빼라고 말합니다. 받지 않으면 시작하고, 터미널은 계정 앱에서 roster가 내놓는 다른 방법으로 로그인합니다.
  - **시작할 때 한 번 보는 것이고 그 뒤의 보장은 아닙니다.** roster 운영자는 Loft가 도는 동안 비밀번호를 다시 켤 수 있고, Loft는 막지 않습니다.
  - roster에 물을 수 없으면 경고하고 그대로 시작합니다. 워크스페이스의 주소를 roster에서 다시 읽을 때와 같습니다. 다음에 시작할 때 다시 묻습니다.
  - `account` 를 빼면 터미널은 발급자에서만 로그인하고, `--allow` 로 좁힌 로그인은 되지 않습니다. 스크립트의 좁힌 키는 roster 운영자가 만들 수 있습니다(`roster --as <운영자> key add --tenant <테넌트> --holder <사람> --app loft --allow …`).
- **내장 roster에는 계정 앱도 발급자도 없습니다.** `account` 를 적으면 시작하지 않고, 터미널의 로그인은 다른 발급자를 `auth.sso` 에 적은 때만 됩니다.
- roster에서 Loft를 위해 만든 키(`rt_…`)는 `auth.terminal` 과 상관없이 받습니다. 키가 누구의 것인지 roster에 물으므로(`/payday.TokenService/Introspect`) 테넌트가 설치 문서의 둘째 판을 받았고 Loft의 키가 그 메서드를 허용해야 합니다. 아니면 키로 부른 것은 `Unavailable` 입니다.
- 서버가 무엇을 받고 거절하는지는 [보안](security.md#터미널의-자격증명)에 있습니다.

### 발급자에 등록할 클라이언트

터미널이 **발급자로** 로그인하는 배포(`auth.terminal.client_id` 와 `audience` 를 적은 배포)만 필요합니다. 계정 앱만 쓰는 배포(`deploy/compose`)와 내장 roster는 등록할 것이 없습니다. 브라우저의 클라이언트(위의 [SSO](#sso))와는 따로입니다. 본은 [`deploy/roster/cli.json`](../../deploy/roster/cli.json)이고, 이름과 호스트를 배포의 것으로 바꿔 발급자에 넣습니다.

```sh
hydra import client --endpoint <Hydra의 관리 주소> cli.json    # 또는 관리 API에 POST /admin/clients
```

| 필드 | 무엇 |
| --- | --- |
| `client_id` | `auth.terminal.client_id` 에 적는 이름. Loft는 이 클라이언트에 발급한 토큰만 받습니다 |
| `token_endpoint_auth_method: none` | 비밀이 없는(public) 클라이언트. 사람들의 컴퓨터에 놓이는 프로그램은 비밀을 지키지 못합니다. 코드를 바꾸는 것이 같은 `loft` 인지는 PKCE가 지킵니다 |
| `grant_types` | `authorization_code` 는 이 컴퓨터의 브라우저로, `…:device_code` 는 다른 기기의 브라우저로 로그인할 때(`--device`), `refresh_token` 은 로그인이 액세스 토큰보다 오래가게 합니다. 로그아웃은 refresh token을 거둡니다 |
| `scope` | `openid` 와, refresh token을 청하는 말 둘. `offline_access` 는 표준의 말이고 `loft` 가 기본으로 청하는 것이며, `offline` 은 Hydra의 말입니다. 하나만 있으면 다른 말로 청하는 터미널이 `invalid_scope` 를 받습니다 |
| `audience` | `auth.terminal.audience` 에 적는 이 API의 이름. 이 클라이언트가 청할 수 있어야 토큰이 이 API의 것이 됩니다 |
| `redirect_uris` 의 루프백 둘 | `loft` 가 로그인하는 동안 여는 주소. 포트는 견주지 않습니다. `127.0.0.1` 과 `[::1]` 은 따로 등록하고, `localhost` 는 루프백으로 치지 않습니다 |
| `redirect_uris` 의 배포의 호스트 | 아무것도 이리로 돌아오지 않습니다. 루프백은 어느 테넌트인지 말하지 않으므로, Login App이 이 호스트로 테넌트를 찾습니다. 테넌트의 `Host` 행에 있는 이름이어야 합니다(SSO를 켠 배포에는 이미 있습니다) |

- **`audience` 는 어느 클라이언트의 `client_id` 와도 달라야 합니다.** ID 토큰의 `aud` 는 클라이언트의 이름입니다. API를 클라이언트의 이름으로 부르면 그 클라이언트의 ID 토큰이 이 API의 액세스 토큰으로 읽힙니다. Loft는 자기가 아는 두 클라이언트(`auth.sso.client_id`, `auth.terminal.client_id`)와 같으면 시작하지 않지만, 발급자의 다른 클라이언트는 모르므로 `urn:` 으로 이름 짓습니다.
- 이 audience는 터미널의 클라이언트에만 허락합니다.
- 등록한 것은 `roster login doctor` 가 봅니다. 까닭은 roster `docs/login.md` 의 *A command line* 에 있습니다.

## 구성원 들이기

구성원은 테넌트의 관리자가 roster의 화면에서 넣고 Loft의 역할을 묶으며, 그 사람은 처음 로그인할 때 구성원이 됩니다(위의 *처음 로그인하면 구성원이 됩니다*, D87, D89). 화면의 흐름은 [관리자·소유자 안내서](../guide/admin.md#사람-들이기)에 있습니다.

- Loft에는 초대도, 로그인 발급도, 비밀번호를 바꾸는 화면도 없습니다. 초대(D30)는 D87이 걷어냈습니다. 누구를 넣을지는 roster가 알고, 넣은 사람은 이미 그 테넌트의 사람이어서 들어오라고 알릴 것이 남지 않기 때문입니다.
- 내장 roster에는 화면이 없으므로 운영자가 `loft holder add` 로 넣습니다(위의 *내장 roster*).

## 사람이 떠날 때

- roster에서 삭제된 사람은 그때부터 **떠나는 중**이 됩니다(`Holder.date_left`, 삭제된 시각).
- roster의 삭제에는 되살릴 수 있는 유예가 있고(`holder.forget_after`, 기본 30일), Loft도 그만큼 기다립니다(`app.members.forget_after`, roster와 같게 둡니다).
- 유예가 지나도 roster가 되살리지 않았으면 그 사람은 **떠납니다**. 개인정보 삭제와 같은 일이 일어납니다. 소유자는 roster가 `loft-owner` 를 묶은 사람이라, 마지막 소유자가 떠나도 Loft는 넘기지 않습니다(D89). 남은 사람 누구도 구성원이 바꿀 수 있는 것을 하지 못하면 서버 로그에 남깁니다.
- 되살린 사람은 다음 확인(1시간마다, `app.members.every`) 때 원래대로 돌아옵니다.
- roster의 동기화 스트림은 끊긴 사이의 일을 다시 보내지 않습니다. Loft가 듣고 있지 않을 때 삭제된 사람은 서버가 하루에 한 번(`app.members.reconcile`, 기본 24h, 0이나 음수면 끔) roster에 모든 구성원을 다시 물어 찾아내고, 지금부터 떠나는 중으로 표시하고, 무엇을 표시했는지 서버 로그에 남깁니다(`Lifecycle.Reconcile`). roster가 하나도 모른다고 답하면 테넌트나 키가 잘못된 것으로 보고 아무것도 표시하지 않습니다. 구성원은 roster의 holder와 같은 ID라는 것 말고 따로 적어 두는 것이 없어서(D86), 복구한 뒤 roster에 만들지 않은 구성원도 roster가 모르는 사람으로 표시됩니다. `loft identity link` 로 만들면 다음 대조에서 돌아옵니다.
- 바로 잊어 달라는 요청과 지금 다시 맞추는 일은 운영자가 `loft identity depart`, `loft identity reconcile` 로 합니다([운영자 안내서](../guide/operator.md#계정을-지워-달라는-요청)).
- 개인정보 삭제로 구성원 자격을 끝내는 것은 roster의 사람을 건드리지 않습니다. 워크스페이스를 파기해도 roster의 사람은 그 테넌트에 남습니다.

## roster에 없는 구성원

워크스페이스를 내보내기에서 복구하면, 이 배포의 roster에 없는 구성원(다른 배포에서 왔거나 그 뒤 roster에서 잊힌 구성원)도 그대로 돌아오고 복구의 출력에 이름이 나옵니다([워크스페이스 복구](../guide/operator.md#워크스페이스-복구)). 그 구성원은 roster에 사람이 생기기 전에는 로그인할 수 없습니다. 운영자가 만듭니다.

```sh
loft identity link                          # 구성원마다 로그인과 새 비밀번호를 한 번 출력
loft identity link --password demo1234      # 체험용 배포라면: 모두 같은 비밀번호로
```

- 구성원마다 같은 ID로 내장 roster의 테넌트에 사람이 생기므로 이력에 남은 행위자는 그대로입니다. 테넌트가 아직 없으면(복구만 한 배포) 워크스페이스의 ID로, 이 배포가 섬기는 주소(`auth.roster.tenant`)에 먼저 만들고, 워크스페이스의 주소도 그것이 됩니다(D86).
- 이 배포가 섬기는 워크스페이스의 구성원만 만듭니다.
- 다시 돌려도 roster에 이미 있는 구성원은 건드리지 않습니다("nobody to make"). 앞의 실행이 사람을 만들고 비밀번호를 주기 전에 끝났으면(명령을 끊었거나, `--password` 를 roster가 받지 않았거나) 그 사람은 로그인할 방법 없이 남아 있고, 다시 돌리면 그때 비밀번호를 줍니다.
- roster가 삭제한 사람(잊힌 사람도, `loft identity depart` 로 떠난 사람도)은 그 ID로 다시 만들 수 없습니다. roster의 forget은 ID를 남깁니다. `link` 는 그 사람을 "erased at roster"라고 말하고 나머지를 만듭니다. 그 사람은 다음 대조에서 떠나는 중이 됩니다.
- roster를 따로 운영하면 대신 roster 운영자가 실행할 명령(같은 ID로 사람 만들기)을 출력합니다. 운영자가 만들면 그 사람은 그대로 로그인할 수 있습니다.
