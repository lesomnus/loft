# Kubernetes에 Loft 배포하기 (운영자)

이 디렉터리는 Loft의 **참조 배포**입니다. 배포가 실제로 돌리는 매니페스트를 kustomize base로 두고, 실제 배포는 이 위에 얹는 **오버레이**입니다(GitOps 저장소, Argo CD 등). roster의 `deploy/`와 같은 방식입니다.

```yaml
resources:
  - github.com/lesomnus/loft//deploy/k8s?ref=<커밋>   # 브랜치가 아니라 커밋으로 고정합니다
```

**roster는 따로 배포합니다**(self-hosted의 모양, design 9.10). 사람과 로그인, 테넌트의 관리자가 구성원을 넣고 빼는 화면(user console)은 roster의 것이고, Loft는 roster의 테넌트 하나를 워크스페이스로 섬기는 앱입니다(D85, D87). roster의 배포는 roster의 참조 배포(roster의 `deploy/`)를 오버레이로 띄웁니다. Loft의 base는 그 roster에 테넌트의 키로 붙는 설정으로 시작합니다(아래 12).

`scripts/cluster.sh`가 이 base를 오버레이(`scripts/cluster/`)째로 k3d에 띄워 확인하고, CI의 `cluster` 작업이 PR마다 같은 것을 돌립니다. 그래서 매니페스트가 조용히 깨지지 않습니다. `scripts/cluster/`는 그대로 오버레이의 작성 예이기도 합니다(Secret만 빼고. Secret은 스크립트가 만듭니다). **그 rig은 roster를 따로 띄우지 않고 내장 roster로 돕니다**(`scripts/cluster/config.yaml`의 `auth.roster.db`). roster를 곁에 둔 모양은 `deploy/compose`가 CI의 `bundle` 작업에서 처음부터 로그인까지 확인합니다.

## 무엇이 있나

| | |
| --- | --- |
| `loft` Deployment | 파드 하나에 컨테이너 셋: `migrate`(init 컨테이너, `loft migrate`), `loft`(`loft serve`, 8080), `loft-admin`(운영자 진입점, 8081) |
| PVC 셋 | `loft-files`(첨부), `loft-audit`(감사 기록 보관소), `loft-checkpoints`(그 체크포인트). 모두 ReadWriteOnce |
| 컴포넌트 `witness/` (선택) | 감사 기록의 증인 저장소(`store:`)를 위한 PVC `loft-witness`와 그 마운트. base에는 넣지 않습니다(아래 6) |
| `loft` Service | 8080 하나. 인그레스가 이리로 보냅니다. 운영자 진입점에는 Service가 없습니다 |
| NetworkPolicy `loft` | 네트워크로는 8080만 받습니다. gRPC(50051)와 운영자 진입점(8081)에는 아무것도 닿지 않습니다 |
| ConfigMap `loft` | `config.yaml`, 모든 프로세스가 `--config`로 읽는 파일 |

**Secret은 없습니다.** 오버레이가 같은 이름으로 가져옵니다. base에 Secret이 있으면 오버레이의 것과 이름이 부딪혀 빌드가 되지 않습니다(roster가 겪은 일).

파드는 `restricted` Pod Security를 통과합니다. root가 아닌 사용자(65532)로 돌고, 루트 파일 시스템은 읽기 전용이며, 권한은 모두 내려놓고, 서비스 계정 토큰도 받지 않습니다.

## 왜 파드 하나인가

- **볼륨이 ReadWriteOnce라서.** 어느 클러스터에나 있는 종류이지만 한 노드에만 붙습니다. 그래서 첨부와 감사 기록을 여는 프로세스(서버와 운영자 진입점)를 같은 파드에 둡니다.
- **`Recreate`라서.** 이전 파드가 내려간 뒤에 새 파드의 init 컨테이너가 마이그레이션합니다. 그래서 어떤 빌드도 자기가 모르는 스키마로 서비스하지 않습니다. 대신 배포할 때마다 수십 초 끊깁니다.
- **두 대 이상으로 가려면** 첨부와 감사 기록을 모든 노드가 닿는 곳에 둡니다(S3는 loft#45, 아니면 ReadWriteMany 스토리지). 그다음에 할 일:
  - 복제본을 늘리고 `RollingUpdate`로 바꿉니다.
  - 운영자 진입점을 Deployment 하나로 따로 뺍니다.
  - 마이그레이션은 이전 빌드가 견딜 수 있는 것만 합니다(아래 "되돌리기").

## 오버레이가 가져올 것

1. **namespace.** `pod-security.kubernetes.io/enforce: restricted` 라벨을 붙이기를 권합니다.
2. **Secret 셋.** 저장소에는 SOPS(ksops) 같은 것으로 암호화해 둡니다.

   | Secret | 키 | 내용 | 만드는 법 |
   | --- | --- | --- | --- |
   | `loft` | `db-dsn` | Loft의 DB 주소. 예: `postgres://loft:…@db:5432/loft?sslmode=require` | |
   | | `roster-db-dsn` | 내장 roster의 DB 주소. 내장 roster로 써 볼 때만 둡니다(아래 12). Loft와 다른 데이터베이스입니다 | |
   | | `signing-key` | 다운로드 링크 서명, 그리고 세션의 키를 보관하는 키([세션의 키](../../docs/dev/security.md#세션의-키)). 모든 프로세스가 같아야 하고, 바꾸면 모두 로그아웃됩니다 | `openssl rand -base64 32` |
   | | `mail-password` | SMTP 비밀번호. 없어도 됩니다 | |
   | `loft-checkpoints` | `checkpoints.pem` | 감사 기록 서명 키. 잃으면 이전 체크포인트를 검증할 수 없으니 **백업에 함께 넣습니다** | `openssl genpkey -algorithm ed25519` |
   | | `digest.key` | 감사 기록이 행마다 남기는 지문(HMAC)의 키. `loft trail rows`가 이것으로 DB에서 직접 바뀐 행을 찾습니다. 잃으면 이전 지문을 검증할 수 없으니 **백업에 함께 넣습니다**. DB 백업과는 따로 둡니다. init 컨테이너 `migrate`는 이 Secret을 받지 않습니다 | `openssl rand -base64 32` |
   | `loft-admin` | 운영자 이름마다 파일 하나(`operator`) | 운영자 키, 32자 이상. 운영자를 더하면 `admin.keys`에도 이름을 더합니다 | `openssl rand -hex 32` |
   | `loft-search` | `password`, `ca.pem` | 검색 클러스터의 Loft 사용자 비밀번호와 그 클러스터의 CA. 검색을 켤 때만 둡니다(아래 9) | |
   | `loft-levyan-key` | `key` | levyan이 이 배포에 발급한 제품 키(`lvk_…`, `levyan-admin key issue`). 과금을 켤 때만 둡니다(아래 11) | |
   | `loft-roster-key` | `key` | Loft가 roster를 부르는 키. 이 배포가 섬기는 테넌트의 키(`rt_…`)이고, roster 운영자가 Loft를 그 테넌트에 설치한 뒤 만듭니다(아래 12). 내장 roster로 써 볼 때는 두지 않습니다 | |

3. **설정.** base의 `config.yaml`을 복사해 채우고 바꿔 끼웁니다.

   ```yaml
   configMapGenerator:
     - name: loft
       behavior: replace
       files:
         - loft.yaml=config.yaml
   ```

   채울 것:
   - `app.public_url`: 반드시 넣습니다. 없으면 서버가 뜨지 않습니다(loft#40). 라벨 QR이 이 주소를 담으므로 라벨을 인쇄하기 전에 정하고 바꾸지 않습니다.
   - `auth.roster`: roster의 주소, 섬기는 테넌트(`tenant`), roster 화면의 주소(`console_url`). 아래 12.
   - `app.trusted_proxies`: 인그레스 컨트롤러의 주소입니다(아래 5).
   - `app.mail`, `audit.by`: 정해지는 대로 넣습니다(loft#35).
   - 감사 기록의 보존 기간(`audit.retain`, `audit.by`)이 하나도 없어도 `audit.archive` 나 `audit.digest.key` 가 있으면 보존 패스가 돌고, 보관소가 있으면 체크포인트가 남습니다. 기간이 없으면 오래되었다는 까닭으로 DB에서 나가는 행은 없습니다(`docs/runbook/restore.md`).
4. **인그레스.** 호스트, TLS(cert-manager 등), 백엔드 `loft:8080`을 정합니다.
   - 실시간 화면(watch)은 끝나지 않는 응답입니다. 그래서 프록시가 응답을 모아 두거나 일찍 끊으면 안 됩니다.
   - ingress-nginx라면 `nginx.ingress.kubernetes.io/proxy-buffering: "off"`를 주고 `proxy-read-timeout`을 길게 잡습니다.
   - 업로드 크기 제한도 확인합니다. 서버는 32 MiB까지 받습니다.
   - base의 파드는 평문으로 듣고 TLS는 인그레스가 끝냅니다. 파드까지 TLS로 하려면 `config.yaml`에 [`server.tls`](../../docs/dev/security.md#서버가-직접-하는-tls-servertls)를 적습니다. 그러면 8080이 TLS로만 답하므로 두 가지를 함께 바꿉니다. 인그레스가 백엔드를 HTTPS로 부르게 하고(ingress-nginx는 `nginx.ingress.kubernetes.io/backend-protocol: "HTTPS"`), 상태 확인을 HTTPS로 합니다. 바꾸지 않으면 상태 확인이 400을 받아 파드가 준비되지 않고 다시 시작합니다.

     ```yaml
     patches:
       - target: { kind: Deployment, name: loft }
         patch: |
           - { op: add, path: /spec/template/spec/containers/0/readinessProbe/httpGet/scheme, value: HTTPS }
           - { op: add, path: /spec/template/spec/containers/0/livenessProbe/httpGet/scheme, value: HTTPS }
     ```

     kubelet은 인증서의 이름과 CA를 확인하지 않으므로 사설 CA여도 됩니다. 클라이언트 인증서는 내지 않으므로 `client_ca`를 적으면 `client_cert_optional: true`도 적습니다.
5. **NetworkPolicy 좁히기.** `from`을 인그레스 컨트롤러로 좁힙니다.
   - 그래야 `trusted_proxies`에 파드 네트워크 전체를 넣어도 안전합니다. 서버에 바로 닿는 파드는 X-Forwarded-For를 마음대로 적을 수 있기 때문입니다.
   - 예는 `scripts/cluster/kustomization.yaml`의 patch에 있습니다(Traefik, `kube-system`).
6. **스토리지.** `storageClassName`과 크기를 정합니다. 체크포인트는 삭제를 거부하는 클래스가 있으면 그것을 씁니다(`docs/runbook/trail-integrity.md`).
   - **감사 기록의 증인.** base의 설정은 `audit.checkpoints.witnesses: ["log:"]`입니다. `log:`는 볼륨이 필요 없지만, 런북의 경보 두 개를 걸어야 증인 노릇을 합니다. 체크포인트를 따로 들어 두는 저장소(`store:`)도 두려면 컴포넌트를 넣고 설정에 이름을 적습니다. `scripts/cluster/`가 그 예입니다.

     ```yaml
     components:
       - github.com/lesomnus/loft//deploy/k8s/witness?ref=<base와 같은 커밋>
     ```

     ```yaml
     audit:
       checkpoints:
         witnesses: ["log:", "store:/var/lib/loft/witness"]
     ```

     `loft-witness`는 보관소와 다른 스토리지에, DB·보관소와 다른 권한으로 둡니다. 삭제를 거부하는 클래스면 더 좋습니다. 보관소와 같은 디스크의 증인은 증인이 아닙니다. 둘 다에 손댈 수 있는 사람은 둘에서 함께 지웁니다.
7. **이미지.** 태그가 아니라 digest로 고정합니다: `images: [{name: ghcr.io/lesomnus/loft, digest: sha256:…}]`.
8. **PostgreSQL.** Loft의 데이터베이스 하나입니다. roster의 것은 roster의 배포가 씁니다(아래 12). 내장 roster로 써 볼 때만 그 데이터베이스가 하나 더 필요합니다.
   - 필요한 확장은 `btree_gist` 하나입니다. 검색은 9의 검색 엔진이 답하고, 없으면 데이터베이스가 인덱스 없이 답합니다.
   - 어디서 돌릴지(operator인지 관리형인지)는 백업과 함께 정합니다(loft#37).
   - LISTEN과 세션 잠금은 트랜잭션 모드 풀러를 거치면 안 됩니다. 풀러를 쓴다면 `watch.dsn`과 `spin.dsn`에 DB로 바로 가는 주소를 줍니다. `migrate` 컨테이너도 세션 잠금을 쥐므로, 그 컨테이너의 `db.dsn`도 DB로 바로 가는 주소여야 합니다.
9. **검색(선택).** OpenSearch와 한국어 분석기 nori가 검색에 답하게 합니다(D31).
   - 클러스터는 이 구성에 들어 있지 않습니다. 공식 Helm 차트나 OpenSearch Kubernetes Operator로 따로 띄웁니다. 이미지는 nori를 넣은 `deploy/opensearch`를 씁니다.
   - 클러스터에 Loft의 role과 사용자를 만듭니다. role은 bulk 쓰기와 자기 인덱스뿐입니다([검색 엔진](../../docs/dev/search.md#운영-구성에서-켜기)).
   - Secret `loft-search`에 그 사용자의 `password`와 클러스터의 `ca.pem`을 넣습니다. 파드의 세 컨테이너(migrate, loft, loft-admin)가 모두 `/run/secrets/loft-search`에 붙여 받습니다. 운영자가 파기한 워크스페이스도 색인에서 빠져야 하기 때문입니다.
   - `config.yaml`의 `search` 주석을 풀어 주소를 넣습니다(payday의 `search` 블록, D93). 비밀번호와 CA는 붙인 파일에서 `password_file`, `ca_file`로 읽습니다(엔진을 만들 때 한 번).
   - 색인은 서버가 처음 뜰 때 DB로 만들고, 그다음부터 바뀐 것을 따라갑니다. 색인은 사본이라 클러스터의 데이터를 백업하지 않아도 됩니다.
   - NetworkPolicy는 들어오는 것만 막으므로, 파드에서 클러스터로 나가는 길은 열려 있습니다. 클러스터 쪽에서 Loft의 파드만 받도록 좁힙니다.
10. **수집기(선택).** `config.yaml`의 `otel:`이 로그·추적·지표를 OTLP로 수집기에 보냅니다. 없으면 요청 로그는 표준 출력에만 나옵니다.
    - 노드마다 수집기가 있으면 파드가 받는 `HOST_IP`(그 노드의 주소)로 보냅니다. Service 뒤의 수집기라면 그 주소를 씁니다. 예는 `config.yaml`의 주석에 있습니다.
    - 서버와 운영자 진입점이 같은 설정으로 함께 보냅니다. 둘 다 `service.name`이 `loft`입니다.
    - 대시보드는 [`deploy/observe`](../observe/README.md)에 있습니다. ClickHouse 위의 Grafana입니다. 노드마다 수집기와 ClickHouse가 없으면 같은 곳의 `node/`와 `clickhouse/`를 함께 띄웁니다. 경보는 아직 없고, 무엇에 걸지는 `docs/runbook/observe.md`에 있습니다(loft#38).

11. **과금(선택).** 워크스페이스마다 가진 것(자산 수, 첨부 저장량, 구성원 수, 이력 보존 기간)을 재서 청구 서비스 levyan에 넘깁니다(design 7장, D59). 시작할 때와 자정(UTC)마다 재고, 워크스페이스를 파기하기 직전에 한 번 더 잽니다.
    - levyan은 이 구성에 들어 있지 않습니다. levyan의 `deploy/k8s`로 따로 띄우고, levyan의 운영자가 제품과 가격표의 미터를 만들고 키를 발급합니다([과금과 결제](../../docs/dev/billing.md#levyan에서-할-일)).
    - 키를 Secret `loft-levyan-key`의 `key`에 넣습니다. 서버와 운영자 진입점 컨테이너가 `/run/secrets/loft-levyan/`에서 받습니다. 둘 다 같은 서버를 짓기 때문입니다. 마이그레이션은 재지 않으므로 받지 않습니다.
    - `config.yaml`의 `app.billing` 주석을 풀어 levyan의 주소를 넣습니다. levyan의 참조 배포는 클러스터 안에서 평문 gRPC(50051)이므로 `insecure: true`를 씁니다. 그 밖이면 TLS이고, 사설 CA는 `tls.ca`로 줍니다(PEM 그대로, 또는 `${file:/경로}`).
    - levyan의 NetworkPolicy가 Loft의 파드(`app.kubernetes.io/name: loft`, namespace의 이름)만 받도록 좁힙니다(levyan의 `deploy/k8s/README.md` 4). Loft의 NetworkPolicy는 들어오는 것만 막으므로 나가는 길은 열려 있습니다.
    - 키가 없거나 `lvk_`로 시작하지 않으면 서버가 뜨지 않습니다. levyan이 답하지 않으면 서버는 그대로 돌고, 그 값을 다시 보냅니다. 그동안 복구 기간이 지난 워크스페이스는 마지막 측정 없이 파기되고, 경고 로그에 남습니다(design 7.3).
12. **roster.** 사람과 로그인, 구성원을 넣고 빼는 화면이 roster의 것입니다. 다른 앱(levyan 등)도 같은 사람을 물을 수 있습니다([roster를 따로 운영할 때](../../docs/dev/identity.md#roster를-따로-운영할-때)).
    - **roster의 배포.** roster의 참조 배포(roster의 `deploy/`)를 커밋으로 고정해 오버레이로 띄웁니다. 데이터 플레인과 컨트롤 플레인의 DB, Secret, 호스트는 그 오버레이의 것입니다(roster의 `deploy/README.md`). roster의 커밋은 Loft가 링크한 것(Loft의 `go.mod`)이거나 그 뒤의 것으로 고릅니다.
    - **사람 화면(user console).** roster의 설정에서 켭니다: `sign_in.enabled: true`, `server.console.dir: /usr/share/roster/console`(이미지에 들어 있습니다). 화면은 데이터 플레인의 HTTP 리스너(Service `roster-data`의 `http`, 8081)에서 열리므로, 인그레스가 화면만의 호스트(예: `id.example.com`)를 그리로 보냅니다. Loft와 다른 호스트입니다. 세션 쿠키(`__Host-`)가 호스트에만 붙고, roster는 브라우저가 연 이름(`X-Forwarded-Host`)으로 어느 테넌트인지 압니다.
    - **roster에서 할 일**은 roster 운영자가 roster의 상자에서, 자기 이름으로(`--as`) 합니다. Loft는 테넌트에 앱으로 설치됩니다. 설치할 것은 Loft의 저장소에 있는 문서 [`deploy/roster/app.yaml`](../roster/app.yaml)이 말하고, 올릴 이미지와 같은 커밋의 파일을 표준 입력으로 줍니다. 아래는 저장소의 뿌리에서 하는 것입니다. `--administer` 는 Loft를 관리할 사람이고, `k` 는 키가 부를 수 있는 것 전부(문서의 `allow` 와 `itself`)입니다. 설치가 끝에 말하는 `roster control key add --narrowed loft` 는 따르지 않습니다. 무엇이 무엇을 주는지는 [`deploy/compose`의 처음 띄우기](../compose/README.md#처음-띄우기)와 같습니다. 테넌트의 첫 관리자 `admin` 을 이름 대면 그 사람이 Loft가 역할에 줄 수 있게 한 메서드를 모두 부르고 roster에서 Loft의 역할을 사람에게 묶습니다. 다른 사람을 이름 대도 됩니다.

      ```sh
      r() { kubectl -n roster exec -i deploy/roster -c roster -- /usr/local/bin/roster --config /config/config.yaml "$@"; }
      r init                                                  # roster 운영자 admin. 한 번만
      r --as admin tenant add @acme '{"name": "ACME"}'        # 테넌트와 그 관리자 admin
      r --as admin vouch reset @acme/admin                    # 테넌트 관리자의 비밀번호, 한 번 출력
      r --as admin host add '{"tenant": {"alias": "acme"}, "name": "id.example.com"}'
      r --as admin app install --tenant acme --file /dev/stdin --administer admin < deploy/roster/app.yaml
      k=/roster.VouchService/Verify,/roster.HolderService/Get,/roster.TenantService/Get,/roster.MeService/Get
      k=$k,/roster.EmailService/List,/roster.EmailService/Get,/roster.SyncService/Watch,/roster.HolderService/Reaches,/payday.TokenService/Introspect
      k=$k,/roster.RoleService/Add,/roster.RoleService/Get,/roster.RoleService/Widen,/roster.BindingService/Add
      r --as admin key add --tenant acme --holder loft --name loft --allow "$k"   # rt_… → Secret loft-roster-key의 key
      ```

    - **base가 하는 것.** Secret `loft-roster-key`의 `key`를 세 컨테이너(`migrate`, `loft`, `loft-admin`)의 `/run/secrets/loft-roster/`에 붙입니다. 셋 모두 설정의 roster를 열고, 열 때 키를 읽기 때문입니다. 이 Secret도, Secret `loft`의 `roster-db-dsn`도 `optional`입니다. 그래서 같은 base로 내장 roster도 띄웁니다.
    - **설정.** base의 `config.yaml`이 이 모양입니다. 섬기는 테넌트는 키의 테넌트이고, `tenant:`를 적으면 그것과 맞아야 합니다. roster의 참조 배포는 클러스터 안에서 평문 gRPC(Service `roster-data`, 8080)이므로 `insecure: true`를 씁니다. 그 참조 배포에는 NetworkPolicy가 없으니, roster의 오버레이가 Loft의 파드(와 roster를 묻는 다른 앱의 파드)만 그 포트에 닿게 합니다. 그 밖이면 TLS이고, 사설 CA는 `ca`로 줍니다(PEM 그대로, 또는 `${file:/경로}`). 둘을 함께 적으면 시작하지 않습니다.

      ```yaml
      auth:
        roster:
          addr: roster-data.roster.svc:8080
          insecure: true
          key: file:/run/secrets/loft-roster/key
          tenant: acme
          console_url: https://id.example.com/
      ```

    - **터미널의 로그인(선택).** `loft auth login` 을 켜려면 `config.yaml` 의 `terminal` 주석을 풀고, 적은 길을 roster에 준비합니다. 둘 중 하나나 둘 다입니다.
      - **발급자로**(`client_id`, `audience`): roster의 Hydra에 터미널의 클라이언트를 등록합니다. 본은 [`deploy/roster/cli.json`](../roster/cli.json)이고, `client_id` 와 `audience`, 그리고 `redirect_uris` 의 호스트를 이 배포의 것으로 바꿉니다. 브라우저의 클라이언트(`auth.sso`)에 더해 하나 더이고, 비밀이 없습니다. **`audience` 는 어느 클라이언트의 이름과도 달라야 합니다**(ID 토큰이 액세스 토큰으로 읽힙니다). 필드마다 무엇인지는 [발급자에 등록할 클라이언트](../../docs/dev/identity.md#발급자에-등록할-클라이언트)에 있습니다.
      - **계정 앱으로**(`account`): roster의 계정 앱에 `account.terminal: true` 를 켜고, 그 호스트를 테넌트의 `Host` 행에 적습니다. `--allow` 로 좁힌 로그인은 이 길에만 있습니다.
    - **내장 roster로 써 볼 때**는 `auth.roster`에 `db:`만 두고(Secret `loft`의 `roster-db-dsn`), `loft init`이 테넌트와 소유자까지 만듭니다. 사람을 넣고 빼는 화면이 없으므로 시험과 써 보기용입니다. `scripts/cluster/`가 그 예입니다.
    - **내장 roster에서 옮길 때**는 이 순서로 합니다. 사람과 비밀번호가 내장 roster의 DB에 있으므로, 그 DB가 그대로 외부 roster의 것이 됩니다.
      1. **같은 데이터베이스.** `roster-db-dsn`이 가리키던 DB를 그대로 씁니다. 옮기거나 복사하지 않습니다. 사람과 비밀번호, 테넌트(따로 적지 않았다면 `loft`), 내장 roster가 Loft를 앱으로 설치하며 만든 홀더 `loft`와 역할 `loft-app`·`loft-everything`, 그 바인딩이 모두 그대로 있습니다.
      2. **roster의 Deployment.** roster의 참조 배포(roster의 `deploy/`)를 오버레이로 띄우고, 데이터 플레인의 `db:`를 그 DB로 바꿉니다. 컨트롤 플레인의 DB(`control.db`)는 따로 둡니다(참조 배포는 자기 볼륨에). 컨트롤 플레인이 없는 roster는 키를 읽지 않고 부르는 쪽이 말하는 이름을 믿으므로, 빼지 않습니다. roster의 커밋은 지금 Loft가 링크한 것(Loft의 `go.mod`)이거나 그 뒤의 것으로 고릅니다. 내장 roster가 DB를 그 판의 모양으로 마이그레이션해 두었기 때문입니다.
      3. **설치와 키.** 내장 roster는 Loft를 아무도 관리자로 이름 대지 않고 설치했으므로, 같은 설치를 한 번 더 하며 관리할 사람을 이름 댑니다. 이미 있는 역할은 그대로 두고 그 사람에게 묶기만 합니다. 그리고 홀더 `@loft/loft`에 그 테넌트의 키(`rt_…`)를 만들어 Secret `loft-roster-key`의 `key`에 넣습니다. `k` 는 위의 것입니다. 키는 한 번만 출력되므로 바로 Secret에 넣습니다. 사람 화면의 호스트도 그 테넌트의 것으로 적습니다(`host add`, 위).

         ```sh
         r --as admin app install --tenant loft --file /dev/stdin --administer admin < deploy/roster/app.yaml
         r --as admin key add --tenant loft --holder loft --name loft --allow "$k"
         ```

      4. **설정.** `auth.roster`를 위의 모양으로 바꿔 sync합니다. 새 파드부터 Loft가 그 roster에 묻습니다. `roster-db-dsn`은 Loft가 더 읽지 않으므로 지워도 되고, 되돌릴 때를 위해 두어도 됩니다.

      앞의 것이 없는 채로 설정을 바꾸면 새 파드가 뜨지 않거나(키가 없으면 `auth.roster.key`를 읽지 못합니다), 로그인과 세션이 거부됩니다(roster에 닿지 않으면 503). 되돌릴 때는 roster의 Deployment를 내리고 설정을 내장 roster의 것으로 되돌립니다. 같은 DB이므로 그 사이 roster에서 바꾼 사람과 비밀번호도 그대로입니다.
    - **Loft의 holder가 가진 역할.** 어느 길로 들였든 roster의 역할 `loft-app`(문서의 `allow`)과 Loft의 역할 `loft-everything`(`/loft.*/*`), 그리고 Loft를 위한 `app-administrator` 입니다. 새 판이 roster에 더 묻게 되면 같은 설치를 다시 해서 더합니다([roster에 더 묻는 판으로 올릴 때](../../docs/dev/identity.md#roster에-더-묻는-판으로-올릴-때)). 사람에게 묶는 Loft의 역할(`loft-owner` 등, D89)과는 다릅니다. 테넌트의 키(`rt_…`)는 허용한 메서드로도 좁혀지므로, 더한 것이 있으면 키도 새로 만듭니다.

## 처음 띄우기

roster가 먼저입니다. Loft는 roster의 테넌트에 설치되는 앱이고, 그 테넌트의 키로 뜨기 때문입니다.

```sh
# 1. roster: 그 오버레이를 띄우고, 운영자·테넌트·화면의 호스트·Loft의 설치·키 (위 12)
# 2. Loft의 데이터베이스 하나와 Secret 넷(위의 표, loft-roster-key에 1의 키)
# 3. sync. Argo CD가 아니라면:
kubectl apply -k <오버레이>
kubectl -n loft rollout status deploy/loft

# 4. 워크스페이스와 소유자: 섬기는 roster 테넌트를 같은 ID로 세우고, 테넌트의 관리자(--login, 기본 admin)를
#    소유자로 둡니다. 그 사람은 1에서 받은 비밀번호로 Loft에 로그인합니다.
kubectl -n loft exec deploy/loft -c loft -- loft --config /etc/loft/loft.yaml init --name "ACME"

curl https://<호스트>/healthz   # ok
```

구성원은 테넌트의 관리자가 roster의 화면(`console_url`)에서 넣습니다. 넣은 사람이 처음 Loft에 로그인하면 구성원이 됩니다.

내장 roster로 써 볼 때는 1 대신 Loft의 데이터베이스 옆에 roster의 것을 하나 더 두고(`CREATE DATABASE roster OWNER loft;`, Secret `loft`의 `roster-db-dsn`), 4의 `loft init`이 테넌트(`auth.roster.tenant`, 비우면 `loft`)와 소유자를 만들고 비밀번호를 한 번 보여 줍니다(`--login owner --person "홍길동" --email owner@example.com`).

## 새 버전 올리기

넘는 판에 한 번 할 일이 있으면 [판을 올릴 때](../../docs/runbook/upgrade.md)에 있습니다. 출시 전에는 이전 빌드의 데이터를 옮기지 않으므로, 호환 세대(`.github/compat-epoch`)가 바뀐 빌드로는 올리지 않고 처음부터 다시 만듭니다.

1. **빌드.** main에 머지되면 CI의 `image` 작업이 모든 검사가 통과한 뒤 `ghcr.io/lesomnus/loft:edge`로 올립니다. digest는 그 실행의 요약(Summary)에 남습니다. 오버레이에는 `edge`가 아니라 이 digest를 적습니다.
2. **새로 필요한 것.** 지금 올라가 있는 커밋과 새 커밋 사이에 이 디렉터리가 어떻게 바뀌었는지 봅니다: `git diff <지금 커밋>..<새 커밋> -- deploy/k8s`. 위 표에 Secret의 키가 늘었거나 `config.yaml`이 새 파일을 가리키면, **그 Secret을 먼저 넣고** 설정과 digest는 그다음에 sync합니다.
   - 순서를 거꾸로 하면 새 파드의 `loft`와 `loft-admin`이 파일이 없다며 뜨지 않습니다(`digest: key: open /run/secrets/loft/digest.key: no such file or directory`). `Recreate`라 이전 파드는 이미 내려가 있으니, Secret을 넣을 때까지 끊깁니다.
   - Secret을 오버레이에 함께 두었다면(SOPS) 같은 커밋에 넣어 한 번에 sync하면 됩니다. 따로 넣는다면 먼저 넣습니다.
   - **roster에 더 묻는 것.** 올릴 커밋의 `deploy/roster/app.yaml` 로 roster의 상자에서 설치를 다시 합니다: `r --as admin app install --tenant acme --file /dev/stdin < deploy/roster/app.yaml`(`r` 은 위 12). 더할 것이 없으면 아무것도 바뀌지 않습니다. 키가 모자라다고 하면 그 줄이 말하는 명령으로 새로 만들어 Secret `loft-roster-key` 에 넣고, digest는 그다음에 sync합니다([roster에 더 묻는 판으로 올릴 때](../../docs/dev/identity.md#roster에-더-묻는-판으로-올릴-때)).
3. **스테이징.** 스테이징 오버레이의 digest를 바꿔 sync합니다. `healthz`, 로그인, 바꾼 기능을 확인합니다.
4. **운영.** 같은 digest를 운영 오버레이에 넣고 sync합니다.
   - 이전 파드는 답하던 것을 답하고 내려갑니다. 화면이 열려 있으면 5초쯤, 가장 오래 걸려 15초이고, 파드에는 30초(`terminationGracePeriodSeconds`)를 줍니다. 오버레이에서 15초 가까이로 줄이지 않습니다([멈출 때](../../docs/guide/operator.md#멈출-때)).
   - 순서는 이렇습니다: 이전 파드가 내려가고, 새 파드의 `migrate`가 테이블을 맞추고, 그다음 `loft`와 `loft-admin`이 뜹니다. 그동안 수십 초 끊깁니다.
   - 마이그레이션은 따로 하는 단계가 아니라 init 컨테이너입니다. 실패하면 파드가 뜨지 않고 다시 시도합니다. 이전 파드는 이미 없으니 그때는 되돌립니다.
5. **확인.** `kubectl -n loft rollout status deploy/loft`로 상태를 보고 `kubectl -n loft logs deploy/loft --all-containers`로 로그를 봅니다.

## 되돌리기

- **오버레이의 digest를 이전 것으로 되돌려 sync합니다.** 급하면 `kubectl -n loft rollout undo deploy/loft`로 먼저 되돌리고 Git도 맞춥니다. 자동 sync라면 Git을 맞춰야 다음 sync가 다시 올리지 않습니다.
- **스키마는 되돌리지 않습니다.**
  - 이전 빌드는 새 빌드가 **더한** 테이블·컬럼·인덱스를 무시하고 뜹니다. `serve`의 스키마 확인은 없어진 것만 따지기 때문입니다.
  - 하지만 새 빌드가 컬럼의 타입이나 NULL 허용을 바꿨다면 이전 빌드는 뜨지 않습니다.
  - 새 빌드가 기본값 없는 필수 컬럼을 더했다면 이전 빌드는 그 표에 쓰지 못합니다.
  - 그런 변경은 두 번에 나눠 배포합니다. 먼저 넓게 더하고(NULL 허용, 기본값), 다음 배포에서 좁힙니다.
- **DB를 백업에서 복원했다면** 런북의 "DB를 백업에서 복원했을 때"를 따릅니다(`docs/runbook/trail-integrity.md`). 복원 순서와 확인은 `docs/runbook/restore.md`에 있습니다.

## 설정을 바꿀 때

- **ConfigMap.** 이름에 내용의 해시가 붙으므로 설정을 바꾸면 파드가 새로 뜹니다. 파드가 하나라 모든 프로세스가 함께 바뀝니다. 동의 문서 버전처럼 "모든 서버를 함께 재시작"해야 하는 것도 저절로 그렇게 됩니다.
- **Secret.** 바꿔도 파드가 새로 뜨지 않습니다. `kubectl -n loft rollout restart deploy/loft`로 다시 띄웁니다.

## 운영자 진입점

네트워크로는 닿지 않습니다. Service가 없고, NetworkPolicy가 8081을 닫습니다. 들어오는 길은 `kubectl port-forward` 하나입니다.

```sh
kubectl -n loft port-forward deploy/loft 8081:8081 &
export LOFT_ADMIN_URL=http://127.0.0.1:8081 LOFT_ADMIN_KEY=file:./operator
loft tenant ls
```

운영자의 일은 모두 이것으로 합니다([운영자 안내서](../../docs/guide/operator.md#운영자-진입점-loft-admin)). 파드 안에서 하는 것은 `migrate`(init 컨테이너)와 워크스페이스를 세우는 `loft init` 뿐입니다. 운영자의 컴퓨터에 `loft` 가 없으면 파드의 것을 씁니다: `kubectl -n loft exec deploy/loft -c loft-admin -- /usr/local/bin/loft --url http://127.0.0.1:8081 --key file:/run/secrets/loft-admin/<이름> tenant ls`.

들어올 수 있는 사람은 그 namespace의 `pods/portforward` 권한(RBAC)을 가진 사람입니다. VPN 대신 클러스터 권한이 첫 번째 문이고, 운영자 키가 두 번째 문입니다. `pods/exec`도 운영자에게만 줍니다. 파드 안에서는 DB 접속 정보가 보이고, `loft init`·`migrate` 는 그것으로 DB에 바로 붙습니다(`docs/dev/security.md`).

## 워크스페이스 내보내기와 복구

파일은 운영자 진입점과 운영자의 컴퓨터 사이에서, 호출 안의 바이트로 오갑니다(D74). 그래서 이미지에 셸도 `tar`도 없어도 `kubectl cp`가 필요 없습니다. 위의 port-forward로 들어와서, 운영자 안내서의 [워크스페이스가 떠날 때](../../docs/guide/operator.md#워크스페이스가-떠날-때)와 [워크스페이스 복구](../../docs/guide/operator.md#워크스페이스-복구)의 순서대로 합니다.

```sh
loft --reason "폐업 전 보관" tenant export --out acme.zip acme
loft tenant verify --file acme.zip
loft tenant purge --yes acme
loft tenant import --file acme.zip --yes
```

- 진입점은 내보내기를 다 만든 뒤에 보내고, 올라오는 파일은 다 받은 뒤에 읽습니다. zip은 순서대로 읽을 수 없기 때문입니다. 그동안 파드의 `/tmp`(emptyDir)에 임시 파일로 두고, 끝나면 지웁니다. 내보내기 크기만큼 자리가 필요합니다. 자산 10만 개 워크스페이스의 내보내기가 125 MB였습니다.
- 받다가 끊기면 반쯤 된 파일은 지워집니다. 종료 코드로 알 수 있고, `tenant verify`도 그런 파일을 거부합니다.
- `--out -`는 내보내기를 stdout으로 쓰고 명령이 하는 말은 stderr로 보냅니다. `--file -`는 stdin에서 읽습니다. 파이프로 옮길 때 씁니다.

## 스테이징

같은 base에 오버레이를 하나 더 둡니다. namespace, 데이터베이스, 호스트, Secret을 모두 따로 갖고, roster도 스테이징의 것(또는 같은 roster의 다른 테넌트)을 씁니다. 운영 키는 쓰지 않습니다. 라벨 QR이 `public_url`을 담으므로 스테이징에서 인쇄한 라벨은 운영에서 쓸 수 없습니다.

## 시험해 보기

```sh
./scripts/cluster.sh          # 띄우고, 확인하고, 내림
./scripts/cluster.sh --hold   # 띄운 채로 둠
```

k3d와 Docker가 필요합니다. 이 체크아웃으로 이미지를 빌드해서 `scripts/cluster/`로 띄우고 다음을 확인합니다.

- `restricted` 아래에서 파드가 뜨고, 마이그레이션이 볼륨 없이 먼저 돕니다.
- 인그레스를 거쳐 로그인되고, 보안 헤더와 CSP가 붙습니다.
- 운영자 진입점은 port-forward로는 키에 답하고, 인그레스 컨트롤러가 아닌 파드에서는 서버에도 진입점에도 닿지 않습니다.
- 새 빌드가 파드를 바꾸고 `rollout undo`가 이전 것을 되돌립니다. 그 사이에도 처음 로그인한 세션이 그대로 살아 있습니다.

roster는 따로 띄우지 않고 내장 roster로 돕니다. roster를 곁에 둔 모양은 `deploy/compose`가 CI의 `bundle` 작업에서 확인합니다.

기본 kubeconfig는 건드리지 않습니다. 스크립트의 k3d 호출은 모두(지우는 것까지) 실행마다 따로 둔 kubeconfig를 씁니다. `--hold`로 남긴 클러스터를 보거나 내릴 때도 자기 kubeconfig로 합니다(스크립트가 그 명령을 출력합니다).

## 이 구성에 없는 것

- PostgreSQL과 그 백업. 무엇을 백업하고 어떤 순서로 되살리는지, 리허설은 `docs/runbook/restore.md`에 있습니다(loft#37)
- 관측(수집기, 대시보드, 경보): loft#38
- 자동 배포: 오버레이의 digest를 바꾸는 것은 사람이 합니다
- 파드 둘 이상: loft#45
