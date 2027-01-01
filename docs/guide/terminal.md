# 터미널과 비서

모든 기능은 API(RPC)이고, 같은 기능을 터미널에서도 씁니다. 터미널은 브라우저와 같은 주소로 접속하고, 같은 권한(roster의 역할)과 같은 벽을 따릅니다. 이 문서는 모두에게 같은 부분입니다. 역할마다 쓰는 명령은 각 안내서에 있습니다.

## 설치

체크아웃에서 `loft` 를 PATH에 둡니다.

```sh
go install ./cmd/loft
```

이 문서의 명령은 `loft ...` 로 적습니다. 체크아웃에서 바로 돌린다면 `go run ./cmd/loft ...` 와 같습니다.

## 로그인

터미널은 배포가 말하는 곳에서 로그인합니다(D98). roster의 발급자이거나 roster의 계정 앱이고, 어느 쪽인지 사람이 고르지 않습니다. 로그인의 명령과 그 플래그는 roster의 것입니다(roster `docs/usage/command-line.md`).

```sh
loft auth login --url https://loft.example       # 어떻게 로그인할지 터미널에서 묻습니다
loft auth login --user kim                       # 비밀번호를 여기서 입력 (--url을 빼면 지금 쓰는 연결의 주소)
loft auth login --browser                        # 이 컴퓨터의 브라우저로 (--no-browser: 주소만 출력)
loft auth login --device                         # 다른 기기에서 열 주소와 코드로
loft auth login --url https://loft.internal --ca ca.pem   # 주소의 인증서를 사설 CA가 서명했을 때
loft auth status                                 # 누구로, 어느 워크스페이스에, 언제까지
loft auth logout                                 # 여기서, 그리고 로그인한 곳에서 끝냄
```

- **배포가 터미널의 로그인을 켜 두어야 합니다**(`auth.terminal`). 켜지 않은 배포와, 계정 앱도 발급자도 없는 내장 roster의 배포에서는 `loft auth login` 이 종료 코드 6으로 끝납니다.
- 배포의 주소는 `https` 여야 합니다. `http` 는 이 컴퓨터의 주소(`localhost`, 루프백 IP)만 됩니다.
- 브라우저와 같은 권한(roster의 역할)을 따릅니다. roster에서 그 사람이 중지·삭제되거나 모든 곳에서 로그아웃하면 터미널도 끝납니다(30초 안에. 발급자로 한 로그인은 [보안](../dev/security.md#터미널의-자격증명)의 예외를 봅니다).
- 처음 오는 사람은 브라우저에서 처음 로그인할 때처럼 구성원이 됩니다. **Loft에서 구성원 자격이 끝난 사람은** 터미널로 되돌아오지 못합니다. 브라우저로 한 번 로그인한 뒤 터미널에서 다시 로그인합니다.
- 로그인은 `~/.config/loft/client.json.sign-ins/` 에 연결마다 따로, 주인만 읽을 수 있게 저장됩니다. 연결(아래)은 `~/.config/loft/client.json` 이고 비밀이 없습니다. 다른 곳에 두려면 `LOFT_CLIENT_CONFIG` 에 경로를 줍니다.
- `--ca` 는 시스템이 모르는 CA의 PEM 파일입니다. 시스템의 CA에 더해 믿고, 연결에 파일의 자리로 남아 그 연결의 모든 명령과 `loft mcp` 가 부를 때마다 읽습니다.
- 배포는 워크스페이스 하나를 섬기므로(D85) 명령은 워크스페이스를 밝히지 않습니다.

### 사람이 없는 곳에서

```sh
loft auth login --user kim --password-file 비밀번호파일        # 아무것도 묻지 않음 (-: 표준 입력)
loft auth login --no-wait --json                              # 주소와 코드만 받고 끝남
loft auth login --wait 60 --json                              # 이어서 승인을 기다림 (아직이면 7)

LOFT_TOKEN=rt_… loft --url https://loft.example asset ls      # 스크립트: roster에서 만든 키로
loft auth login --with-token < 키파일                          # 또는 그 키를 연결에 저장
```

- 스크립트의 키는 그 사람이 roster의 계정 앱에서 Loft를 위해 만든 것(`rt_…`)입니다. 부를 수 있는 메서드를 적어 만들고, 적지 않은 키로는 아무것도 부르지 못합니다.
- 명령이 쓰는 자격증명은 `LOFT_TOKEN`, 저장한 키, 로그인의 순서로 처음 것입니다. `LOFT_TOKEN` 이 있으면 `loft auth login` 은 거부됩니다.
- 발급자로 로그인하는 배포에서 `--password-file` 을 쓰려면 `--agree` 를 함께 줍니다.

### 좁혀서 로그인하기 (`--allow`)

터미널이 부를 수 있는 메서드만 적어서 로그인할 수 있습니다(D33). 비서에게 맡기는 터미널이 그 정도만 하게 하려는 것입니다.

```sh
loft auth login --allow read                                           # 읽기만: 조회, 검색, 이력
loft auth login --allow read --allow /loft.ReservationService/Add      # 읽기와 예약
loft auth login --allow /loft.AssetService/Search --allow /loft.PartyService/Me
```

- `read` 는 읽기만 하는 메서드 가운데 Loft가 내는 모든 역할이 가진 것입니다. 구성원이면 누구나 씁니다. `loft` 가 메서드의 이름으로 하나씩 풀어 적고, 무엇을 청하는지 로그인하기 전에 stderr에 보여 줍니다. 감사 기록, 작업 기록, 리포트처럼 일부 역할만 읽는 것은 들어 있지 않으므로 이름으로 더합니다(`--allow read --allow /loft.AuditService/Recent`).
- 그 밖의 메서드는 하나씩, 이름 전부로 적습니다. 묶음은 `read` 하나이고, 모르는 이름은 종료 코드 2입니다.
- **적은 것 모두가 자기 역할에 있어야 합니다.** 하나라도 없으면 roster가 전부 거부합니다(종료 코드 4). 테넌트가 역할을 좁혀 `read` 의 것이 빠진 사람은 가진 것을 이름으로 적습니다.
- 이미 만든 키는 Loft가 읽기 메서드를 더해도 넓어지지 않습니다. 다시 로그인하면 새 목록입니다.
- 발급자가 있는 배포에서도 roster의 계정 앱에서 만든 키로 끝나므로, 배포가 계정 앱(`auth.terminal.account`)을 말해야 합니다. 말하지 않으면 종료 코드 6입니다. 비밀번호를 받지 않는 배포(`auth.sso_only`)는 roster의 테넌트도 비밀번호를 받지 않을 때(`config.password: false`)만 계정 앱을 말하고, 그때는 계정 앱이 내놓는 다른 방법으로 로그인합니다. Loft는 그것을 시작할 때 한 번 확인합니다. 그 뒤에 roster 운영자가 비밀번호를 다시 켜는 것은 막지 않습니다. 계정 앱을 말하지 않는 배포의 좁힌 키는 roster 운영자가 만들어 줄 수 있습니다(`roster key add --app loft --allow …`).
- 서버가 모든 호출에서 지키므로, 키를 가진 누구도 목록 밖은 하지 못합니다. 키는 90일이고(`--days`) 저절로 이어지지 않습니다.
- `loft auth status` 가 그 목록을 보여 줍니다. 넓히려면 `--allow` 없이 다시 로그인합니다. `/loft.PartyService/Me` 가 없으면 누구인지는 보이지 않습니다.

### 종료 코드

`loft` 의 모든 명령이 같습니다: 0 됨, 2 잘못 쓴 명령이나 요청, 4 로그인하지 않았거나 할 수 없는 일, 5 없음, 6 지금 상태로는 안 됨, 7 서버가 답하지 않거나 아직 승인 전(다시 해 봅니다), 1 그 밖.

## 연결: 누구로 부르는지

명령은 같고, 누가 하는지는 연결이 정합니다(D75). 사람의 연결은 위의 로그인이고, 운영자의 연결은 운영자 진입점의 주소와 키가 있는 곳입니다([배포 운영자](operator.md)). 터미널은 이름 붙인 연결을 여럿 두고, 명령마다 하나를 씁니다.

```sh
loft auth list                          # 연결들과 지금 쓰는 것(*)
loft auth switch <이름>                  # 명령이 쓸 연결을 바꿈
loft --connection <이름> asset ls        # 이 명령만 다른 연결로
loft auth add --url https://loft.example <이름>   # 연결을 이름 붙여 둠
loft auth remove <이름>                  # 연결을 잊음 (사람의 것은 먼저 `loft auth logout`)
```

- `loft auth login --url` 로 로그인하면 연결이 주소의 호스트를 이름으로 생기고, 지금 쓰는 연결이 됩니다. 로그인하지 못했으면 아무것도 남기지 않습니다. 한 주소에 두 사람으로 로그인하려면 `loft auth add` 로 이름을 붙이고 `loft --connection <이름> auth login` 으로 로그인합니다.
- 명령이 쓰는 연결은 위에서부터 처음 것입니다. 같은 수준에서 둘을 주면 거부됩니다.
  1. 명령 앞의 `--connection 이름`, 또는 운영자의 `--key`(주소는 `--url`), 또는 `LOFT_TOKEN` 과 함께 주는 `--url`
  2. 환경의 `LOFT_CONNECTION`, 또는 `LOFT_ADMIN_KEY`(주소는 `LOFT_ADMIN_URL`)
  3. `loft auth switch` 로 고른 것
- 운영자의 연결은 `loft auth add --url http://127.0.0.1:8081 --key file:/경로/키 <이름>` 으로 두고, `loft auth whoami` 가 그 키가 누구인지 말합니다. 키 자체가 아니라 키가 있는 곳(`env:이름`, `file:경로`)만 받고 그것만 저장하며, 두기 전에 진입점에 그 키가 누구인지 묻습니다. 파일에 두지 않고 그 명령만 부를 때는 `loft --url http://127.0.0.1:8081 --key file:/경로/키 <명령>` 입니다.
- 운영자는 명령마다 워크스페이스를 주소로 줍니다.
- 사람의 일인 `loft mcp` 는 운영자의 연결로는 거부됩니다. 다른 종류의 연결로 부른 작업은 어느 연결을 쓰라고 말합니다(`… is a person's, and this is an operator's connection: use a person's`).

## 스키마의 명령: 모든 RPC를 명령으로

```sh
loft asset ls -o wide                                   # 엔터티마다 get·list(ls)·watch·add·patch·erase
loft asset search -o wide '{"q": "노트북"}'              # 그 밖의 작업도 엔터티 아래에
loft asset move <자산 ID> '{"to": {"id": "<공간 ID>"}, "reason": "자리 배치"}'
loft call loft.AssetService.Search '{"q": "노트북"}'     # 아무 RPC나 이름으로
```

명령의 모양은 이렇습니다.

```text
loft [--reason 이유] <엔터티> <작업> [-o 형식] [REF] [요청 JSON]
```

- **명령은 스키마의 이름이고, 작업은 RPC의 이름입니다.** `AddMany` 는 `add-many`, `LinkMember` 는 `link-member` 입니다. 다른 말은 셋뿐입니다: `list` 의 `ls`, `tenant` 의 `workspace`·`ws`, `tenant configure` 의 `conf`·`config`.
- **플래그는 인자보다 앞에 씁니다.** `loft asset search '{"q": "노트북"}' -o wide` 는 `flag must come before arguments` 로 거부됩니다. 명령 앞의 플래그(`--reason`, `--connection`)는 명령 이름보다 앞에 씁니다.
- **`--reason` 은 어느 명령에나 줄 수 있습니다.** 내려받기에는 꼭 필요하고(아래), 바꾸는 명령에 주면 그 명령이 남기는 감사 기록의 줄마다 이유로 남습니다. 1024바이트까지이고, 넘으면 명령이 거부됩니다. 이력에 보이는 사유는 요청의 `reason` 필드이고 이것과 다릅니다.
- **요청**은 JSON입니다. 필드 이름은 스키마의 이름(`date_start`, `dateStart` 모두 됨)이고, ID는 UUID로 씁니다. `-` 를 주면 stdin에서 읽습니다.
- **REF**는 그 행의 ID(UUID)입니다. 워크스페이스는 `@주소`(`@loft`), 구성원 자격은 `@워크스페이스/아이디`(`@loft/haeun-lee`)로도 씁니다.
- **출력**(`-o`)은 `pretty`(기본), `json`, `table`, `wide`(이름과 ID), `name`(ID만 한 줄에 하나), `protojson`, `prototext`, `template=…`(Go 템플릿, ID는 base64)입니다.
- 엔터티마다 할 수 있는 작업은 `loft <엔터티> --help` 가, 모든 명령은 `loft --help-all` 이 보여 줍니다. 도움말은 연결과 상관없이 같습니다. 할 수 없는 작업은 서버가 roster에 물어 거부합니다(`roster에서 받은 역할로는 할 수 없는 작업입니다`).
- 다른 작업이 쓰는 행(`placement`, `link`, `stewardship`, `fact`, `reservation-item`, `allocation`, `custody-line`, `stock-movement`, `purchase-line`)은 도움말에 없지만, 이름으로 부르면 돌고(`loft fact list`) `loft call` 로도 닿습니다. 부를 수 있는지는 다른 작업처럼 서버가 정합니다.

### ID 찾기

화면의 주소에도 ID가 있지만, 터미널에서는 검색으로 찾습니다. `-o name` 은 ID만 출력하므로 셸 변수에 담기 좋습니다.

```sh
loft asset search -o wide '{"q": "PH-004"}'          # 태그, 이름, 시리얼, 모델, 사용자로
loft party search -o wide '{"q": "이하은"}'           # 사람·팀·거래처
loft item-model search -o wide '{"q": "M650"}'       # 모델
loft scan PH-004                                      # 라벨 코드·주소·태그가 가리키는 것

phone=$(loft asset search -o name '{"q": "PH-004"}')
loft asset timeline $phone
```

### 목록과 지켜보기

```sh
loft custody ls -o wide '{"filters": [{"status": "open"}]}'   # 거르기는 filters로
loft asset ls -n 20 -o wide                                   # 몇 개까지
loft asset ls -o json -n 20 | jq -r .next                     # 다음 쪽의 표시
loft asset ls -o wide --next <앞 답의 next>                     # 이어서 읽기
loft asset ls -o wide --reverse                               # 거꾸로
loft asset watch -o table <자산 ID>                            # 바뀔 때마다 한 줄 (--retry: 끊기면 다시)
```

엔터티마다 거를 수 있는 필드는 스키마가 정합니다(예: 지급·대여는 `party`, `status`, `kind`, 예약은 `party`, `status`).

### 내려받기

개인정보가 담긴 내려받기(자산 대장 CSV, 대여 현황 CSV)는 무엇에 쓰는지 명령 앞의 `--reason` 으로 밝혀야 하고, 그 이유는 접속기록에 남습니다. 워크스페이스의 모든 데이터(`tenant export`)는 운영자의 명령입니다(design D83). CSV는 답의 `data` 에 base64로 옵니다.

```sh
loft --reason "11월 자산 점검" asset export -o 'template={{.data}}' | base64 -d > 자산.csv
loft --reason "11월 대여 점검" custody export-outstanding -o 'template={{.data}}' | base64 -d > 대여.csv
```

### `loft call`

이름으로 아무 RPC나 부릅니다. 요청은 protojson 그대로라서, ID는 UUID가 아니라 base64로 씁니다. 엔터티 명령이 있는 것은 그쪽이 편합니다.

```sh
loft call loft.AssetService.Search '{"q": "노트북"}'
loft call /loft.PartyService/Me
```

### 워크스페이스

워크스페이스는 `tenant` 의 작업입니다. `loft workspace`, `loft ws` 도 같습니다.

```sh
loft auth status                                              # 붙어 있는 워크스페이스
loft tenant configure @<주소> '{"name": "연구지원팀 장비"}'       # 소유자: 워크스페이스의 이름 ("" 이면 주소로 부름)
```

워크스페이스를 닫고, 되돌리고, 모든 데이터를 받는 것(`tenant close|restore|export`)은 운영자의 명령입니다(design D83). 사람의 연결로 부르면 아무것도 묻지 않고 운영자의 연결을 쓰라고 말합니다. 필요하면 운영자에게 요청합니다([배포 운영자](operator.md#워크스페이스의-문의)).

### 그 밖의 명령

```sh
loft scan 7K3M-Q9TX                                # 라벨이 가리키는 것
loft asset form 양식.csv                            # 대량 등록 양식
loft asset add-many 입고.csv                        # 무엇이 등록될지와 문제를 줄마다 (아무것도 바꾸지 않음)
loft asset add-many --yes --reason "11월 입고" 입고.csv
```

터미널의 명령은 서버의 설정을 읽지 않습니다. 서버의 설정을 읽는 것은 서버 상자에서 쓰는 `init`, `migrate`, `serve`, `config` 뿐입니다([배포 운영자](operator.md)).

## 비서에게 맡기기 (MCP)

`loft mcp` 는 MCP 서버입니다(D32). Claude Code나 Claude Desktop 같은 MCP 클라이언트가 이 명령을 띄우면, 비서가 터미널에 로그인한 사람으로 워크스페이스를 읽고, 그 사람이 승인한 것을 바꿉니다. 먼저 `loft auth login` 을 하고, `loft` 가 PATH에 있어야 합니다.

```sh
claude mcp add --scope user loft -- loft mcp                      # Claude Code
```

Claude Desktop은 설정 파일(`claude_desktop_config.json`)의 `mcpServers` 에 넣습니다.

```json
{
  "mcpServers": {
    "loft": { "command": "loft", "args": ["mcp"] }
  }
}
```

- **읽는 도구:**
  - 자산 찾기(`search_assets`), 자산 하나(`get_asset`), 이력(`asset_history`), 어느 시점의 모습(`asset_at`)
  - 최근에 일어난 일(`recent_events`, 설정 › 작업 기록과 같은 권한으로 관리자 이상과 감사자), 지급과 대여(`list_custody`), 예약(`reservations`), 예약 하나의 이력(`reservation_history`)
  - 사람과 팀 찾기(`find_people`), 모델 찾기(`find_models`)
  - 재고(`list_stock`), 작업 지시(`list_work_orders`), 실사와 그 결과(`list_counts`), 구매(`list_purchases`)
  - 리포트(`report`): 자산 현황, 대여 현황, 예약 이용률, 실사 결과, 재고 소모. 리포트 화면과 같은 권한(매니저 이상과 감사자)이고, CSV는 내지 않습니다.
  - 누구로 읽는지(`whoami`)
- **쓰기는 미리보기와 적용, 두 단계입니다(D33).**
  - 미리보기 도구는 아무것도 바꾸지 않습니다.
    - `plan_asset`: 등록, 이동, 속성 변경, 담당 지정, 연결, 정정, 등록 취소. 키트에 넣는 연결은 `required` 면 필수 구성품(키트를 예약하면 함께 잡힘), 아니면 선택 구성품이고, 미리보기가 어느 쪽인지 말합니다. 분실·불용·폐기로 바꾸는 미리보기는 그 자산이 남는 키트·그룹을 말하고, `leave_kits` 면 거기서도 뺍니다
    - `plan_custody`: 지급·대여, 반납, 기한 연장, 인수 확인
    - `plan_reservation`: 예약, 확정, 승인, 반려, 취소, 체크인, 완료. 분실·불용·폐기인 것의 예약과, 그렇게 된 것을 예약한 것의 확정·승인·체크인은 미리보기에서 거절하고 무엇이 어떤 상태인지 말합니다(서버도 거절합니다)
    - `plan_stock`: 재고 등록, 입고, 사용, 조정, 이동, 자산으로 전환
    - `plan_count`: 실사 시작, 스캔, 대조, 처리, 마감. 분실 처리도 `leave_kits` 로 키트·그룹에서 뺍니다
    - `plan_work_order`: 수리·점검 접수, 변경, 완료, 취소
    - `plan_purchase`: 구매 등록, 입고
    - `plan_model`: 모델 등록, 변경
    - `plan_label`: 라벨 만들기, 연결, 해제
  - 이 도구들은 바뀔 것을 이름으로 적은 문장("이동: NB-1 개발용 노트북, 본관 › 3층 창고 → 본관 › 4층 회의실 (놓임)")과 토큰을 돌려줍니다.
  - 사람이 그 문장을 보고 "예"라고 하면, 비서가 `apply` 에 토큰과 그 문장을 그대로 넘겨 실행합니다. 문장이 `apply` 의 인자라서, 클라이언트가 실행 전에 묻는 승인 창에도 그 문장이 보입니다.
  - 토큰은 10분 동안, 한 번만 쓰입니다. 같은 작업을 다시 보내도 서버는 한 번으로 처리합니다.
  - 이력에는 그 사람이 한 것으로 남습니다.
- **비서가 할 수 있는 것을 좁히려면** 그 터미널을 `loft auth login --allow` 로 로그인합니다. 보기만 하게 하려면 `--allow read` 입니다. 목록에 없는 쓰기는 미리보기 단계에서 거부됩니다.
- 브라우저와 같은 권한(roster의 역할)과 벽을 따르므로, 비서는 그 사람이 볼 수 있는 것만 봅니다. 서버는 MCP를 모르고, 새로 여는 것도 없습니다.
- 로그인은 부를 때마다 다시 읽습니다. `loft auth login` 은 비서를 다시 띄우지 않아도 다음 호출부터 적용됩니다.
- 도구의 답(자산과 사람의 이름 등)은 비서를 제공하는 쪽으로 갑니다. 그래서 사람의 이메일과 전화번호는 답에 넣지 않습니다.
- 결제(`loft payment ...`)는 비서의 도구에 아직 없습니다.
