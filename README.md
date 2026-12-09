# INFLATION — The Evolution of Capital

경제사 기반 1:1 전략 오토배틀러 웹 앱 (AI CAMPUS 과제). 네 경제 시대(ERA I~IV)를 거치며 기업 카드를 인수·배치·합성하고,
공통 경제 국면과 인플레이션 속에서 상대보다 오래 살아남는다. 명세 원본 PDF는 저장소에 포함하지 않는다(로컬 보관).

- 모드: AI 대결, 한 화면 2인(교대), 튜토리얼 5개, 경제 도감 68항목
- 외부 의존성 없음: 서버·계정·API·CDN 없이 단일 HTML 파일로 오프라인 실행
- 대상: 데스크톱 Chrome/Edge, 1280×720 이상

## 바로 실행

`dist/INFLATION.html`을 더블클릭한다. 정적 호스팅에 그대로 올려도 된다.

## 빌드·개발

```bash
python build.py                                   # → dist/INFLATION.html (JS·CSS·카탈로그·그림 인라인)
python -m http.server 8765 --bind 127.0.0.1       # 개발 원본(index.html, ES 모듈)은 정적 서버로 연다
python tools/gen_assets.py                        # assets/ 의 SVG·manifest 다시 생성 (결정적)
```

URL에 `?seed=값`을 붙이면 같은 경기를 재현한다.

## 테스트

```bash
npm test              # 규칙 엔진·AI·에셋 단위/통합 테스트 (Node 내장 러너)
npm run test:e2e      # 빌드 + 브라우저 E2E (Python Playwright)
```

E2E 준비(개발 의존성, 게임 실행에는 불필요): `pip install playwright && python -m playwright install chromium`.
Windows 콘솔에서 한글이 깨지면 `PYTHONIOENCODING=utf-8`. 다른 시드: `E2E_SEED=값`.

## 구조

```
content/catalog.json   카드·캐릭터·시대의 이름·효과·수치·이야기 (단일 원본)
src/engine/            결정적 규칙 엔진 (Node·브라우저 공용, DOM 없음)
src/ai/bot.js          AI (플레이어 뷰와 합법 행동만 입력)
src/ui/                화면 (session.js가 엔진·AI·교대·연출 대기열을 묶음)
assets/                그림(SVG)·효과음 정의, manifest.json(콘텐츠 ID → 파일), CREDITS.md(권리·출처)
tests/                 *.test.js (Node), e2e/test_e2e.py (Playwright)
tools/                 sim.js(AI 대전 통계), gen_assets.py(에셋 생성)
docs/DEV_NOTES.md      명세 해석·구현자 판단 기록
evidence/              테스트·검증 기록, 스크린샷
```

개발 규칙과 깨지기 쉬운 불변식은 `CLAUDE.md`를 본다.

게임 속 효과는 경제사를 단순화한 것이며 투자 조언이 아니다.
