# 화면

화면은 [Nox](https://github.com/lesomnus/nox)의 컴포넌트로 만듭니다. Nox의 레이아웃 프리미티브(`Stack`, `Grid`, `Box`)가 배치하고, 그 위에 놓이는 것은 모두 Nox의 컴포넌트입니다.

```
ts/src/app/                 테마·언어·알림을 두는 곳(providers), 주소(router), 틀(shell), 화면이 같이 쓰는 훅, 뷰가 받는 타입(view.ts)
ts/src/session.tsx          로그인, 로그아웃, 누구인지. 이것만 서버에 fetch 로 묻고, 화면은 useSession() 과 sessions 를 쓴다
ts/src/pages/<영역>/        그 영역의 모든 것. 다른 영역의 파일은 고치지 않는다
    routes.ts               그 영역의 주소. 라우터가 모아 간다
    x.tsx                   읽고 쓰기. 메시지를 뷰가 받는 값으로 바꾼다
    x.view.tsx              그리기. 받은 값만 안다
    dialogs/, tabs/         다이얼로그와 탭의 뷰
    examples.ts             모든 뷰의 예시 값
ts/src/components/          Nox에 없고 여러 영역이 쓰는 것
```

## 뷰

- `*.view.tsx` 는 뷰 하나를 `default` 로 내보내고 문자열, 숫자, 목록, 함수만 받습니다. RPC, 카탈로그, 라우터를 모릅니다. 그래서 Nox Studio가 서버 없이 예시 값으로도 엽니다.
- 받는 값의 타입은 뷰 파일에 있습니다. 메시지를 그 값으로 바꾸는 일은 옆의 `x.tsx` 가 합니다(`app/view.ts` 의 `loaded`, `mark`).
- 링크는 `href` 만 씁니다. 앱 안의 주소면 틀이 눌린 것을 받아 화면을 다시 불러오지 않고 옮깁니다(`useAppLinks`).
- `Skeleton` 이 여럿인 화면은 `SkeletonGroup` 하나로 감쌉니다. 따로 두면 하나마다 WebGL 컨텍스트를 만들어 화면이 몇 초 늦게 뜹니다.
- 하나를 보는 화면의 경로는 `routes.ts` 에서 `KnownId` 아래에 둡니다. 식별자가 아닌 주소는 거기서 "잘못된 주소입니다"가 되고, 화면은 `idBytes(id)` 를 그대로 씁니다.
- 다이얼로그의 뷰는 폼의 상태를 갖고, 저장은 `onSubmit` 이 합니다. 거절되면 `false` 를 주고, 다이얼로그는 적은 것과 함께 남습니다(`useDialogForm`).
- 전역 CSS는 Nox의 것과 `app/theme.css`(Nox의 토큰)뿐입니다. 앱 컴포넌트는 CSS Module 하나까지 가질 수 있습니다.
- 콘텐츠 보안 정책 때문에 `index.html` 에 `style` 속성을 쓰지 않습니다.
- Nox의 스타일시트는 글꼴이 없는 `styles-core.css` 입니다. 글꼴은 `app/theme.css` 의 목록을 씁니다. Nox의 Geist에는 한글이 없습니다.

## 화면을 더하거나 고칠 때

**파일**

- 고치는 곳은 `src/pages/<영역>/` 과 그 영역의 `e2e/*.spec.ts` 입니다. 라우터, 틀, Studio 설정은 영역의 파일을 모아 가므로 고치지 않습니다.
- 틀 없이 그리는 것은 `routes` 가 아니라 `bare` 로 내보냅니다. 경로는 문자열 그대로 적습니다. Studio가 코드를 읽어 찾습니다.
- 목록과 상세는 파일을 나눕니다(`counts.tsx`, `count.tsx`). 한 파일이면 Studio의 레이어에 둘이 섞입니다.
- 다른 영역이 가져다 쓰는 파일은 이름과 props를 그대로 둡니다: `reservations/entry-dialog.tsx`, `custody/new-custody.tsx`, `work/new-work-order.tsx`, `scan/camera.tsx`, `settings/billing-banner.tsx`.
- **모든 뷰에 예시 값이 있어야 합니다.** 없으면 Studio에서 "reading 'map'" 으로 깨지고, `npm run check` 가 실패합니다. `examples.ts` 에 `'./dialogs/move.view.tsx': example(MoveView, { … })` 로 적습니다. 실제 사람이나 회사의 것은 쓰지 않습니다.

**같이 쓰는 것**

| 필요한 것 | 쓰는 것 |
|---|---|
| 읽은 것을 뷰에 주기 | `loaded`, `mark`, `optionsOf` (`app/view.ts`) |
| 공간·유형·모델·사람 고르기 | `useSpaceOptions`, `useTypeOptions`, `useModelOptions`, `usePartyOptions` (`app/choices.ts`)를 `<select>` 나 `ValueMenu` 에 |
| 자산을 검색해 고르기 | `useAssetSearch` 를 `SearchChoice` 에 |
| 주소에 두는 필터와 쪽 | `useAddress`. 식별자는 `get` 이 아니라 `id` 로 읽습니다. 잘못 적힌 것은 빈 값이 됩니다 |
| 다 받은 목록을 쪽으로 나누기 | `usePages` 와 Nox의 `Pagination`. 쪽은 0부터 세므로 `zeroBased` 를 줍니다 |
| 서버가 다음 쪽만 알려 주는 목록 | `Pagination` 의 `hasNext`. 다음 쪽을 받는 동안은 `disabled` 를 주어 두 번 눌리지 않게 합니다 |
| 폼 다이얼로그 / 보기만 하는 다이얼로그 | `useDialogForm` / `useDialog` (`app/hooks.ts`). 다이얼로그에서 다음 다이얼로그로 갈 때는 `closeTo` 로 앞의 것을 닫고 엽니다 |
| 되돌릴 수 없는 일 묻기 | 설명이 필요하면 `components/confirm.view.tsx`, 버튼의 말로 충분하면 Nox의 `ConfirmButton` |
| 내려받는 이유 묻기 | `components/reason-dialog.view.tsx` |
| 누구인지, 로그아웃 | `useSession` (`session.tsx`) |

**Nox의 무엇으로**

| 필요한 것 | Nox |
|---|---|
| 화면 | 표가 채우는 목록은 `ListPage`, 나머지는 `DetailPage` |
| 제목과 버튼 | `PageHeader`. 주된 일 하나만 `variant="solid"` |
| 묶음 | `Section` + `SectionHeading` |
| 배치 | `Stack`, `Grid`(좁으면 `below`), `Box`. 화면의 배치에만 씁니다 |
| 열이 있는 목록 | `ResourceTable` 하나와 이름 칸의 `ResourceLink plain`. `collapseAt={760}` 을 주면 좁을 때 줄마다 목록처럼 그립니다. 첫 줄에 둘 열은 `narrow: 'primary'`, 다른 화면의 내용과 같이 스크롤하면 `fillHeight={false}`. 순서를 고를 수 있는 열은 `sortable`(날짜는 `sortDescendingFirst` 도)이고, 무엇을 고를 수 있는지는 서버가 정합니다(`purchases.view.tsx`) |
| 숫자 열이 있는 표 | 숫자 열은 `align: 'end'`. 열이 많으면 줄 안에 둘 두셋이 아니면 `narrow` 에 `'details'` 를 주어 좁을 때 펼쳐 보게 합니다 |
| 열이 없는 목록 | `List` + `ListItem` |
| 값의 나열 / 수 하나 / 상태 | `DescriptionList` / `Stat`, 여럿이면 `StatGroup` / `Badge` |
| 탭 / 둘셋 중 하나 | `Tabs` / `SegmentedControl` |
| 필드 | `NumberField`, `DateField`·`DateTimeField`, `FileField`, `CheckboxField`. 나머지는 `FormField` 안의 브라우저 `input`·`select`·`textarea` |
| 거르는 값 | `ValueMenu` (많으면 `searchable`). 셋이 넘으면 `FilterBar label="필터"` 안에 두고, 걸린 수를 `active` 로 줍니다 |
| 기간 | `DatePicker mode="range"`. 누구에게나 같은 글자로 보여야 하는 날짜에 씁니다. `DateField` 는 브라우저의 언어를 따릅니다 |
| 버튼이 둘보다 많을 때 | `Actions`. 자리가 모자라면 뒤의 것부터 저절로 메뉴로 들어가고, `variant: 'solid'` 는 남습니다. 드물게 하는 일은 `menu: true` 로 늘 메뉴에 둡니다 (`asset.view.tsx`) |
| 긴 설명 | 한 줄은 보이게, 나머지는 `Disclosure` 안에 (`report.view.tsx`) |
| 혼자 서 있는 버튼 | `variant="outline"`. `PageHeader`·`EmptyState`·`Alert`·다이얼로그의 버튼은 저절로 테두리가 있습니다. 목록의 줄 안의 버튼은 테두리 없이 둡니다 |
| 비었을 때 / 안 됐을 때 / 기다릴 때 | 목록이면 `List` 나 `ResourceTable` 의 `query`(`Loaded` 를 그대로)와 `empty`. 아니면 `EmptyState` / `Alert tone="danger"` / `Skeleton`, 여럿이면 `SkeletonGroup` 안에. 화면 전체를 기다리면 `Spinner` |
| 안에 든 것 | `Tree items`. 줄마다 `id` 와 `parentId` 를 줍니다 |
| 아이콘 | `Icon` 의 뜻으로 된 이름(`place`, `transfer`) |
| 알림 | `useToast` (`app/toasts.tsx`) |
| 링크 | `ButtonAnchor`(제목 옆의 작은 것은 `size="compact"`), `Breadcrumbs`, `ListItem href`, `Stat href` |

**앱 컴포넌트와 Nox에 없는 것**

- 컴포넌트를 만들지 않습니다. 새 컴포넌트는 사람이 만들어 달라고 했을 때만 만듭니다. 지금 있는 것은 이 앱에만 있는 그림(랙 배치도, 주간 캘린더, 라벨 시트, QR 스캐너)이고, 그 영역의 폴더에 있습니다.
- 여러 화면이 Nox의 컴포넌트를 같은 모양으로 놓은 것은 컴포넌트가 아니라 뷰입니다(`reservations/notes.view.tsx`). 쓰는 영역에 두고, 예시 값을 답니다.
- Nox에 없는 것은 가장 가까운 것을 쓰고 그 자리에 `// NOX-GAP(<이름>)` 을 적습니다. 나중에 찾아 바꾸므로 다듬지 않습니다. Nox의 저장소에 이슈로 알립니다. 이미 있는 이름이면 같은 이름을 씁니다: `grep -rho 'NOX-GAP([^)]*)' src | sort -u`.

**모든 화면에서 같게**

- 화면은 `<Stack gap="md" paddingTop="md">` 안에 `PageHeader`, 필터, 내용, `Pagination` 의 순서입니다. `PageHeader` 는 제목, 무엇을 하는 화면인지 한 문장, 오른쪽에 버튼입니다. 하나를 보는 화면은 위에 목록으로 가는 링크가, 제목 옆에 상태 `Badge` 가 있습니다.
- 다이얼로그의 버튼은 `취소`(보기만 하면 `닫기`), 지우거나 되돌릴 수 없는 것(`danger`), 다른 일, 주된 일(`variant="solid"`)의 순서입니다.
- 목록에는 `query` 와 `empty` 를 주고, 목록이 아닌 것은 비었을 때 `EmptyState size="compact" titleAs="p"` 한 줄, 안 됐을 때 `Alert tone="danger"`, 처음 기다릴 때 `Skeleton variant="rect"` 를 씁니다. 다시 읽을 때는 있던 것을 둡니다.

**좁은 화면**

- 800px보다 좁으면(`useNarrow`) 표는 줄마다 이름과 상태, 그 아래 한 줄에 나머지 값을 그립니다(`collapseAt`). 글자의 크기와 사이의 점은 Nox가 정합니다. 그때는 열 이름이 없으니, 값만으로 무엇인지 모를 열에는 `narrowLabel` 을 줍니다(`반납 기한 1. 5.`). 빈 값과 `-` 는 저절로 빠지고, 말할 것이 없는 다른 값은 `narrowEmpty` 로 뺍니다. 칸 안에서 `useNarrow` 로 글을 바꾸지 않습니다: 표는 창이 아니라 자기 너비로 접힙니다. 이름 아래 둘째 줄은 `ResourceLink` 의 `detail` 입니다. 폼은 한 열입니다.
- 알림은 위에 뜹니다. 엄지로 누르는 것은 아래에 있기 때문입니다. 아래에 늘 있어야 하는 버튼은 `DetailPage` 안에 붙이지 않고 그 아래에 둡니다(`custody.view.tsx`). 안에 두면 스크롤 끝의 흐림에 덮입니다.
- 화면이 가로로 넘치지 않습니다. 넘쳐야 하는 것(캘린더, 배치도)은 제 상자 안에서 스크롤합니다.
- 올려 두어야만 보이는 것을 두지 않습니다. `Tooltip` 은 손가락에는 뜨지 않으니, 누르면 열리는 화면에도 있는 말만 둡니다(`week-calendar.tsx`).

**눌리는 것**

- 읽은 것은 무엇이 눌려 있는 동안 그려지지 않습니다(`app/press.ts`). `useRpc` 와 `useDebounced` 를 쓰면 그대로 됩니다. 타이머나 구독으로 목록을 직접 바꾸면 `whenReleased` 를 거칩니다.
- 다시 읽는 동안 있던 것을 그대로 두고, `aria-busy` 로 알립니다.

**브라우저 테스트**

- 역할과 보이는 이름으로 찾습니다. 화면의 한국어 이름과 제목은 옮기면서 바꾸지 않습니다. 선택자는 바꾸어도 되지만 확인하는 내용을 빼지 않습니다.
- `e2e/loft.ts` 의 것을 씁니다: `card`(제목이 있는 `section`), `field`(이름표로), `choose`(`select`), `pick`(`ValueMenu`), `find`(`SearchChoice` 에서 찾아 고르기), `setting`(설정의 묶음), `said`·`refused`(토스트, `[data-toast]`), `search`(자산 목록을 찾고 다 그려지기를 기다림). 새로 필요한 것은 자기 spec 안에 둡니다.
- 누르기가 안 된 테스트를 기다림으로 덮지 않습니다. 사람에게도 안 눌린 것입니다.

**내 서버와 내 테스트로**

여럿이 같이 일할 때는 `git worktree` 와 포트를 따로 씁니다. 빌드(`ts/dist`)와 `test-results/` 가 체크아웃마다 하나이기 때문입니다. `<포트>` 부터 62개를 씁니다.

```sh
cd ts && npm ci && npm run check && npm run build
E2E_DIR=/tmp/loft-<이름> sh e2e/serve.sh <포트+80>                          # 눈으로 볼 서버. 다시 띄우면 새로 만듭니다
node e2e/shots.mjs http://127.0.0.1:<포트+80> minjun-kim /tmp/shots work=/work  # 세 너비 × 두 테마
E2E_ONLY=app E2E_PORT=<포트> npx playwright test e2e/work.spec.ts            # 내 영역의 것만
```

- 모든 화면을 360, 768, 1280 너비와 밝은·어두운 테마로 찍어 **직접 봅니다.** 빈 목록, 거절, 긴 이름, 열린 다이얼로그도 봅니다. 앞의 명령은 가로로 넘치면 실패하고 콘솔의 오류를 적습니다.
- 전체 테스트는 합친 뒤에 한 번 돌립니다.

## Nox Studio

디자이너는 Nox Studio로 화면을 고칩니다. `npm run studio` 하나로 데모 데이터가 든 화면이 열립니다. 쓰는 법은 [studio.md](studio.md)에 있습니다.

## Nox의 버전

Nox와 Nox Studio는 npm이 아니라 Nox의 GitHub 릴리스에서 받습니다. `ts/package.json` 이 그 파일의 주소를, `ts/package-lock.json` 이 해시를 적습니다. 새 버전은 둘을 같은 릴리스로 함께 올립니다.

```sh
cd ts
U=https://github.com/lesomnus/nox/releases/download/<태그>
npm install $U/nox.tgz && npm install --save-dev $U/nox-studio.tgz
```

Renovate는 이 둘을 올리지 않습니다. 주소에 버전이 없어 건너뜁니다. 릴리스의 파일은 바꿔 올리지 않습니다. 바뀌면 해시가 달라 `npm ci` 가 멈춥니다.
