# E2E 및 독립 검증 기록 (2026-12-09)

## 환경
- Windows 11, Node 24.22.0, Python 3.11.9, Playwright(Python) 1.65.3 + Chromium (개발 의존성, `pip install --user playwright`)
- 대상: `python build.py` → `dist/INFLATION.html` (178 KiB), file:// + 오프라인 브라우저 컨텍스트, 외부 요청 수집

## 실행 명령과 결과
- `npm test` → 79/79 통과
- `npm run test:e2e` (시드 `e2e-1`) → 16/16 통과, 약 28초 (e2e-2·e2e-3: 15 통과·1 건너뜀)

| 테스트 | FR | 내용 |
|---|---|---|
| test_fr45_offline_ai_game_title_to_result_and_restart | FR-45 | 오프라인 file:// 에서 AI 경기 클릭 완주 → 결과 → 다시 시작 → 타이틀, 외부 요청 0 |
| test_fr38_mouse_actions_reflect_state | FR-38 | 구매·필드↔예비 이동·판매·동결·갱신·투자 종료, 자금/필드/상점 즉시 반영 |
| test_fr38_credit_rater_review_by_mouse | FR-38/04 | 신용평가사 시장 선택 → 확인 → 검토 완료 → 결산 |
| test_fr33_resolve_skip_does_not_change_state | FR-33 | 연출 건너뛰기·다음 라운드 반복 클릭 시 상태 불변 |
| test_fr41_era_overlay_matches_unlocked_state | FR-41 | 전환 화면의 기업 6종·보상·칸 수 = 실제 상태, 보장 칸 강조, 계속 후 상태 불변 |
| test_fr37_local_two_player_handoff_hides_previous_screen | FR-37 | 교대 화면에 이전 정보 없음, 상대 이번 라운드 비공개, 양측이 자기 결산을 봄, 종료까지 |
| test_fr39_five_tutorials_completed_in_order_by_clicks | FR-39 | 5개 시나리오를 클릭으로 순서대로 완료 (4번은 결산 확인까지) |
| test_fr39_each_tutorial_can_be_skipped_and_exited | FR-39 | 건너뛰기·타이틀 복귀 |
| test_fr40_codex_68_entries_search_filters_detail | FR-40 | 68항목, 유형별 24/12/16/16, ERA IV 기업 6, 한글 IME 검색, 상세·안내문 |
| test_fr43_sound_after_input_mute_persists_reduce_motion | FR-43 | 입력 전 오디오 생성 0, 구매음, 음소거·연출 줄이기 새로고침 후 유지, 음소거 시 발진기 0 |
| test_fr44_audio_failure_still_playable | FR-44 | AudioContext 생성 실패에서도 경기 완주 |
| test_fr44_invalid_action_shows_error_and_keeps_state | FR-44 | 자금 부족 구매 → 오류 문구, 상태 불변 |
| test_fr44_1280x720_controls_reachable | FR-44 | 1280×720 가로 넘침 없음, 필수 조작 접근 |
| test_fr17_advance_button_states | FR-17 | 자금 부족 비활성+사유, R2 약한 발광, R3 강한 발광, 발전 후 중복 불가 |
| test_fr39_tutorial4_requires_risk_investment | FR-39 | 위험 투자 없이 4번 완료 불가 |
| StaticHosting.test_fr45_static_build_and_dev_source_same_rules | FR-45 | http 정적 서버에서 빌드본·개발 원본 3라운드 결산 기록 동일 |

추가 보강: FR-45 테스트에 경기 기록 저장(JSON 키 확인) → 엔진 replay 결과·기록 일치, FR-43에 라운드마다 결산음(사람 선행·AI 선행),
FR-44 오류 문구는 `.status.error` + 엔진 문구 일치, FR-37은 화면 텍스트(상대 행·상단 자금)로 비노출 확인, FR-38에 등장 연출 1회.

IME 회귀 테스트는 수정 전 동작(입력마다 전체 다시 그리기)으로 되돌려 실행 시 `'ㅈ제제ㅊ처철철' != '제철'`로 실패함을 확인.

## 독립 에이전트 검증 (1차) 결과와 조치
| 등급 | 발견 | 조치 |
|---|---|---|
| 중요 | FR-40 한글 검색 불가 (IME 조합 끊김) | 결과 영역만 제자리 갱신, E2E 회귀 테스트 |
| 중요 | FR-33/37 로컬 2인에서 결산을 마지막 행동자만 봄 | 플레이어별 결산 대기열, E2E 검사 |
| 중요 | FR-41 해금 보상 미표시, 보장 칸 강조 없음 | 주문·강화 목록 추가, 첫 칸 강조 |
| 중요 | FR-42 assets 폴더·ID 매핑 없음 | **사용자 결정 대기** |
| 중요 | FR-43 AI 모드 결산음 격라운드 | 연출을 꺼낼 때 소리, 승패음 추가 |
| 경미 | 교대 시 검토 선택 잔존 | 교대 확인 시 화면 상태 초기화 |
| 경미 | 튜토리얼 2·4 완료 조건 약함 | 보상 선택 필수, 4번은 결산 확인 필수 |
| 경미 | 상점·상대 카드 확대 불가 | 상점 '자세히' 버튼, 상대 카드 클릭 확대 |
| 경미 | 1280×720에서 오류 문구 화면 밖 | 상태 줄 하단 고정 |
| 경미 | 구매·합성 화면 연출 없음 | 새 카드 등장 애니메이션 (연출 줄이기 시 끔) |
| 경미 | 캐릭터 추천 전략 없음 | **PRD에 원문 없음 → 사용자 결정 대기** |

스크린샷: `evidence/screens/battle-1280.png`, `evidence/screens/era-overlay-1280.png`

## 독립 에이전트 재검증 (2차) 결과와 조치
원 지적 중 7건 해결 확인, FR-41·튜토리얼은 부분. 새 결함 3건(경미)과 E2E 공백을 받아 조치:
| 발견 | 조치 |
|---|---|
| A. 보장 칸 강조가 구매·갱신 뒤에도 남음 | UI가 발전 시점 첫 칸 카드를 기억, 갱신·해당 카드 구매·라운드 변경 시 해제 + E2E |
| B. 등장 연출이 다시 그리기마다 반복 | 한 번 그린 뒤 `fresh` 비움 + E2E |
| C. 튜토리얼 4를 위험 투자 없이 완료 가능 | 튜토리얼 진행 기록 `risked` 필수 + E2E. 2번 보상 포기 시 안내 문구 추가 |
| E2E 공백 1·2·4·5·6·7·9 | 위 표의 테스트로 보강 |
| E2E 공백 3 (대상 지정 주문·보상 교체·중앙은행·능력 등 마우스 경로), 8 (ERA IV 1280×720) | 미보강 |
| 결산 표에 기업 이름 없음 (보강 중 발견) | 시장 칸에 기업 이름 표시 |

2차 조치 이후 변경은 회귀 테스트로 확인.

## FR-42 에셋·추천 전략 추가 (사용자 위임 결정)
- `python tools/gen_assets.py` → 72개 SVG + manifest, `tests/assets.test.js` 5건 (ID 누락·중복·폴더 밖 파일·최소 수량·외부 참조/글자 금지·효과음·추천 전략)
- `npm test` 84/84, `npm run test:e2e` 18/18 (e2e-2·e2e-3: 17 통과·1 건너뜀)
- E2E 추가: 빌드본 그림 로딩·텍스트 분리(FR-42), 개발 원본에서 SVG·효과음 로딩 실패 시 대체 표시로 진행(FR-44)
- 스크린샷: `evidence/screens/{asset-sheet,select-1280,battle-1280,reward-1280,codex-1280}.png`
- 독립 에이전트 3차 검증: 아래 결과 참조

## 미검증
- 실제 스피커 출력(발진기 생성 수로 대체 확인), 저장한 경기 기록 파일의 브라우저 재생 일치(엔진 replay 단위 테스트는 있음)
- 시드 e2e-2, e2e-3 추가 실행: 각 12 통과·1 건너뜀(후보에 신용평가사 없음 → 검토 테스트 skip). 그 외 시드는 미실행

## 독립 에이전트 3차 검증 결과와 조치
2차 새 결함 A·B·C 해결 확인. `catalog.assets`가 엔진·기록·재생에 영향 없음 확인. 새 발견과 조치:
| 등급 | 발견 | 조치 |
|---|---|---|
| 중요 | 전투 화면 시대 배경 미표시 (`style` 키 중복으로 덮어씀) | 하나의 style로 합침 + E2E가 계산된 배경에 `url(` 확인 |
| 경미 | 1280×720 첫 화면에서 투자 종료 버튼이 하단 상태 줄에 가림 (신용평가사) | 오른쪽 패널을 화면 높이 안에서 스크롤, 투자 종료 버튼 패널 하단 고정 + E2E가 후보 3명 모두 `elementFromPoint`로 확인 |
| 경미 | 개발 모드에서 실패한 그림을 다시 그릴 때마다 재요청 | 실패한 주소를 에셋 묶음의 `failed` 집합에 기억 |
| 경미 | 추천 전략: 벤처캐피털 문구가 규칙과 다름, 헤지펀드·보험사 과장 | 세 문구를 실제 효과대로 수정 |
| E2E | FR-17 R2 약한 발광 검사가 조건부, `__main__` 위치 | 무조건 검사, 파일 끝으로 이동 |

강화한 E2E가 추가로 잡은 결함: 개발 원본에서 `--era-art`의 상대 `url()`이 스타일시트 기준으로 풀려 404 → 매니페스트 경로를 절대 주소로 변환.

최종: `npm test` 84/84, `npm run test:e2e` 18/18 (e2e-2·e2e-3: 17 통과·1 건너뜀). 3차 조치 이후 변경은 회귀 테스트로 확인했고 4차 독립 검증은 하지 않음.

## 인간 승인
- 2026-12-09: 사용자가 빌드본(dist/INFLATION.html)을 직접 열어 확인 후 승인 ("좋습니다").

## 추가 E2E (승인 후 "계속해주세요")
- 대상 지정 주문(기업 인수 → 대상 카드), 필드 칸 교환, 보상 포기, 보관함 가득 찼을 때 교체(준비만 디버그 훅), 중앙은행 방향,
  조폐국·공매도 펀드 능력과 불가 사유 툴팁, ERA IV(상점 6칸) 1280×720 배치
- 발견·수정: ERA IV에서 상점 카드 높이가 달라 "자세히" 버튼이 카드 밖으로 떨어짐 → 같은 줄 카드 높이 통일
- 최종: `npm test` 84/84, `npm run test:e2e` 24/24 (e2e-2·e2e-3: 23 통과·1 건너뜀)
