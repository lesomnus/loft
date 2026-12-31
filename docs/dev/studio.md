# Nox Studio

디자이너가 이 앱의 화면과 뷰를 눈으로 보며 고치는 도구입니다. 고친 것은 `ts/src/` 의 코드에 그대로 써집니다. 화면을 짜는 규칙은 [ui.md](ui.md)에 있습니다.

## 띄우기

```sh
cd ts
npm ci
npm run studio
```

서버는 따로 띄우지 않습니다. 데모 데이터가 든 loft가 브라우저 안에서 돌고, 이미 로그인되어 있습니다. Go가 있어야 합니다(버전은 `go.mod`). 처음 한 번은 빌드에 몇 분 걸리고, 다음부터는 Go 코드가 그대로면 십몇 초입니다. 화면은 주소를 열 때마다 십 초쯤 기다리고, 그동안 무엇을 하는지 캔버스에 나옵니다.

- 카메라는 꺼져 있습니다. `/scan` 에는 카메라 대신 `Camera` 라는 그림이 나옵니다. 켜지 않아도 배치를 고칠 수 있습니다.
- 뷰는 예시 값으로 그리므로 이 서버도 기다리지 않습니다.

### 누구로 보나

관리자인 이건우(`gunwoo-lee`)입니다. 다른 사람으로 보려면 주소 뒤에 붙입니다: `/stock?as=minjun-kim`, `/settings?tab=audit&as=admin`. 역할에 따라 메뉴와 버튼이 달라집니다.

| 역할 | 아이디 |
|---|---|
| 소유자 | `admin` |
| 관리자 | `gunwoo-lee` |
| 매니저 | `minjun-kim` |
| 구성원 | `haeun-lee` |
| 감사자 | `naeun-park` |

### 무엇이 남나

- Preview에서 누른 것은 브라우저 안의 데이터에 저장됩니다. 새로고침하거나 다른 주소를 열어도 남습니다.
- **처음으로 되돌리려면 `npm run studio` 를 다시 띄우고 페이지를 새로고침합니다.** 띄울 때마다 데모 데이터를 오늘 날짜에 맞춰 새로 만듭니다.
- 어디에도 보내지 않습니다. 다른 브라우저나 다른 사람은 보지 못합니다.

### 실제 서버와 다른 것

- 로그인, SSO, 터미널 승인, 로그아웃이 없습니다. 로그인 화면은 `entry` 의 뷰로 봅니다.
- 첨부 파일은 올라가고 목록에 나오지만 열리지 않고, 새로고침하면 내용이 사라집니다.
- 메일은 나가지 않습니다. 결제 서비스가 없어서 설정에 결제 탭이 나오지 않습니다.
- 검색은 OpenSearch가 아니라 데이터베이스가 답합니다.
- 역할은 데모가 정한 대로입니다. 바꾸는 roster의 화면이 없습니다.
- 라벨(`/labels/print?assets=<id>`)은 그려지고, QR은 `localhost:8080` 을 가리킵니다. 인쇄는 브라우저의 인쇄 창이라 캔버스가 아니라 앱에서 확인합니다.

### 서버에 붙여 보기

로그인이나 파일처럼 위에서 안 되는 것을 볼 때, Go가 없을 때 씁니다. `LOFT_ADDR` 를 적으면 브라우저 안의 loft 대신 그 서버의 데이터를 봅니다.

```sh
go run ./cmd/loft init --name "우리 회사" --password admin1234 --demo   # 처음 한 번
go run ./cmd/loft serve                                                 # 다른 터미널에서

cd ts && LOFT_ADDR=http://localhost:8080 npm run studio
```

- **서버는 버려도 되는 데모로만 띄웁니다.** Preview에서 누른 것은 그 서버에 실제로 저장됩니다.
- **한 번 로그인합니다.** 캔버스에 로그인 폼이 나오면 **Preview** 로 바꾸어 데모 계정(`minjun-kim` / `demo1234`)으로 로그인하고 **Design** 으로 돌아옵니다. 비밀번호로만 됩니다. SSO는 다른 사이트로 나갔다 와야 해서 캔버스 안에서 되지 않습니다.

## 두 가지로 엽니다

| | 여는 법 | 보이는 값 |
|---|---|---|
| **화면** | 화면 이름 → **Open file…** 에 주소: `/stock`, `/assets/<id>`, `/settings?tab=audit` | loft가 답한 데이터 |
| **뷰** | 같은 곳에 파일 이름: `stock.view.tsx`, `dialogs/move.view.tsx` | `examples.ts` 의 예시 값. 다이얼로그와 비었을 때도 이것으로 봅니다 |

**화면에서 그 안을 고치려면** 아무것도 고르지 않은 채 오른쪽의 **Edit StockView** 를 누릅니다. 주소로 연 파일은 읽고 쓰기만 하고, 그림은 뷰에 있기 때문입니다. 그 화면의 데이터가 그대로 보이고, Preview에서는 버튼도 그 화면의 것이라 정말로 저장하고 지웁니다. 다이얼로그를 여는 버튼은 뷰가 아니라 화면을 열고 누릅니다. 다이얼로그가 화면의 것이기 때문입니다.

탭이 있는 화면(예약, 공간, 리포트)은 오른쪽에 버튼이 둘입니다: 틀을 여는 **Edit ReservationsView** 와 지금 탭의 안을 여는 **Edit CalendarView**. 캔버스를 두 번 누르면 누른 곳의 안쪽 뷰가 열립니다. 다른 탭은 그 탭의 주소(`/reservations?tab=mine`)로 엽니다.

**설정의 탭**은 두 번에 들어갑니다. 탭의 내용을 눌러 고르고 **Edit component**, 이어서 **Edit AuditView**. 탭마다 파일이 따로라 Studio가 한 번에 들어가지 못합니다.

**앱의 틀과 같이 보려면** `With the app around it` 을 켭니다. 메뉴와 위쪽 막대가 함께 그려집니다. 고치는 것은 여전히 그 화면입니다.

## 무엇이 써지나

- 고친 속성 하나가 그 파일의 한 줄로 써집니다. 저장 버튼은 없습니다. 끝나면 `git diff` 로 보고, `npm run check` 를 돌립니다.
- `Shared` 라고 나오는 것은 한 번 적고 여러 곳(표의 줄마다)에 그리는 것입니다. **Edit all uses** 로 고치면 모두 바뀝니다.
- 자물쇠가 있는 값은 코드가 정하는 것이라 Studio에서 고치지 않습니다.
- 화면이 `no catalog` 라며 뜨지 않으면 Studio를 껐다가 다시 띄웁니다. 띄워 둔 채 파일이 한꺼번에 많이 바뀐 뒤에 한 번 있었습니다.
- 서버의 데이터와 예시 값은 Studio가 고치지 않습니다. 예시는 그 영역의 `examples.ts` 를 고칩니다.
- 폭은 위의 `320 / 480 / 960` 이나 숫자로 바꿉니다. **표를 고칠 때는 960** 으로 둡니다. 표가 760보다 좁으면(리포트는 700) 줄이 목록처럼 바뀌고, 숫자가 많은 표는 일부 값이 줄을 펼쳐야 나옵니다.

## 설정이 있는 곳

- `ts/nox-studio.config.ts`: 어떤 파일을 화면으로 보는지
- `ts/studio/setup.tsx`: 앱의 providers, 영역마다의 `examples.ts`, 주소로 열 때의 로그인과 앱의 틀(`live.tsx`)
- `ts/studio/sandbox.ts`: 브라우저 안의 loft를 띄우고 누구로 볼지 정합니다. 서버는 `wasm/main.go`, 데모 데이터는 `wasm/demo` 이고, 둘 다 `scripts/sandbox.sh` 가 `ts/studio/.sandbox/` 에 만듭니다. git에는 넣지 않습니다.
- Studio의 버전은 `ts/package.json` 에 있습니다. 올리는 법은 [ui.md](ui.md#nox의-버전)에 있습니다.

새 화면이나 뷰를 더해도 이 파일들은 고치지 않습니다. `routes.ts` 와 `examples.ts` 를 모아 갑니다.

## 브라우저 안의 loft

payday의 sandbox입니다. `loft serve` 와 같은 서비스, 같은 권한 검사(`cmd.Build`, `Server.Chain`)를 WebAssembly로 빌드해 Web Worker에서 돌립니다. 다른 것은 `wasm/main.go` 의 머리말에 있습니다.

- 스키마를 바꾸면 `PDTEST_UPDATE=1 go test ./wasm/schema` 로 `schema.sql` 을 다시 씁니다. 안 쓰면 `go test ./...` 가 실패합니다.
- 프로세스에서만 되는 패키지(데이터베이스 드라이버, 마이그레이션)를 `cmd` 나 `internal/setup` 이 가져오면 빌드가 거절합니다. 파일을 `//go:build !js` 로 나누거나 `cli` 에 둡니다. CI의 `go` 작업이 확인합니다.
- 데모 데이터는 `loft init --demo` 와 같은 코드(`internal/setup`)로 만들어 SQL로 넣습니다. 브라우저에서 하나씩 만들면 몇 분이 걸립니다.
- 앱에는 들어가지 않습니다. `npm run build` 의 결과와 이미지는 그대로입니다.
