# 필요한 그림 목록 (2026-12-10 기준)

> **상태: 완료.** 아래 2절의 58장을 사용자가 `image/`에 모두 넣었고 `tools/gen_assets.py`가 게임에 연결했다(같은 날).
> 이 문서는 어떤 원화가 어디에 쓰이는지에 대한 기록으로 남긴다.

`image/`(사용자 제공 컨셉 시트 크롭)와 게임 콘텐츠(`content/catalog.json`)를 대조한 결과.
모든 그림 공통 조건: **그림 안에 글자·숫자·이름표 없음**(이름·수치는 게임이 텍스트로 표시), 단독 이미지(옆 그림이 잘려 들어오지 않게),
ERA I 일러스트(`image/era1_art/`)와 같은 화풍. 파일 이름은 괄호 안 ID로 저장하면 바로 연결된다.

## 1. 그대로 쓸 수 있는 것

| 게임 항목 | 사용할 파일 |
|---|---|
| 기업 ERA I 6종: 제철소(steel)·철도회사(rail)·상업은행(bank)·증권거래소(exchange)·금광(gold)·탄광(coal) | `era1_art/` steelworks·railroad·bank·stock_exchange·gold_mine·coal_mine |
| 주문 ERA I 4종: 철도 건설 붐(rail_boom)·금 태환(convert)·긴급 대출(loan)·기업 인수(acquire) | railway_construction·economic_balance·loan·business_agreement |
| 강화 ERA I 4종: 규모의 경제(scale)·금본위제(gold_standard)·복리의 힘(compound)·자본 재투자(reinvest) | factory_production·gold_standard·capital_growth·industrial_reinvestment |
| 타이틀 로고 | `branding/logo.png` (해상도 낮음: 382×180, 가능하면 2배 이상 권장) |
| 시대 배경 4장 | `backgrounds/era_1~4.png` — **약 230×154로 작아서** 흐리게 깐 분위기 배경으로만 사용 가능 |

## 2. 없는 그림 (새로 필요)

권장 크기: 카드 일러스트 **4:3, 최소 512×384** (ERA I과 같은 비율) / 캐릭터 **정사각 256×256 이상** / 배경 **1920×1080**.

### 기업 카드 일러스트 18장
- ERA II: 자동차 기업(auto), 종합 제조업(manufacture), 보험사(insurance), 개발금융기관(development), 유전(oil), 곡물 비축소(grain)
- ERA III: 산업 지주회사(holding), 글로벌 물류기업(logistics), 투자은행(investment), 헤지펀드(hedge), 원자재 거래회사(commodity), 전략 비축기지(reserve)
- ERA IV: 반도체 기업(chip), AI 기업(ai), 가상자산 거래소(crypto), 스테이블코인 발행사(stable), 비트코인 채굴기업(mining), 에너지 그리드(grid)

### 주문 카드 일러스트 12장
- ERA II: 뉴딜 정책(newdeal), 브레턴우즈 협정(bretton), 산업 보조금(subsidy), 전략 비축물 방출(release)
- ERA III: 오일 쇼크(shock), 금리 인상(hike), 적대적 인수합병(hostile), 공매도 공격(short)
- ERA IV: 양적완화(qe), 긴급 구제금융(bailout), 실물자산 토큰화(tokenize), 기술 혁신(innovation)

### 영구 강화 카드 일러스트 12장
- ERA II: 대량생산 체제(mass), 확장적 통화정책(expansion), 사회적 안전망(safety), 전략적 비축(stockpile)
- ERA III: 물가안정목표제(target), 금융 자유화(liberal), 수직계열화(vertical), 위험자본(riskcapital)
- ERA IV: 네트워크 효과(network), 디지털 희소자산(scarcity), 자동화 경제(automation), 글로벌 자본 네트워크(globalnet)

### 캐릭터(경제 주체) 초상 12장
제공된 `character_concepts/`는 가계·기업가·정부 등 **게임과 다른 인물**이고 이름표가 그림에 박혀 있으며 84×88로 작아 사용 불가.
- 중앙은행(central_bank), 조폐국(mint), 신용평가사(credit_rater), 상업은행(commercial_bank), 마켓메이커(market_maker), 벤처캐피털(venture),
  사모펀드(private_equity), 독점 자본가(monopolist), 헤지펀드(hedge_fund), 공매도 펀드(short_fund), 보험사(insurer), 원자재 상사(commodity_trader)
- (선택) 시대별 변형: 게임은 캐릭터 능력이 ERA마다 진화하므로, 원하면 캐릭터당 4장(ERA I~IV 복장)

### 시대 배경 4장 (고해상도)
- ERA I 산업 자본 / ERA II 국가와 대량생산 / ERA III 글로벌 금융 / ERA IV 디지털 자본 — 1920×1080, 글자 없음

## 3. 쓰지 않는 것 (이유)

| 파일 | 이유 → 대체 |
|---|---|
| `buttons/` 4장 | 버튼 글자가 그림에 박혀 있음 → CSS로 같은 모양(금색 테두리 버튼)을 만들어 실제 텍스트 사용 |
| `era_banners/` 4장 | "ERA I 증기와 철강" 글자 박힘, 옆 배너가 잘려 들어옴 → 배경 그림 + HTML 텍스트로 재현 |
| `resource_icons/`, `effects/` | 이름표 글자 포함·잘림 → CSS/SVG 아이콘·연출로 재현 |
| `synergy_icons/`, `tokens/` | 배경이 투명하지 않고 58~72px로 작음 → 필요하면 투명 PNG 128px로 새로 받기 (선택) |
| `ui_examples/` | 공격력·체력 등 게임 규칙에 없는 수치 → 레이아웃 참고용으로만 사용 |
