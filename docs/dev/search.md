# 검색 엔진 (OpenSearch)

설정에 검색 엔진이 없으면 검색은 데이터베이스가 답합니다(인덱스 없이 그 워크스페이스의 행을 모두 읽습니다). 개발용과 작은 배포에는 그것으로 충분합니다. `search.engine: opensearch` 로 엔진을 주면 OpenSearch와 한국어 분석기 nori가 답합니다. nori는 "웹서버"를 웹 · 서버로, "의자를"을 의자로 나눠서 찾습니다(D31).

자산(`AssetService.Search`)과 사람·팀·거래처(`PartyService.Search`), 모델(`ItemModelService.Search`)을 이렇게 찾습니다. 색인은 payday가 지킵니다(D93): 무엇으로 찾는지는 스키마가 말하고(`proto/loft/*.proto` 의 `search: {fields: [...]}`), 색인할 것은 payday의 큐(`proto/loft/search.proto`)에 쌓이고, payday의 루프가 엔진에 씁니다. 엔진은 payday가 내놓은 OpenSearch 어댑터(`searchopensearch`)입니다. Loft가 가진 것은 세 검색뿐입니다: 낱말마다 엔진에 무엇을 묻는지, 그리고 돌아온 것을 어떤 순서로 보여 주는지입니다(`server/domain/engine.go`).

## 어떻게 찾나

- **검색어의 길이:** 한글·한자·가나가 하나라도 있으면 두 글자부터, 아니면 세 글자부터 찾습니다. 접고(NFKC, 소문자) 공백을 뺀 검색어 전체의 글자 수입니다. "김 민"은 두 글자라 검색입니다. 더 짧으면 엔진이든 데이터베이스든 `InvalidArgument` 로 거절합니다(`internal/search.Enough`). 화면은 짧은 검색어를 보내지 않고, 상자 옆에 그 규칙을 말합니다(`ts/src/api.ts` 의 `searchable`).
- **낱말:** 붙여 쓴 합성어(웹서버)와 조사가 붙은 낱말(의자를)도 낱말로 찾습니다. 입력한 낱말을 모두 가진 것을 찾습니다(`every_word`, 아래). 없는 태그(E2E-ABC12)는 글자 몇 개가 겹치는 다른 자산을 끌어오지 않습니다. 앞의 다섯 낱말까지만 묻습니다.
- **두 낱말:** 둘 다 맞은 것을 먼저 보여 주고, 그다음은 드문 낱말이 맞은 것부터입니다. "GPU 서버"면 GPU서버, NVIDIA GPU, 웹서버 순입니다. 드문지는 이번 결과 안에서 그 낱말이 맞은 행의 수로 정합니다. 색인 전체의 통계가 아닙니다.
- **이름:** 낱말로, 입력하는 중인 앞부분으로, 한 글자 틀린 것으로도 찾습니다. 이름 전체가 맞은 것이 먼저입니다.
- **태그, 시리얼, 사람의 코드, 모델의 코드:** 통째로도, 일부로도 찾습니다.
- **빌려 온 이름:** 자산은 유형, 모델(이름, 제조사, 코드), 사용자의 이름으로도 찾습니다. 사람은 속한 팀의 이름으로 찾고, 팀이 먼저 나옵니다. 모델은 유형의 이름으로 찾습니다. 이 이름은 검색할 때 데이터베이스에서 잇습니다. 자산의 문서는 유형의 이름을 담지 않으므로, 유형 이름을 바꾸면 다음 검색부터 새 이름으로 찾고 문서는 하나만 다시 만듭니다.
- **순서:** 자기 이름·태그·시리얼(사람은 이름·코드, 모델은 이름·코드)이 입력한 것 전체와 같은 것, 맞은 낱말이 많은 것, 드문 낱말이 맞은 것, 자기 글로 맞은 낱말이 많은 것, 그다음 태그(사람과 모델은 이름) 순입니다.
- **수:** 낱말 하나가 한 유형에서 찾는 후보는 5,000개까지입니다. 그보다 흔한 낱말이면 총 개수는 그 언저리에서 멈춥니다. 총 개수가 정확할 필요는 없고 검색이 완벽할 필요도 없습니다(대표, 2026-12-09).

- 저장한 것은 그 응답이 오기 전에 색인에 들어갑니다(`search.Fresh`, gRPC 체인). 저장하고 바로 검색해도 보입니다. 다른 사람이나 다른 프로세스가 바꾼 것은 1초쯤 늦을 수 있습니다.
- 아무것도 입력하지 않은 목록(필터만)은 그대로 데이터베이스가 답합니다. 엔진이 답하지 않으면 검색은 "지금은 검색할 수 없습니다"(`Unavailable`)로 답하고, 데이터베이스로 몰래 넘어가지 않습니다.
- 엔진이 찾은 것은 ID일 뿐이고, 행은 벽을 거쳐 그 순서대로 읽습니다. 색인은 사본이라 누가 무엇을 볼 수 있는지 묻지 않고, 사람의 이메일과 전화번호를 담지 않습니다(이름과 코드는 담습니다. 행이 지워지거나 개인정보 삭제로 바뀌면 문서도 그렇게 됩니다). 브라우저는 OpenSearch에 닿지 않습니다.

## 색인을 만들고 따라가는 법

색인은 payday의 루프(`payday.search.index`, `search.Indexer`)가 만들고 지킵니다. 엔진과 아래의 기록기·루프·gRPC 체인의 것은 배포의 `search` 블록에서 `pd.NewSearcher` 가 한 번에 만듭니다(`cmd/serve.go`의 `Server.Searcher`). 자세한 것은 payday의 [검색 안내](https://github.com/lesomnus/payday/blob/main/docs/guide/search.md) 12–15절입니다.

- **처음과 모양이 바뀐 빌드:** 서버가 뜰 때 색인이 없거나, 이 빌드가 만드는 모양(`search.ShapeOf`: 찾는 유형과 필드)과 다른 색인이면 루프가 DB로 새 색인을 다 채운 뒤 한 번에 바꿔 넣습니다. 그동안 검색은 옛 색인이 답하고, 옛 색인이 없으면 "지금은 검색할 수 없습니다"입니다. 손으로 매기던 `Version` 은 없습니다.
- **바뀐 것이 색인에 닿는 길:** 찾는 행(자산, 유형, 모델, 사람)이 바뀌면 같은 트랜잭션에 큐의 줄이 남고(`pd.SearchRecorder`), 루프가 1초쯤 안에 그 행을 지금 상태로 다시 씁니다. 지운 행과 개인정보 삭제로 바뀐 이름도 이 길로 색인에서 사라집니다.
- **워크스페이스의 파기와 복구:** 행을 지우며 기록기를 지나지 않으므로, 그 트랜잭션에서 큐에 한 줄을 씁니다(`offboard.Deployment.Unindex`, `pd.SearchTenantErased`). 복구는 그 반대입니다(`Reindex`, `pd.SearchTenantRestored`).
- **엔진이 답하지 않으면** 바뀐 것은 큐에서 기다립니다. 로그에는 시작할 때, 이어지는 동안 1분에 한 번, 다시 될 때 남습니다.
- **엔진이 없는 서버:** 그 서버도 큐에 "엔진 없이 돈다"는 한 줄을 지킵니다(`search.Unkept`). 엔진을 단 서버는 그 줄을 보고, 엔진 없이 쓴 것이 있었으면 색인을 다시 만듭니다.

## 운영 구성에서 켜기

운영 구성에서 켜는 법은 `deploy/compose/README.md` 의 "검색을 켜려면"과 `deploy/k8s/README.md` 의 9에 있습니다.

- **이미지:** [`deploy/opensearch`](../../deploy/opensearch/Dockerfile)입니다. 공식 이미지에 nori를 넣었고, 쓰지 않는 플러그인은 뺐습니다. TLS와 인증을 맡는 security 플러그인은 남겼습니다.
- **설정:** payday의 `search` 블록입니다. `options` 는 어댑터가 읽고, 모르는 키는 시작할 때 거절합니다.

  ```yaml
  search:
    engine: opensearch
    options:
      addrs: ["https://search-0:9200"]   # 노드 여럿. 답하지 않는 노드는 건너뜁니다
      username: loft
      password_file: /run/secrets/search_password   # 또는 password: ${env:이름}. 값 그대로 쓰지 마세요
      ca_file: /run/secrets/search-ca.pem   # 또는 ca: PEM 그대로나 ${env:이름}
      index: loft   # 인덱스 이름의 앞부분. 기본값이 없습니다
  ```

  환경변수로는 `LOFT_SEARCH_ENGINE=opensearch` 와 `LOFT_SEARCH_OPTIONS='{"addrs": ["https://search-0:9200"], "index": "loft", "username": "loft", "password_file": "/run/secrets/search_password", "ca_file": "/run/secrets/search-ca.pem"}'` 처럼 씁니다(`loft config env`, `deploy/compose/compose.search.yaml`). 주소는 따옴표로 감쌉니다(감싸지 않으면 YAML의 흐름 모양이 `https://search-0:9200` 을 `https://search-0` 과 `9200` 의 쌍으로 읽습니다). 주소에 사용자와 비밀번호를 넣으면 거절합니다. `loft config` 는 비밀번호를 참조(`${env:...}`)나 `<redacted>` 로만 보여 줍니다. 파일의 경로는 그대로 보여 줍니다.
  - **비밀은 파일로 줍니다**: `password_file` 과 `ca_file` 은 어댑터가 엔진을 만들 때 한 번 읽습니다(끝의 줄바꿈 하나는 뺍니다. 빈 파일, 없는 파일은 그 옵션과 경로를 말하며 거절합니다). `password` 와 `password_file`, `ca` 와 `ca_file` 을 함께 쓰면 거절합니다. `options` 안에서는 `${env:이름}` 만 읽고 `${file:...}` 는 거절합니다. 환경변수의 값(`LOFT_SEARCH_OPTIONS`)은 그대로 읽혀서 그 안의 `${...}` 는 읽지 않습니다. `deploy/compose` 는 Docker의 secret을, `deploy/k8s` 는 붙인 Secret `loft-search` 를 이렇게 읽습니다.
  - `every_word` 는 Loft가 스스로 켭니다. 배포의 설정에 쓰면 거절합니다.
  - `force_refresh` 는 배포가 말하지 않으면 Loft가 켭니다. 저장하는 호출은 그 행을 찾을 수 있게 된 뒤에 답하는데(`search.Fresh`), 켜면 쓴 것을 곧바로 새로 고쳐서 수십 ms에 답합니다. `false` 라고 쓰면 색인의 다음 새로 고침(1초 간격)을 기다려서, 검색되는 행을 저장하는 호출마다 1초까지 늦게 답합니다. 검색되는 행을 1초에 여러 번 쓰는 배포라면 클러스터의 짐을 덜려고 `false` 를 씁니다. 배포가 쓴 값은 그대로 둡니다.
  - `index` 는 배포마다 다르게, 서로의 앞부분이 되지 않게 줍니다(`loft` 와 `loft-eu` 는 안 되고, `loft-main` 과 `loft-eu` 는 됩니다).
  - 인덱스 이름은 어댑터가 정합니다: 유형마다 `<index>-<유형>` 별칭과 그 세대의 인덱스, 그리고 `<index>-_answering` 같은 어댑터의 별칭입니다.
- **Loft 계정의 role:** 클러스터 권한은 bulk 쓰기 하나이고, 인덱스 권한은 자기 이름(`<index>-*`)에만 줍니다. 그 이상은 필요 없습니다. CI가 이 role로 테스트를 돌립니다.

  ```sh
  curl -u admin --cacert root-ca.pem -X PUT https://search-0:9200/_plugins/_security/api/roles/loft \
    -H 'Content-Type: application/json' \
    -d '{"cluster_permissions":["indices:data/write/bulk"],"index_permissions":[{"index_patterns":["loft-*"],"allowed_actions":["indices_all"]}]}'
  ```

- `loft`, `loft-admin`, 마이그레이션이 모두 같은 `search` 블록을 받습니다. 운영자가 워크스페이스를 파기한 것도 큐에 닿아야 하고, 운영자의 명령이 같은 색인을 봐야 하기 때문입니다.

## 명령

운영자 진입점에 운영자의 연결로 묻습니다([운영자 진입점](../guide/operator.md#운영자-진입점-loft-admin)).

```sh
loft search status           # 건강한지 첫 줄에. 유형마다 문서 수와 DB의 행 수, 모양, 큐
loft search reindex          # 지금 다시 만들기: 새 세대를 DB로 다 채운 뒤 한 번에 바꿔 넣음
loft search analyze 웹서버    # 그 글을 어떤 낱말로 나누는지: 색인할 때와 찾을 때
loft search remove --yes     # 이 배포가 만든 인덱스를 모두 지움
```

- `status` 의 첫 줄은 `healthy` 이거나 `not healthy:` 와 그 까닭입니다: 답하는 색인이 없음, 이 빌드와 모양이 다름, 행보다 문서가 많음(지운 것의 문서), 큐에 줄 없이 문서가 모자람(서버를 거치지 않은 쓰기), 실패해서 미룬 줄, 엔진 없는 서버, 옆에 채우다 만 세대, 1분 넘게 밀린 큐. 그다음이 유형마다의 수, 모양, 큐입니다.
- reindex 동안에도 검색은 다 채워진 세대만 답합니다. reindex는 배포의 lease(`payday.search.reindex`)로 한 번에 하나만 돕니다. lease가 `local` 이나 `none` 이면 다른 프로세스와는 갈리지 않으니 먼저 `status` 를 봅니다.
- 엔진이 없는 배포에서는 `search.engine names no engine` 으로 끝납니다.

## 개발용 클러스터

보안 플러그인을 끄고 loopback에만 띄웁니다.

```sh
docker build -t loft-opensearch deploy/opensearch
docker run -d --name loft-os -p 127.0.0.1:9200:9200 -e discovery.type=single-node \
  -e DISABLE_SECURITY_PLUGIN=true -e DISABLE_INSTALL_DEMO_CONFIG=true \
  -e OPENSEARCH_JAVA_OPTS='-Xms512m -Xmx512m' loft-opensearch
export LOFT_SEARCH_ENGINE=opensearch LOFT_SEARCH_OPTIONS='{"addrs": ["http://127.0.0.1:9200"], "index": "loft"}'
go run ./cmd/loft serve   # 서버가 뜨면서 색인을 만듭니다
```

클러스터가 필요한 테스트는 [테스트](testing.md)에 있습니다.
