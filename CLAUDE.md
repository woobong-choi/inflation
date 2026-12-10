# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 현재 상태 (중요)

- 명세 원본은 명세 PDF(프로젝트 루트의 `*.pdf`) (설계 기준 2.1, 45쪽, **로컬 전용 — `.gitignore`로 저장소 제외, 커밋 금지**). PRD.md/SPEC.md는 아직 없다.
- **1단계 완료**: 카탈로그·규칙 엔진(FR-01~35)·AI(FR-36)·테스트. **2단계(화면) 구현·수동 브라우저 확인 완료**: `src/ui/`
  (타이틀·캐릭터 선택·전투·보상·시대 전환·결산·결과·도감·튜토리얼 5개·로컬 2인 교대·합성음), `build.py`.
  E2E(`tests/e2e/test_e2e.py`), FR-42 에셋(`assets/`, 생성기 `tools/gen_assets.py`), 캐릭터 추천 전략(구현자 작성) 있음. 범위와 구현자 판단(해석) 목록은
  `docs/DEV_NOTES.md` — 명세가 모호한 규칙을 고치기 전에 먼저 읽을 것.
- git 사용(2026-12-09 사용자 요청으로 도입, 기본 브랜치 main). 커밋 전 `npm test`·`npm run test:e2e` 통과. 산출물 `dist/`도 커밋한다(정적 호스팅용).
- PDF에서 텍스트를 뽑을 때: `pdftotext -layout -enc UTF-8 <pdf> <out.txt>` (Read 도구는 poppler 부재로 PDF 렌더링 실패).
  PART 3 카드 표는 이름·효과 열이 어긋나 추출되므로 각 절 각주·FR 예시와 대조할 것.

## 프로젝트 개요

INFLATION — 경제사 기반 1:1 전략 오토배틀러 웹 앱 (AI CAMPUS 과제). 플레이어는 4개 경제 시대(ERA I~IV)를 거치며 기업 카드를
인수·배치·합성하고, 공통 경제 국면(긴축/균형/완화)과 인플레이션을 다투며 상대보다 오래 생존한다.

- 모드: 인간 대 AI, 로컬 2인(교대형), 튜토리얼 5개, 경제 도감 68항목.
- 콘텐츠: 기업 24, 주문 16, 영구 강화 16, 경제 주체(캐릭터) 12, 시대 4.
- **비목표(구현 금지)**: 온라인 멀티·매칭, 회원/서버/DB, 실시간 시장 데이터, 실제 투자, 역사 캠페인, 랜덤 금융위기,
  모바일 전용, 추가 카드, 진행 중 경기 저장·복원. 피어 평가 후에도 임의 범위 확장 금지.
- 우선순위: P0(규칙·모드·튜토리얼·도감·빌드·검증) 먼저. P1(고급 아트·연출·오디오)은 필수 조작/정보 전달을 대체할 수 없다.

## 기술 제약

- JavaScript(ES 모듈) + HTML + CSS. **외부 런타임 의존성 금지**(CDN, npm 런타임 패키지, 외부 API, 로그인, API 키 모두 불가).
- 최종 산출물은 네트워크 차단 상태에서도 열리는 단일 `INFLATION.html` + 정적 호스팅 빌드. 대상: 데스크톱 Chrome/Edge, 1280×720 이상.
- 빌드는 Python 3 스크립트로 JS·CSS·에셋을 HTML에 인라인. 테스트는 Node.js 내장 러너 + Playwright(Chromium).
- 규칙 엔진은 Node와 브라우저에서 **동일 코드**로 돌아야 한다 → 엔진에서 DOM/`window`/Node 전용 API 사용 금지.

## 아키텍처

```
content/catalog.json → src/engine (createEngine) → view(플레이어 뷰) → src/ui (Session → 화면) · src/ai/bot.js → 이벤트·기록
```

- `content/catalog.json`이 카드 이름·효과 텍스트·수치(`values`)·조건(`limits`)·이야기의 **단일 원본**. 엔진은 JSON을 import하지
  않고 `createEngine(catalog)`로 받는다(Node: fs, 브라우저: 빌드가 인라인 예정). 카드 수치를 코드에 하드코딩하지 말 것.
- 황금 2배는 `context.js`의 `val()`이 `values`에만 적용하고 `limits`(조건·상한)는 그대로 둔다. 새 효과도 이 구분을 따를 것.
- 상태는 순수 JSON. `engine.apply(state, action)`은 원본에서 `check` 후 `structuredClone`본에서만 `run` → 실패 시 원본 그대로.
  따라서 `run`은 절대 실패하면 안 되고, 검증은 모두 `check`에 둔다. 모든 성공 행동은 `state.actions`에 기록되어 `replay` 가능.
- 행동 정의는 `src/engine/actions.js`의 `ACTIONS[type] = { check, run }`. 비용 함수(`buyCost`·`advanceCost`·`refreshInfo`·
  `riskCost`)는 엔진·뷰·AI가 공유한다. UI도 `engine.legalActions`/`engine.check`의 오류 문구를 그대로 쓸 것(FR-38).
- 결산은 `resolve.js`의 `computeRound`(순수 계산, UI 미리보기 겸용) → `applyResolve`(반영) 두 단계.
- 양측 `endInvest` → 확정 스냅샷 → (미사용 신용평가사가 있으면 `review` 단계) → 결산 → 다음 라운드가 한 번의 apply 안에서 진행된다.
- AI는 `bot.choose(view, legal)`만 받는다. `state`를 AI에 넘기는 코드를 추가하지 말 것(FR-04).
- 라운드 효과(주문·능력의 공통 물가, 브레턴우즈 등)는 공유 상태가 아니라 **행동한 플레이어의 `roundFx`**에 기록하고
  결산(`computeEconomy`)에서 합산한다. 공유 필드에 쓰면 상대 뷰로 새어 나간다(검증에서 실제로 발견된 버그).
- 행동의 인덱스 인자는 `isIdx()`(정수·범위)로 검사할 것. `>= 0 && < len`만 쓰면 0.5 같은 값이 통과해 카드가 사라진다.
- 테스트·튜토리얼용 캐릭터 후보 고정은 `createGame({ candidates })` → `state.setup`에 저장되어 기록 재생에 포함된다.
- 이미지·소리 로딩 실패는 게임 상태에 영향이 없어야 한다. 에셋은 `assets/{characters,companies,rewards,eras,branding,audio}` +
  `assets/manifest.json`(ID → 파일). 그림은 사용자 제공 원화(`image/`, 로컬 원본)를 `python tools/gen_assets.py`가 WebP로
  압축해 만든다(`RASTER` 매핑·`SIZES` 표, Pillow 개발 의존성). 원화가 없으면 기존 WebP 유지, 그것도 없으면 SVG 엠블럼 생성.
  assets 파일은 손으로 고치지 말 것. 카드·ID를 추가하면 `RASTER`에 원화를 연결하거나 SVG 도안을 추가해야 `tests/assets.test.js`가
  통과한다(WebP 1장 120KiB 상한). 카드 그림에 글자 금지(텍스트와 원화 분리) — 로고만 예외이며 같은 제목을 HTML 텍스트로도 둔다.
- 연출(구매·합성·갱신·생존/자금 증감·시대 전환·결산)은 표시 전용 플래그(`app.ui.fresh/freshKind/shopFx`, `app.seenVitals`)로만
  한 번 재생한다. 호버로 요소 위치를 옮기지 말 것(포인터 경계에서 깜빡임 + Playwright "not stable" 실패가 실제로 났다).
  증감 숫자처럼 장식 텍스트는 CSS 의사 요소(`data-delta`)로 그려 `innerText`·화면 낭독에 섞지 않는다.
- UI는 그림을 `catalog.assets`(main.js가 붙이는 **열거 불가** 속성)로 찾는다. 엔진은 이 속성을 쓰지 않으며, 열거 가능하게
  바꾸면 기록·직렬화에 섞일 수 있다. 그림은 `assets.js`의 `art()`로만 만들 것(실패 시 `.art-missing` 대체).
- UI: `session.js`의 `Session`이 엔진·AI·교대(handoff)·연출 큐를 묶는다. 화면은 `session.view()`(플레이어 뷰)만 읽고,
  행동은 `app.act()` → `session.act()` → `engine.apply` 한 경로뿐. 화면 코드에서 `state`를 직접 읽어 표시하지 말 것(FR-04).
- `build.py`는 `src/ui/main.js`에서 닿는 ES 모듈을 IIFE로 묶는 자체 번들러: **named import/export만 지원**(default export,
  동적 import, `import * as` 금지). CSS·카탈로그 JSON을 인라인하고 `</script`를 이스케이프한다.
- `dom.js`의 `h()`는 `on*` 속성을 리스너로, `style` 객체의 `--변수`는 `setProperty`로 넣는다(`Object.assign`은 CSS 변수를 무시).
- 튜토리얼 시나리오는 `tutorial.js`의 `assign()`으로 재고에서 카드를 꺼내 배치(재고 보존 유지). 필드 5칸·예비 3칸 배열 길이를
  줄이면 구매 배치가 틀어진다.

## 깨기 쉬운 불변식 (테스트로 반드시 보호)

**결정론 / 상태**
- RNG: 시드 해시 기반 xorshift32. macro 스트림과 양측 shop/reward/effect/character 스트림이 **독립**. 스트림을 섞거나
  `Math.random()`을 쓰면 재현성이 깨진다.
- 실패한 행동은 자금·재고·RNG·카운터를 **전혀** 바꾸지 않는다(검증 후 변이 순서 준수; 중간에 RNG를 소비하면 안 됨).
- 경기 인스턴스 간 상태 공유 금지(모듈 전역 가변 상태 금지).

**정보 공개 (FR-04)**
- 투자 중 플레이어 뷰/AI 입력에는 자기 상태, 상대 캐릭터, 상대의 **직전 결산** 생존·시대·필드, 기본 압력 현재/다음 값만.
- 상대 현재 자금·필드·주문·강화, 공유 재고 내부, RNG, **시드(AI 입력)** 노출 금지. 로컬 2인 교대 시 이전 화면 제거.

**재고 보존 (FR-08)**
- 시대별 6종 × 복제 10/8/6/5 = 총 174장. 재고 + 양측 상점 예약 + 양측 소유(일반 1, 황금 3) = 174, 기업별 수량도 보존.
  구매·판매·동결·갱신·합성·발전 모든 경로에서 확인.

**규칙에서 흔한 오해**
- 라운드 자금 `min(10, 4+r)`은 지급액만 제한하며 **잔액은 10G 상한 없음**. 이월은 최대 3G. 시대 발전 시 재지급 없음.
- 첫 구매 자동 보충은 구매·갱신으로 집계하지 않고, 실패한 구매는 기회를 소비하지 않음. 발전 무료 갱신은 일반 무료권을 소비하지 않음.
- 예비(bench) 기업은 지속·전투·결산 효과가 발동하지 않음. 인접은 좌우 바로 옆만, 끝-끝 연결 없음, 빈칸은 인접 단절.
- 황금은 기본 경쟁력·명시 수치만 2배. 조건·시스템 상한·발동 횟수는 배가하지 않음. 황금 재료로 합성 불가.
- 지속 압력 E는 **플레이어별로 -3~3 clip 후** 합산, 전체 P는 -6~6 clip. 최종 국면을 다음 라운드 압력에 재입력하지 않음.
- 물가 피해는 최소 1, 전투 피해는 방어 후 최소 0. 두 피해는 **동시** 적용.
- 양측 동시 파산 시 0으로 보정하기 **전** 생존값 비교, 같으면 무승부. 40R 안전 한도. 회복 상한 75.
- 지원 효과로 생긴 임시 경쟁력은 영구 성장으로 전환하지 않음. 강화 교체 시 과거 지급분 회수 없음.
- 경쟁력 산출 순서(FR-29)는 고정: 기본+영구 → 국면 → 지원·자체(공통 스냅샷) → 맞은편 헤지펀드 교란 → 최강 교란 → 최소 0.

## 수치·규칙 변경 정책

- PRD의 모든 카드 수치·비용은 첫 구현의 **확정 기준값**이다. "열린 질문"(라운드 수, 4시대 도달 시점, 합성 빈도 등)은
  실험으로 검증할 가설이지 구현 중 바꿔도 되는 항목이 아니다. 밸런스가 이상해 보여도 임의 수정 금지 → 사용자에게 보고.
- PRD/SPEC 변경은 승인 후 반영. 명세와 충돌하거나 모호하면 추측 구현하지 말고 FR 번호와 함께 질문.
- 게임 효과와 실제 경제 설명을 분리. 역사·경제 서술은 PRD 30절 출처로 검토하며, 확인되지 않은 사실을 카드/도감에 추가하지 말 것.

## 명령어

```bash
npm test                                         # = node --test "tests/*.test.js" (Unit/Integration 전체)
node --test tests/shop.test.js                   # 단일 파일
node --test --test-name-pattern="FR-15" "tests/*.test.js"   # 단일 FR (테스트 이름에 FR 번호 포함)
node --check src/engine/index.js                 # 문법 검사
node tools/sim.js 50 [시드접두사]                 # AI 대 AI 헤드리스 통계 (밸런스 참고치, 검증 결과 아님)
```

- Node 24에서 `node --test tests/`(디렉터리)는 실패한다 → 반드시 glob을 따옴표로 감쌀 것.
- 환경: Node 24, Python 3.11(`python`). Playwright(Python)는 미설치 — E2E 단계에서 개발 의존성으로만 설치.
- `python build.py` → `dist/INFLATION.html`(단일 파일, file:// 오프라인 실행 확인). 개발용 `index.html`은 ES 모듈이라
  정적 서버 필요: `python -m http.server 8765 --bind 127.0.0.1` → http://127.0.0.1:8765/index.html.
- 브라우저 확인(Playwright MCP): file:// 차단됨 → 위 서버로 연다. 스크린샷은 프로젝트 폴더 또는 `.playwright-mcp/`에만 저장 가능.
  브라우저가 모듈·카탈로그를 캐시하므로 수정 후엔 빌드본을 `?v=N` 쿼리로 다시 열 것. 디버그 훅: `window.__inflation.app`.
- 에셋 변경 후: `python tools/gen_assets.py && npm test && python build.py`. 빌드본은 그림을 data URI로 인라인한다(약 2.3 MiB).
- `npm run test:e2e` = 빌드 + `python -m unittest discover -s tests/e2e -v` (Python Playwright 개발 의존성,
  `pip install playwright && python -m playwright install chromium`). 빌드본을 file:// + 오프라인 컨텍스트로 열고 클릭으로 조작.
  Windows 콘솔에서 한글이 깨지면 `PYTHONIOENCODING=utf-8`. 시드 고정: URL `?seed=값`(E2E 기본 `e2e-1`, `E2E_SEED`로 변경).
- E2E 작성 시: 같은 시드라도 후보 첫 캐릭터가 신용평가사면 투자 종료 뒤 결산 대신 검토 단계가 끼므로 `pick_character()`로 피할 것.
  상단 "타이틀로"는 `confirm()` 창을 띄운다(Playwright는 기본 거절 → `page.once('dialog', accept)`).
- 입력창이 있는 화면에서 입력마다 `app.render()`로 전체를 다시 그리지 말 것: 한글 IME 조합이 끊긴다(도감 검색에서 실제 발생).
  결과 영역만 제자리 교체하고, 회귀 테스트는 CDP `Input.imeSetComposition`으로 조합을 재현한다.
- 린터/포매터 미정 [확인 필요].
- 테스트 헬퍼(`tests/helpers.js`): `startGame([캐릭터,캐릭터])`, `place()`로 기업 직접 배치(재고 보존 무시 — 재고 테스트에는
  쓰지 말 것), `reject()`는 거부 + 상태 불변을 함께 검사. 재고를 비우는 테스트는 상점 예약분도 같이 비울 것(갱신 시 재고로 반환됨).

## 검증·완료 기준

- 테스트 계층: Unit(규칙·카드 발동) / Integration(상점·단계 전이·AI 정보 제한·기록 일치) / E2E(타이틀→결과→재시작,
  로컬 2인, 튜토리얼 5개, 도감, 음소거, 실패 대체) / 배포(오프라인 실행).
- 테스트 이름·파일에 FR 번호(FR-01~FR-45)를 붙여 추적성 유지. 카드 효과는 일반/황금/시대별 변형마다 긍정·부정·경계 조건 검사.
- 연출 재생/건너뛰기 결과는 동일해야 하며 결과를 중복 적용하지 않음(FR-33, FR-41).
- 전체 테스트 + 빌드가 하나라도 실패하면 "완료"라고 보고하지 말 것. 실행 명령·시드·실패·미검증 항목을 `evidence/`에 기록.
- 자기 검증만으로 승인 불가: 구현 → 테스트 → 별도 에이전트(명세 대조) 검증 → 인간 승인. 검증 후 코드가 바뀌면 재검증.

## 예정 문서

`docs/`의 PRD.md·SPEC.md·DESIGN.md, `AGENTS.md`(작업 계약), `README.md`(실행·빌드), 작업 원장(ID·FR·상태·증거).
생성되면 이 문서의 해당 부분을 링크로 대체하고 중복 서술을 제거할 것.
