# 에셋 권리·출처 (FR-45)

| 폴더 | 내용 | 출처 | 권리 |
|---|---|---|---|
| `characters/` 12 | 경제 주체 초상 일러스트 (WebP) | 사용자(프로젝트 작성자)가 제공한 원화 `image/characters_hd/` | 프로젝트 작성자 제공 |
| `companies/` 24 | 기업 일러스트 (WebP) | 사용자 제공 원화 `image/era1_art/`, `image/companies/` | 프로젝트 작성자 제공 |
| `rewards/` 32 | 주문·영구 강화 일러스트 (WebP) | 사용자 제공 원화 `image/era1_art/`, `image/orders/`, `image/perks/` | 프로젝트 작성자 제공 |
| `eras/` 4 | 시대 배경 (WebP) | 사용자 제공 원화 `image/backgrounds_hd/` | 프로젝트 작성자 제공 |
| `branding/logo.webp` | 타이틀 로고 (배경 투명 처리) | 사용자 제공 원화 `image/branding/logo.png` | 프로젝트 작성자 제공 |
| `audio/cues.json` | 효과음 합성 파라미터 (Web Audio 발진기) | 직접 작성 | 이 프로젝트 원본 |

- 원화 → 콘텐츠 ID 매핑과 압축 크기는 `tools/gen_assets.py`의 `RASTER`·`SIZES` 표에 있다. 다시 만들기: `python tools/gen_assets.py`
  (Pillow 필요, 개발 의존성). 원화 폴더 `image/`가 없으면 이미 만든 WebP를 그대로 두고, WebP도 없으면 기본 도형 SVG 엠블럼을 만든다.
- 외부 폰트·음원·라이브러리는 쓰지 않는다. 빌드본은 그림을 data URI로 인라인해 네트워크 없이 열린다.
- 카드 그림에는 글자를 넣지 않는다(원화를 눈으로 확인). 로고만 게임 제목 글자를 담으며, 같은 제목을 HTML 텍스트로도 둔다.
  카드 이름·계열·설명은 모두 텍스트로 따로 표시한다.
