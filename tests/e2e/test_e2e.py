"""E2E (FR-37~45, FR-33): 빌드된 dist/INFLATION.html을 file://로, 네트워크 차단 상태에서 실제 마우스 클릭으로 검사한다.

실행: npm run test:e2e   (= python build.py && python -m unittest discover -s tests/e2e -v)
필요: pip install playwright && python -m playwright install chromium (개발 의존성, 게임 런타임에는 불필요)

상태 조회에는 디버그 훅 window.__inflation(읽기 전용 사용)을 쓰고, 조작은 모두 화면 클릭으로 한다.
"""

import json
import os
import pathlib
import subprocess
import sys
import unittest

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]
DIST = ROOT / 'dist' / 'INFLATION.html'
SEED = os.environ.get('E2E_SEED', 'e2e-1')
URL = DIST.as_uri() + f'?seed={SEED}'

# 화면 상태 요약 (조회 전용)
PROBE = """() => {
  const main = document.querySelector('#app > main, #app > .stack > main');
  const modal = document.querySelector('.modal-backdrop');
  let modalKind = null;
  if (modal) modalKind = modal.querySelector('.reward-row') ? 'reward' : modal.classList.contains('era-overlay') ? 'era'
    : modal.querySelector('.markets') ? 'resolve' : 'other';
  const app = window.__inflation?.app;
  const s = app?.session;
  return {
    screen: main ? main.className : document.querySelector('#app')?.className,
    modal: modalKind,
    review: !!document.querySelector('.side.review'),
    round: s ? s.state.round : null,
    phase: s ? s.state.phase : null,
    endEnabled: !!document.querySelector('.end-invest:not([disabled])'),
  };
}"""

STATE = "() => JSON.stringify(window.__inflation.app.session.state)"
VIEW = "() => window.__inflation.app.session.view()"

AUDIO_SPY = """
window.__audioLog = { ctx: 0, osc: 0 };
(() => {
  const Orig = window.AudioContext;
  if (!Orig) return;
  window.AudioContext = class extends Orig {
    constructor(...a) { super(...a); window.__audioLog.ctx++; }
    createOscillator() { window.__audioLog.osc++; return super.createOscillator(); }
  };
})();
"""

AUDIO_BROKEN = """
window.AudioContext = function () { throw new Error('audio unavailable (test)'); };
window.webkitAudioContext = undefined;
"""


def setUpModule():
    subprocess.run([sys.executable, str(ROOT / 'build.py')], check=True, cwd=ROOT, capture_output=True)


class E2E(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch()

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()

    def open(self, init_script=None, viewport=(1366, 768), context=None):
        """네트워크 차단 컨텍스트에서 빌드본을 연다. 콘솔 오류·페이지 오류·외부 요청을 수집한다."""
        ctx = context or self.browser.new_context(offline=True, viewport={'width': viewport[0], 'height': viewport[1]})
        if context is None:
            self.addCleanup(ctx.close)
        if init_script:
            ctx.add_init_script(init_script)
        page = ctx.new_page()
        self.errors, self.requests = [], []
        page.on('pageerror', lambda e: self.errors.append(f'pageerror: {e}'))
        page.on('console', lambda m: m.type == 'error' and self.errors.append(f'console: {m.text}'))
        page.on('request', lambda r: self.requests.append(r.url))
        page.goto(URL)
        page.wait_for_selector('.title-screen')
        return page

    def probe(self, page):
        return page.evaluate(PROBE)

    def assert_clean(self):
        self.assertEqual(self.errors, [], '콘솔/페이지 오류')
        external = [u for u in self.requests if not (u.startswith('file:') or u.startswith('data:'))]
        self.assertEqual(external, [], '외부 네트워크 요청')

    def pick_character(self, page, avoid='신용평가사'):
        """캐릭터 선택. 기본은 신용평가사를 피한다(검토 단계가 끼면 결산 직행 검사가 달라짐)."""
        cards = page.locator('.character-card')
        for i in range(cards.count()):
            if avoid not in cards.nth(i).locator('h3, h2').first.inner_text():
                cards.nth(i).locator('.btn.primary').click()
                return
        cards.first.locator('.btn.primary').click()

    def click(self, page, selector, text=None):
        loc = page.locator(selector)
        if text is not None:
            loc = loc.filter(has_text=text)
        loc.first.click()

    def play_to_end(self, page, buy=True, max_steps=1500):
        """화면 클릭만으로 경기 종료까지 진행. 사람 자리는 라운드마다 살 수 있는 첫 카드를 사고 투자 종료."""
        bought_round = None
        for _ in range(max_steps):
            p = self.probe(page)
            screen = p['screen'] or ''
            if 'result-screen' in screen:
                return p
            if 'handoff-screen' in screen:
                self.click(page, '.handoff-screen .btn.primary')
            elif 'select-screen' in screen:
                self.pick_character(page)
            elif p['modal'] == 'reward':
                self.click(page, '.reward-row button.card')
            elif p['modal'] in ('era', 'resolve'):
                self.click(page, '.modal-backdrop .btn.primary')
            elif p['modal'] == 'other':
                self.click(page, '.modal-backdrop .btn', '닫기')
            elif p['review']:
                self.click(page, '.side.review .btn.big')
            elif 'battle-screen' in screen:
                key = (p['round'], page.evaluate('() => window.__inflation.app.session.viewer'))
                if buy and bought_round != key:
                    bought_round = key
                    cards = page.locator('.shop button.card:not(.unaffordable):not([disabled])')
                    if cards.count():
                        cards.first.click()
                        continue
                if p['endEnabled']:
                    self.click(page, '.end-invest')
                else:
                    self.fail(f'진행 불가 상태: {p}')
            else:
                self.fail(f'알 수 없는 화면: {p}')
        self.fail('경기가 끝나지 않음 (단계 한도)')

    # ---------------------------------------------------------------- FR-45 / FR-38

    def test_fr45_offline_ai_game_title_to_result_and_restart(self):
        """FR-45: 네트워크 차단 + file:// 에서 AI 경기 완주, 결과 → 다시 시작, 타이틀 복귀."""
        page = self.open()
        self.click(page, '.title-menu .btn', 'AI와 대결하기')
        end = self.play_to_end(page)
        self.assertIn('result-screen', end['screen'])
        result = page.evaluate('() => window.__inflation.app.session.state.result')
        self.assertIn(result['reason'], ('bankrupt', 'double_bankrupt', 'double_bankrupt_draw', 'round_limit', 'round_limit_draw'), result)
        self.assertTrue(page.locator('.result-table').is_visible())
        # FR-33: 경기 기록 저장 → 같은 엔진으로 재생하면 같은 결과
        with page.expect_download() as dl:
            self.click(page, '.result-screen .btn', '경기 기록 저장')
        record = json.loads(pathlib.Path(dl.value.path()).read_text(encoding='utf-8'))
        for key in ('ruleset', 'seed', 'mode', 'setup', 'characters', 'actions', 'history', 'winner'):
            self.assertIn(key, record)
        self.assertEqual(record['seed'], f'ai-{SEED}')
        replayed = page.evaluate('(r) => { const s = window.__inflation.app.engine.replay(r); return { result: s.result, history: s.history }; }', record)
        self.assertEqual(replayed['result'], result)
        self.assertEqual(replayed['history'], record['history'])
        # 다시 시작 → 새 경기의 캐릭터 선택
        self.click(page, '.result-screen .btn', '다시 시작')
        self.assertIn('select-screen', self.probe(page)['screen'])
        self.click(page, '.select-screen .btn', '타이틀로')
        self.assertIn('title-screen', self.probe(page)['screen'])
        self.assert_clean()

    def test_fr38_mouse_actions_reflect_state(self):
        """FR-38: 구매·이동·판매·갱신·동결·투자 종료를 마우스로, 자금·필드·상점이 즉시 반영."""
        page = self.open()
        self.click(page, '.title-menu .btn', 'AI와 대결하기')
        self.pick_character(page)
        v0 = page.evaluate(VIEW)
        gold_text = lambda: page.locator('.topbar .gold').inner_text()
        self.assertIn(f"{v0['me']['gold']}G", gold_text())

        # 구매 → 필드 첫 칸 + 자금 차감이 화면에 표시
        cost = v0['costs']['buy'][0]
        self.click(page, '.shop button.card')
        v1 = page.evaluate(VIEW)
        self.assertEqual(v1['me']['gold'], v0['me']['gold'] - cost)
        self.assertEqual(v1['me']['field'][0]['cid'], v0['me']['shop'][0])
        self.assertIn(f"{v1['me']['gold']}G", gold_text())
        self.assertEqual(page.locator('.field-row button.card').count(), 1)
        self.assertEqual(page.locator('.field-row .card.fresh').count(), 1, '구매 직후 등장 연출')

        # 필드 → 예비 이동 (카드 선택 후 빈 예비 칸 클릭)
        self.click(page, '.field-row button.card')
        self.assertEqual(page.locator('.card.fresh').count(), 0, '다시 그리기에서 등장 연출 반복 없음')
        self.click(page, '.bench-row .slots > *')
        v2 = page.evaluate(VIEW)
        self.assertIsNone(v2['me']['field'][0])
        self.assertEqual(v2['me']['bench'][0]['cid'], v1['me']['field'][0]['cid'])

        # 예비 → 필드 III 이동
        self.click(page, '.bench-row button.card')
        page.locator('.field-row .market').nth(2).locator('> *').first.click()
        v3 = page.evaluate(VIEW)
        self.assertEqual(v3['me']['field'][2]['cid'], v1['me']['field'][0]['cid'])

        # 판매 → +1G, 필드 비움
        self.click(page, '.field-row button.card')
        self.click(page, '.selection-bar .btn', '판매')
        v4 = page.evaluate(VIEW)
        self.assertEqual(v4['me']['gold'], v3['me']['gold'] + 1)
        self.assertTrue(all(u is None for u in v4['me']['field']))

        # 동결 토글
        self.click(page, '.shop-actions .btn', '동결')
        self.assertTrue(page.evaluate(VIEW)['me']['frozen'])
        self.click(page, '.shop-actions .btn', '동결 해제')
        self.assertFalse(page.evaluate(VIEW)['me']['frozen'])

        # 갱신 → 자금 차감 (비용은 엔진 비용 함수 값)
        v5 = page.evaluate(VIEW)
        refresh_btn = page.locator('.shop-actions .btn').first
        if refresh_btn.is_enabled():
            refresh_btn.click()
            v6 = page.evaluate(VIEW)
            self.assertEqual(v6['me']['gold'], v5['me']['gold'] - v5['costs']['refresh'])

        # 투자 종료 → 결산 화면
        self.click(page, '.end-invest')
        self.assertEqual(self.probe(page)['modal'], 'resolve')
        self.assert_clean()

    # ---------------------------------------------------------------- FR-33 / FR-41

    def test_fr33_resolve_skip_does_not_change_state(self):
        """FR-33: 결산 연출 건너뛰기·반복 클릭이 상태를 바꾸지 않고 결과를 중복 적용하지 않음."""
        page = self.open()
        self.click(page, '.title-menu .btn', 'AI와 대결하기')
        self.pick_character(page)
        self.click(page, '.end-invest')
        self.assertEqual(self.probe(page)['modal'], 'resolve')
        before = page.evaluate(STATE)
        skip = page.locator('.modal-backdrop .btn', has_text='연출 건너뛰기')
        skip.click()
        self.assertEqual(page.evaluate(STATE), before)
        self.assertEqual(skip.count(), 0, '건너뛴 뒤 버튼이 사라져야 함')
        page.locator('.modal-backdrop .btn.primary').dblclick()  # 반복 클릭
        self.assertEqual(page.evaluate(STATE), before)
        p = self.probe(page)
        self.assertIsNone(p['modal'])
        self.assertEqual(p['round'], 2)
        self.assert_clean()

    def test_fr41_era_overlay_matches_unlocked_state(self):
        """FR-41: 시대 전환 화면 정보 = 실제 해금 상태, 계속(건너뛰기) 후 상태 동일하고 투자 가능."""
        page = self.open()
        self.click(page, '.title-menu .btn', 'AI와 대결하기')
        self.pick_character(page)
        self.click(page, 'button.advance')
        p = self.probe(page)
        self.assertEqual(p['modal'], 'era')
        v = page.evaluate(VIEW)
        self.assertEqual(v['me']['era'], 2)
        overlay_text = page.locator('.era-overlay').inner_text()
        self.assertIn('ERA II', overlay_text)
        self.assertIn('1929', overlay_text)
        names = page.locator('.era-overlay .mini-cards .card-name').all_inner_texts()
        catalog = page.evaluate('() => window.__inflation.app.catalog')
        era2 = sorted(c['name'] for c in catalog['companies'] if c['era'] == 2)
        self.assertEqual(sorted(names), era2)
        self.assertIn('4칸', overlay_text)
        for kind in ('orders', 'perks'):  # 해금 보상
            for r in (x for x in catalog[kind] if x['era'] == 2):
                self.assertIn(r['name'], overlay_text)
        self.assertEqual(len(v['me']['shop']), 4)
        shop_eras = [next(c['era'] for c in catalog['companies'] if c['id'] == cid) for cid in v['me']['shop'] if cid]
        self.assertEqual(shop_eras[0], 2, '첫 칸은 새 시대 기업 보장')
        self.assertIn('guaranteed', page.locator('.shop button.card').first.get_attribute('class'), '보장 칸 강조')
        before = page.evaluate(STATE)
        self.click(page, '.era-overlay .btn.primary')
        self.assertEqual(page.evaluate(STATE), before)
        self.assertIn('guaranteed', page.locator('.shop button.card').first.get_attribute('class'))
        refresh = page.locator('.shop-actions .btn').first
        if refresh.is_enabled():  # 갱신하면 보장 칸이 사라지므로 강조도 사라져야 함
            refresh.click()
            self.assertNotIn('guaranteed', page.locator('.shop button.card').first.get_attribute('class') or '')
            before = page.evaluate(STATE)
        self.assertIsNone(self.probe(page)['modal'])
        self.assertEqual(page.evaluate(STATE), before)
        self.click(page, '.end-invest')  # 이후 정상 투자 진행
        self.assertEqual(self.probe(page)['modal'], 'resolve')
        self.assert_clean()

    def test_fr38_credit_rater_review_by_mouse(self):
        """FR-38/FR-04: 신용평가사 검토 단계 — 시장 선택·열람·완료를 마우스로, 열람 후 결산."""
        page = self.open()
        self.click(page, '.title-menu .btn', 'AI와 대결하기')
        card = page.locator('.character-card').filter(has=page.locator('h3', has_text='신용평가사'))
        if not card.count():
            self.skipTest(f'시드 {SEED}의 후보에 신용평가사 없음')
        card.locator('.btn.primary').click()
        self.click(page, '.shop button.card')
        self.click(page, '.end-invest')
        self.assertTrue(self.probe(page)['review'])
        picks = page.locator('.side.review .row .btn')
        for i in range(picks.count()):
            if page.locator('.side.review .btn.primary', has_text='확인하기').is_enabled():
                break
            picks.nth(i).click()
        self.click(page, '.side.review .btn', '확인하기')
        peeked = page.evaluate(VIEW)['review']['peeked']
        self.assertTrue(peeked and peeked['field'])
        self.assertEqual(page.locator('.side.review .items li').count(), len(peeked['field']))
        self.click(page, '.side.review .btn', '검토 완료')
        self.assertEqual(self.probe(page)['modal'], 'resolve')
        self.assert_clean()

    def test_fr17_advance_button_states(self):
        """FR-17: 자금 부족 비활성+사유, 안내 라운드 약한 발광, 권장 라운드 강한 발광, 발전 후 중복 발전 불가."""
        page = self.open()
        self.click(page, '.title-menu .btn', 'AI와 대결하기')
        self.pick_character(page)
        rules = page.evaluate('() => window.__inflation.app.catalog.rules')
        adv = page.locator('button.advance')
        cls = lambda: adv.get_attribute('class')
        # R1: 살 수 있는 만큼 사서 발전 비용 미만으로 → 비활성, 사유 툴팁, 발광 없음
        while page.evaluate(VIEW)['costs']['advance'] <= page.evaluate(VIEW)['me']['gold']:
            self.click(page, '.shop button.card:not(.unaffordable)')
        self.assertTrue(adv.is_disabled())
        self.assertEqual(adv.get_attribute('title'), '자금이 부족합니다')
        self.assertNotIn('glow', cls())
        self.click(page, '.end-invest')
        self.click(page, '.modal-backdrop .btn.primary')
        # R2(안내 라운드): 약한 발광 / R3(권장 라운드): 강한 발광
        self.assertEqual(rules['advanceHintRound'][0], 2)
        self.assertEqual(rules['advanceRecommendRound'][0], 3)
        v = page.evaluate(VIEW)
        self.assertEqual(v['round'], 2)
        self.assertLessEqual(v['costs']['advance'], v['me']['gold'], 'R2에는 이월+지급으로 발전 가능')
        self.assertIn('glow-weak', cls())
        self.click(page, '.end-invest')
        self.click(page, '.modal-backdrop .btn.primary')
        v = page.evaluate(VIEW)
        self.assertEqual(v['round'], 3)
        self.assertLessEqual(v['costs']['advance'], v['me']['gold'], '이 시나리오에서는 R3에 발전 가능해야 함')
        self.assertIn('glow-strong', cls())
        adv.click()
        self.click(page, '.era-overlay .btn.primary')
        self.assertTrue(adv.is_disabled())
        self.assertEqual(adv.get_attribute('title'), '이번 라운드에 이미 발전했습니다')
        self.assertNotIn('glow', cls())
        self.assert_clean()

    # ---------------------------------------------------------------- FR-38 (나머지 마우스 경로)

    def _tutorial2_merge(self, page):
        """튜토리얼 2(고정 시나리오)에서 제철소 3장 합성까지 클릭으로 진행 → 보상 창."""
        self.click(page, '.title-menu .btn', '튜토리얼')
        self.click(page, '.tutorial-banner .btn', '건너뛰기')
        self._buy(page, '제철소')
        self.click(page, '.field-row button.card')
        self.click(page, '.selection-bar .btn', '같은 기업 3장 합성')
        self.assertEqual(self.probe(page)['modal'], 'reward')

    def test_fr38_targeted_order_and_field_swap(self):
        """FR-38: 대상 지정 주문(기업 인수: 지정 기업 영구 +3, 대상이 황금이어도 +3), 필드 칸끼리 교환."""
        page = self.open()
        self._tutorial2_merge(page)
        page.locator('.reward-row button.card', has_text='기업 인수').click()
        v0 = page.evaluate(VIEW)
        self.assertEqual(v0['me']['orders'], ['acquire'])
        # 필드 교환: 황금 제철소(시장 I)와 다른 카드를 맞바꾼다
        self._buy(page, '탄광') if page.locator('.shop button.card:not(.unaffordable)', has_text='탄광').count() else None
        field = [u and u['cid'] for u in page.evaluate(VIEW)['me']['field']]
        if sum(1 for x in field if x) >= 2:
            a, b = [i for i, x in enumerate(field) if x][:2]
            page.locator('.field-row .market').nth(a).locator('button.card').click()
            page.locator('.field-row .market').nth(b).locator('button.card').click()
            swapped = [u and u['cid'] for u in page.evaluate(VIEW)['me']['field']]
            self.assertEqual((swapped[a], swapped[b]), (field[b], field[a]), '필드 교환')
        # 대상 지정 주문: "대상 고르기" → 필드 카드 클릭
        target_idx = next(i for i, u in enumerate(page.evaluate(VIEW)['me']['field']) if u and u['golden'])
        growth0 = page.evaluate(VIEW)['me']['field'][target_idx]['growth']
        page.locator('.side li', has_text='기업 인수').locator('.btn').click()
        self.assertGreater(page.locator('.field-row .card.targetable').count(), 0, '대상 표시')
        page.locator('.field-row .market').nth(target_idx).locator('button.card').click()
        v1 = page.evaluate(VIEW)
        self.assertEqual(v1['me']['orders'], [])
        self.assertEqual(v1['me']['field'][target_idx]['growth'], growth0 + 3, '주문 수치는 대상이 황금이어도 그대로 (황금 2배는 기업 자신의 수치만)')
        self.assertEqual(page.locator('.field-row .card.targetable').count(), 0)
        self.assert_clean()

    def test_fr38_reward_forfeit(self):
        """FR-38: 보상 받지 않기 → 보상 없음, 투자 재개."""
        page = self.open()
        self._tutorial2_merge(page)
        self.click(page, '.reward-modal .btn', '보상 받지 않기')
        v = page.evaluate(VIEW)
        self.assertIsNone(v['me']['pendingReward'])
        self.assertEqual(v['me']['orders'] + v['me']['perks'], [])
        self.assertIsNone(self.probe(page)['modal'])
        self.assertIn('보상을 포기했습니다', self._tutorial_banner(page))
        self.assert_clean()

    def test_fr38_reward_replace_when_full(self):
        """FR-38: 주문 보관함이 가득 찼을 때 버릴 주문을 골라 교체.
        준비(보관함 3장)만 디버그 훅으로 넣고, 이후 조작은 모두 클릭."""
        page = self.open()
        self.click(page, '.title-menu .btn', '튜토리얼')
        self.click(page, '.tutorial-banner .btn', '건너뛰기')
        page.evaluate("""() => { const { app } = window.__inflation; const st = structuredClone(app.session.state);
          st.players[0].orders = ['convert', 'loan', 'rail_boom']; app.session.state = st; app.render(); }""")
        self._buy(page, '제철소')
        self.click(page, '.field-row button.card')
        self.click(page, '.selection-bar .btn', '같은 기업 3장 합성')
        page.locator('.reward-row button.card', has_text='기업 인수').click()
        self.assertTrue(page.locator('.replace-box').is_visible())
        self.assertIsNotNone(page.evaluate(VIEW)['me']['pendingReward'], '교체 대상 고르기 전에는 미확정')
        page.locator('.replace-box .btn', has_text='긴급 대출 버리기').click()
        v = page.evaluate(VIEW)
        self.assertEqual(sorted(v['me']['orders']), sorted(['convert', 'acquire', 'rail_boom']))
        self.assertIsNone(v['me']['pendingReward'])
        self.assert_clean()

    def _start_with(self, character, seed):
        ctx = self.browser.new_context(offline=True, viewport={'width': 1366, 'height': 768})
        self.addCleanup(ctx.close)
        page = ctx.new_page()
        self.errors, self.requests = [], []
        page.on('pageerror', lambda e: self.errors.append(str(e)))
        page.on('console', lambda m: m.type == 'error' and self.errors.append(m.text))
        page.goto(DIST.as_uri() + f'?seed={seed}')
        page.wait_for_selector('.title-screen')
        self.click(page, '.title-menu .btn', 'AI와 대결하기')
        card = page.locator('.character-card').filter(has=page.locator('h3', has_text=character))
        self.assertEqual(card.count(), 1, f'시드 {seed}의 후보에 {character}')
        card.locator('.btn.primary').click()
        return page

    def test_fr38_central_bank_direction(self):
        """FR-38: 중앙은행 압력 방향 선택이 상태·게이지에 즉시 반영, 라운드 중 재변경 불가 시 사유 표시."""
        page = self._start_with('중앙은행', 'e2e-central_bank-3')
        group = page.locator('[aria-label="압력 방향"]')
        marker0 = page.locator('.gauge .marker').get_attribute('style')
        group.locator('.btn', has_text='완화').click()
        v = page.evaluate(VIEW)
        self.assertEqual(v['me']['cbDirection'], 1)
        self.assertEqual(group.locator('.btn', has_text='완화').get_attribute('aria-pressed'), 'true')
        self.assertNotEqual(page.locator('.gauge .marker').get_attribute('style'), marker0, '게이지 반영')
        for label in ('긴축', '중립'):
            btn = group.locator('.btn', has_text=label)
            if btn.is_disabled():
                continue
            btn.click()
            self.assertEqual(page.evaluate(VIEW)['me']['cbDirection'], {'긴축': -1, '중립': 0}[label])
            break
        self.assert_clean()

    def test_fr38_mint_and_short_fund_ability(self):
        """FR-38: 조폐국(+2G·물가) / 공매도 펀드(상대 최강 -3) 능력 버튼, 시대당 1회 후 비활성."""
        page = self._start_with('조폐국', 'e2e-mint-4')
        gold0 = page.evaluate(VIEW)['me']['gold']
        btn = page.locator('.character-panel .btn')
        btn.click()
        v = page.evaluate(VIEW)
        self.assertEqual(v['me']['gold'], gold0 + 2)
        self.assertEqual(v['me']['roundFx']['commonPrice'], 1)
        self.assertTrue(btn.is_disabled())
        self.assertIn('이번 시대에 사용함', btn.inner_text())
        self.assert_clean()

        page = self._start_with('공매도 펀드', 'e2e-short_fund-4')
        btn = page.locator('.character-panel .btn')
        btn.click()
        self.assertEqual(page.evaluate(VIEW)['me']['roundFx']['strongestHits'], [3])
        self.assertTrue(btn.is_disabled())
        self.assertEqual(btn.get_attribute('title'), '이번 시대에 이미 사용했습니다', '불가 사유 툴팁')
        self.assert_clean()

    def test_fr44_era4_layout_1280x720(self):
        """FR-44: ERA IV(상점 6칸)까지 클릭으로 발전한 뒤 1280×720에서 가로 넘침 없음, 투자 종료 가림 없음."""
        page = self.open(viewport=(1280, 720))
        self.click(page, '.title-menu .btn', 'AI와 대결하기')
        self.pick_character(page)
        for _ in range(12):
            v = page.evaluate(VIEW)
            if v['me']['era'] == 4:
                break
            if page.locator('button.advance:not([disabled])').count():
                self.click(page, 'button.advance')
                self.click(page, '.era-overlay .btn.primary')
                continue
            self.click(page, '.end-invest')
            if page.locator('.side.review').count():
                self.click(page, '.side.review .btn.big')
            self.click(page, '.modal-backdrop .btn.primary')
        v = page.evaluate(VIEW)
        self.assertEqual(v['me']['era'], 4)
        self.assertEqual(len(v['me']['shop']), 6)
        self.assertLessEqual(page.evaluate('() => document.documentElement.scrollWidth - window.innerWidth'), 0)
        page.evaluate('() => window.scrollTo(0, 0)')
        hit = page.evaluate("""() => { const el = document.querySelector('.end-invest'); const r = el.getBoundingClientRect();
          return r.bottom <= innerHeight && el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }""")
        self.assertTrue(hit, 'ERA IV에서도 투자 종료가 첫 화면에 보임')
        page.locator('.shop button.card').nth(5).scroll_into_view_if_needed()
        self.assertTrue(page.locator('.shop button.card').nth(5).is_visible())
        page.screenshot(path=str(ROOT / 'evidence' / 'screens' / 'battle-era4-1280.png'))
        self.assert_clean()

    # ---------------------------------------------------------------- FR-37

    def test_fr37_local_two_player_handoff_hides_previous_screen(self):
        """FR-37: 교대 시 이전 화면 제거, 첫 플레이어의 이번 라운드 행동이 다음 화면에 노출되지 않음, 최종 종료."""
        page = self.open()
        self.click(page, '.title-menu .btn', '한 화면에서 둘이')
        # 선택 단계: 플레이어 1 → 교대 → 플레이어 2
        if 'handoff-screen' in self.probe(page)['screen']:
            self.click(page, '.handoff-screen .btn.primary')
        self.assertIn('플레이어 1', page.locator('.select-screen h2').inner_text())
        self.pick_character(page)
        self.assertIn('handoff-screen', self.probe(page)['screen'])
        self.assertEqual(page.locator('.character-card, .card').count(), 0, '교대 화면에 이전 플레이어 정보 없음')
        self.click(page, '.handoff-screen .btn.primary')
        self.assertIn('플레이어 2', page.locator('.select-screen h2').inner_text())
        self.pick_character(page)
        if 'handoff-screen' in self.probe(page)['screen']:
            self.click(page, '.handoff-screen .btn.primary')

        # 1라운드 첫 행동자: 카드 구매 후 투자 종료
        first = page.evaluate('() => window.__inflation.app.session.viewer')
        self.click(page, '.shop button.card')
        bought = page.evaluate(VIEW)['me']['field'][0]['cid']
        gold_after = page.evaluate(VIEW)['me']['gold']
        self.click(page, '.end-invest')
        self.assertIn('handoff-screen', self.probe(page)['screen'])
        self.assertEqual(page.locator('.card, .battle-screen').count(), 0, '교대 화면에서 이전 전장 제거')
        self.click(page, '.handoff-screen .btn.primary')
        second = page.evaluate('() => window.__inflation.app.session.viewer')
        self.assertNotEqual(first, second)
        # 두 번째 플레이어 화면: 상대의 이번 라운드 필드·자금이 화면에 보이지 않아야 함
        catalog = page.evaluate('() => window.__inflation.app.catalog')
        bought_name = next(c['name'] for c in catalog['companies'] if c['id'] == bought)
        self.assertEqual(page.locator('.opp-row .card').count(), 0)
        self.assertNotIn(bought_name, page.locator('.opp-row').inner_text())
        my_gold = page.evaluate(VIEW)['me']['gold']
        self.assertEqual(page.locator('.topbar .gold').inner_text().strip(), f'자금 {my_gold}G', '상단 자금은 현재 플레이어 것')
        opp_text = page.locator('.topbar .opp-summary').inner_text()
        self.assertNotIn('자금', opp_text)
        self.assertNotIn(f'{gold_after}G', opp_text)
        view = page.evaluate(VIEW)
        self.assertNotIn('gold', view['opponent'])
        self.assertNotIn('field', view['opponent'])
        self.assertIsNone(view['opponent']['lastResolved'])
        self.assertEqual((first, second), (0, 1), '로컬 2인 투자 순서는 플레이어 1 → 2')
        # 두 번째 플레이어 투자 종료 → 결산 (두 번째 플레이어 시점)
        self.click(page, '.end-invest')
        self.assertEqual(self.probe(page)['modal'], 'resolve')
        self.click(page, '.modal-backdrop .btn.primary')
        # 2라운드: 선행 교대 라운드여도 플레이어 1부터 — 교대 직후 플레이어 1은 자기 시점의 1라운드 결산을 본다
        self.assertIn('handoff-screen', self.probe(page)['screen'])
        self.click(page, '.handoff-screen .btn.primary')
        self.assertEqual(page.evaluate('() => window.__inflation.app.session.viewer'), first)
        self.assertEqual(self.probe(page)['modal'], 'resolve')
        self.assertEqual(page.evaluate('() => window.__inflation.app.ui.overlay.round'), 1)
        self.assertIn(bought_name, page.locator('.modal-backdrop').inner_text())
        self.click(page, '.modal-backdrop .btn.primary')
        self.assertEqual(page.evaluate('() => window.__inflation.app.session.state.round'), 2)
        # 플레이어 1 투자 종료 → 결산이 아니라 플레이어 2 교대 (2·3라운드 모두)
        for rnd in (2, 3):
            self.assertEqual(page.evaluate('() => window.__inflation.app.session.viewer'), 0, f'R{rnd} 첫 행동자는 플레이어 1')
            self.click(page, '.end-invest')
            self.assertIn('handoff-screen', self.probe(page)['screen'], f'R{rnd}: 플레이어 1 종료 후 결산 대신 교대')
            self.assertEqual(page.evaluate('() => window.__inflation.app.session.state.round'), rnd, '아직 결산 전')
            self.click(page, '.handoff-screen .btn.primary')
            self.assertEqual(page.evaluate('() => window.__inflation.app.session.viewer'), 1)
            self.assertNotEqual(self.probe(page)['modal'], 'resolve', '플레이어 2는 직전 결산을 이미 봤음')
            self.click(page, '.end-invest')
            self.assertEqual(self.probe(page)['modal'], 'resolve', f'R{rnd}: 플레이어 2 종료 후 결산')
            self.assertEqual(page.evaluate('() => window.__inflation.app.ui.overlay.round'), rnd)
            self.click(page, '.modal-backdrop .btn.primary')
            self.assertIn('handoff-screen', self.probe(page)['screen'])
            self.click(page, '.handoff-screen .btn.primary')
            self.assertEqual(self.probe(page)['modal'], 'resolve', '플레이어 1도 자기 시점 결산을 봄')
            self.click(page, '.modal-backdrop .btn.primary')
        end = self.play_to_end(page, buy=False)
        self.assertIn('result-screen', end['screen'])
        self.assert_clean()

    # ---------------------------------------------------------------- FR-39

    def _tutorial_banner(self, page):
        return page.locator('.tutorial-banner').inner_text()

    def _buy(self, page, name):
        page.locator('.shop button.card').filter(has=page.locator('.card-name', has_text=name)).first.click()

    def test_fr39_five_tutorials_completed_in_order_by_clicks(self):
        """FR-39: 5개 시나리오를 순서대로 실제 조작으로 완료."""
        page = self.open()
        self.click(page, '.title-menu .btn', '튜토리얼')

        # 1. 첫 인수: 제철소 + 철도회사
        self.assertIn('1/5', self._tutorial_banner(page))
        self._buy(page, '제철소')
        self._buy(page, '철도회사')
        self.assertIn('완료했습니다', self._tutorial_banner(page))
        self.click(page, '.tutorial-banner .btn', '다음 시나리오')

        # 2. 산업혁명: 합성 + 보상 1개
        self.assertIn('2/5', self._tutorial_banner(page))
        self._buy(page, '제철소')
        self.click(page, '.field-row button.card')
        self.click(page, '.selection-bar .btn', '같은 기업 3장 합성')
        self.assertEqual(self.probe(page)['modal'], 'reward')
        self.click(page, '.reward-row button.card')
        v = page.evaluate(VIEW)
        self.assertTrue(any(u and u['golden'] for u in v['me']['field'] + v['me']['bench']))
        self.assertIn('완료했습니다', self._tutorial_banner(page))
        self.click(page, '.tutorial-banner .btn', '다음 시나리오')

        # 3. 통화정책: 개발금융기관 인수 + 금 태환 사용
        self.assertIn('3/5', self._tutorial_banner(page))
        self._buy(page, '개발금융기관')
        page.locator('.side li', has_text='금 태환').locator('.btn').click()
        self.assertIn('완료했습니다', self._tutorial_banner(page))
        self.click(page, '.tutorial-banner .btn', '다음 시나리오')

        # 4. 경제 위기: 위험 투자 + 곡물 비축소
        self.assertIn('4/5', self._tutorial_banner(page))
        life0 = page.evaluate(VIEW)['me']['life']
        page.locator('.risk .btn', has_text='+3G').click()
        v = page.evaluate(VIEW)
        self.assertLess(v['me']['life'], life0)
        self._buy(page, '곡물 비축소')
        self.assertNotIn('완료했습니다', self._tutorial_banner(page), '결산 확인 전에는 미완료')
        self.click(page, '.end-invest')
        self.assertEqual(self.probe(page)['modal'], 'resolve')
        self.assertIn('곡물 비축소', page.locator('.modal-backdrop').inner_text(), '물가 방어 출처 표시')
        self.click(page, '.modal-backdrop .btn.primary')
        self.assertIn('완료했습니다', self._tutorial_banner(page))
        self.click(page, '.tutorial-banner .btn', '다음 시나리오')

        # 5. 디지털 혁명: 세 기업 배치 + 결산
        self.assertIn('5/5', self._tutorial_banner(page))
        for name in ('반도체 기업', 'AI 기업', '에너지 그리드'):
            self._buy(page, name)
        self.click(page, '.end-invest')
        self.assertEqual(self.probe(page)['modal'], 'resolve')
        self.click(page, '.modal-backdrop .btn.primary')
        self.assertIn('완료했습니다', self._tutorial_banner(page))
        self.click(page, '.tutorial-banner .btn', '튜토리얼 마치기')
        self.assertIn('title-screen', self.probe(page)['screen'])
        self.assert_clean()

    def test_fr39_each_tutorial_can_be_skipped_and_exited(self):
        """FR-39: 각 시나리오 건너뛰기, 타이틀 복귀."""
        page = self.open()
        self.click(page, '.title-menu .btn', '튜토리얼')
        for i in range(1, 6):
            self.assertIn(f'{i}/5', self._tutorial_banner(page))
            self.click(page, '.tutorial-banner .btn', '건너뛰기')
        self.assertIn('title-screen', self.probe(page)['screen'])
        self.click(page, '.title-menu .btn', '튜토리얼')
        self.click(page, '.tutorial-banner .btn', '타이틀로')
        self.assertIn('title-screen', self.probe(page)['screen'])
        self.assert_clean()

    def test_fr39_tutorial4_requires_risk_investment(self):
        """FR-39: 4번 '위험 투자 비용 확인'을 건너뛰고(판매로 자금 마련) 완료할 수 없다."""
        page = self.open()
        self.click(page, '.title-menu .btn', '튜토리얼')
        for _ in range(3):
            self.click(page, '.tutorial-banner .btn', '건너뛰기')
        self.assertIn('4/5', self._tutorial_banner(page))
        for _ in range(2):  # 제철소·철도회사 판매로 3G 마련
            self.click(page, '.field-row button.card')
            self.click(page, '.selection-bar .btn', '판매')
        self._buy(page, '곡물 비축소')
        self.assertEqual(page.evaluate(VIEW)['me']['field'].count(None), 4)
        self.click(page, '.end-invest')
        self.click(page, '.modal-backdrop .btn.primary')
        self.assertNotIn('완료했습니다', self._tutorial_banner(page))
        self.assert_clean()

    # ---------------------------------------------------------------- FR-40

    def test_fr40_codex_68_entries_search_filters_detail(self):
        """FR-40: 도감 68항목, 검색·유형·시대 필터, 상세(황금 효과·경제 이야기), 불확실성 안내."""
        page = self.open()
        self.click(page, '.title-menu .btn', '경제 도감')
        items = page.locator('.codex-list .codex-item')
        self.assertEqual(items.count(), 68)
        for kind, n in (('기업', 24), ('경제 주체', 12), ('주문', 16), ('영구 강화', 16)):
            self.click(page, '.codex-filters .btn', kind)
            self.assertEqual(items.count(), n, kind)
        self.click(page, '.codex-filters .btn', '기업')
        page.locator('.codex-filters [aria-label="시대"] .btn', has_text='ERA IV').click()
        self.assertEqual(items.count(), 6)
        page.locator('.codex-filters .btn', has_text='전체').first.click()
        page.locator('.codex-filters [aria-label="시대"] .btn', has_text='모든 시대').click()
        page.fill('input[type=search]', '반도체')
        self.assertGreaterEqual(items.count(), 1)
        self.assertLess(items.count(), 68)
        items.filter(has_text='반도체 기업').first.click()
        detail = page.locator('.codex-detail').inner_text()
        self.assertIn('황금', detail)
        self.assertIn('경제 이야기', detail)
        self.assertIn('투자 판단', detail)
        # 한글 입력기 조합(IME): 입력 중 화면을 다시 그려 조합이 끊기면 안 된다
        page.fill('input[type=search]', '')
        page.click('input[type=search]')
        cdp = page.context.new_cdp_session(page)
        for syllable, steps in (('제', ('ㅈ', '제')), ('철', ('ㅊ', '처', '철'))):
            for comp in steps:
                cdp.send('Input.imeSetComposition', {'text': comp, 'selectionStart': len(comp), 'selectionEnd': len(comp)})
            cdp.send('Input.insertText', {'text': syllable})
        self.assertEqual(page.input_value('input[type=search]'), '제철')
        self.assertIn('제철소', items.all_inner_texts()[0])
        page.fill('input[type=search]', '존재하지않는항목')
        self.assertEqual(items.count(), 0)
        self.assertIn('조건에 맞는 항목이 없습니다', page.locator('.codex-screen').inner_text())
        self.assert_clean()

    # ---------------------------------------------------------------- FR-43

    def test_fr43_sound_after_input_mute_persists_reduce_motion(self):
        """FR-43: 첫 소리는 사용자 입력 이후, 음소거·연출 줄이기는 재시작(새로고침) 후에도 유지."""
        ctx = self.browser.new_context(offline=True, viewport={'width': 1366, 'height': 768})
        self.addCleanup(ctx.close)
        page = self.open(init_script=AUDIO_SPY, context=ctx)
        self.assertEqual(page.evaluate('() => window.__audioLog.ctx'), 0, '입력 전 오디오 생성 금지')
        self.click(page, '.title-menu .btn', 'AI와 대결하기')
        self.pick_character(page)
        self.click(page, '.shop button.card')
        self.assertGreater(page.evaluate('() => window.__audioLog.osc'), 0, '구매 효과음')
        # 결산음: 사람이 먼저 끝내는 라운드와 AI가 먼저 끝내는 라운드 모두
        for _ in range(2):
            n0 = page.evaluate('() => window.__audioLog.osc')
            self.click(page, '.end-invest')
            self.assertEqual(self.probe(page)['modal'], 'resolve')
            self.assertGreater(page.evaluate('() => window.__audioLog.osc'), n0, f"R{self.probe(page)['round'] - 1} 결산음")
            self.click(page, '.modal-backdrop .btn.primary')

        # 음소거 + 연출 줄이기 켜고 새로고침
        page.once('dialog', lambda d: d.accept())  # "경기를 끝내고 타이틀로" 확인 창
        self.click(page, '.topbar .btn', '타이틀로')
        page.locator('.title-settings label', has_text='소리 끄기').locator('input').check()
        page.locator('.title-settings label', has_text='연출 줄이기').locator('input').check()
        page.reload()
        page.wait_for_selector('.title-screen')
        self.assertTrue(page.locator('.title-settings label', has_text='소리 끄기').locator('input').is_checked())
        self.assertTrue(page.locator('.title-settings label', has_text='연출 줄이기').locator('input').is_checked())
        self.assertTrue(page.evaluate("() => document.documentElement.classList.contains('reduce-motion')"))
        self.click(page, '.title-menu .btn', 'AI와 대결하기')
        self.pick_character(page)
        before = page.evaluate(STATE)
        self.click(page, '.shop button.card')
        self.assertEqual(page.evaluate('() => window.__audioLog.osc'), 0, '음소거 중 소리 없음')
        self.assertNotEqual(page.evaluate(STATE), before)
        self.assert_clean()

    # ---------------------------------------------------------------- FR-44

    def test_fr44_audio_failure_still_playable(self):
        """FR-44: 오디오 생성 실패 시 소리 없이 한 판 진행."""
        page = self.open(init_script=AUDIO_BROKEN)
        self.click(page, '.title-menu .btn', 'AI와 대결하기')
        end = self.play_to_end(page)
        self.assertIn('result-screen', end['screen'])
        self.assert_clean()

    def test_fr42_built_art_loads_and_is_decorative(self):
        """FR-42: 빌드본의 그림(인라인 data URI)이 실제로 그려지고, 카드 텍스트(이름·계열·설명)는 그림과 별도로 있다."""
        page = self.open()
        self.click(page, '.title-menu .btn', 'AI와 대결하기')
        loaded = page.evaluate("() => [...document.querySelectorAll('img.art')].map((i) => i.complete && i.naturalWidth > 0)")
        self.assertGreaterEqual(len(loaded), 3)
        self.assertTrue(all(loaded), '초상 그림 로딩')
        self.assertEqual(page.locator('.art-missing').count(), 0)
        self.assertEqual(page.locator('.strategy').count(), 3, '추천 전략')
        self.pick_character(page)
        card = page.locator('.shop button.card').first
        self.assertEqual(card.locator('img.card-art').count(), 1)
        for sel in ('.card-name', '.card-sector', '.card-effect'):
            self.assertTrue(card.locator(sel).inner_text().strip(), sel)
        bg = page.evaluate("() => getComputedStyle(document.querySelector('.battle-screen')).backgroundImage")
        self.assertIn('url(', bg, '전투 화면 시대 배경 그림')
        self.assert_clean()

    def test_fr44_invalid_action_shows_error_and_keeps_state(self):
        """FR-44: 불가 행동은 오류 문구 + 기존 상태 보존."""
        page = self.open()
        self.click(page, '.title-menu .btn', 'AI와 대결하기')
        self.pick_character(page)
        # 살 수 있을 때까지 산 뒤, 살 수 없는 카드를 클릭
        for _ in range(5):
            cards = page.locator('.shop button.card:not(.unaffordable)')
            if not cards.count():
                break
            cards.first.click()
        bad = page.locator('.shop button.card.unaffordable')
        self.assertGreater(bad.count(), 0)
        before = page.evaluate(STATE)
        bad.first.click()
        self.assertEqual(page.evaluate(STATE), before)
        status = page.locator('.status')
        self.assertIn('error', status.get_attribute('class'), '오류 표시 상태')
        self.assertEqual(status.inner_text().strip(), '자금이 부족합니다', '엔진 check 문구 그대로')
        self.assert_clean()

    def test_fr44_1280x720_controls_reachable(self):
        """FR-44: 1280×720에서 가로 넘침 없고, 스크롤하지 않은 첫 화면에서 투자 종료·발전 버튼이 다른 요소에 가리지 않음."""
        for i in range(3):  # 후보 3명 모두 (캐릭터 패널 길이가 다름)
            page = self.open(viewport=(1280, 720))
            self.click(page, '.title-menu .btn', 'AI와 대결하기')
            page.locator('.character-card').nth(i).locator('.btn.primary').click()
            overflow = page.evaluate('() => document.documentElement.scrollWidth - window.innerWidth')
            self.assertLessEqual(overflow, 0, '가로 스크롤 없음')
            for sel in ('.end-invest', 'button.advance'):
                hit = page.evaluate("""(sel) => { const el = document.querySelector(sel); const r = el.getBoundingClientRect();
                  const x = r.left + r.width / 2, y = r.top + r.height / 2;
                  return y < innerHeight && el.contains(document.elementFromPoint(x, y)); }""", sel)
                self.assertTrue(hit, f'후보 {i}: {sel}가 첫 화면에서 보이고 눌림')
            for sel in ('.shop button.card', '.risk .btn', '.shop-actions .btn'):
                loc = page.locator(sel).first
                loc.scroll_into_view_if_needed()
                self.assertTrue(loc.is_visible(), sel)
            self.click(page, '.end-invest')
            if page.locator('.side.review').count():
                self.click(page, '.side.review .btn.big')
            self.assertEqual(self.probe(page)['modal'], 'resolve')
            self.assertTrue(page.locator('.modal-backdrop .btn.primary').is_visible())
            self.assert_clean()
            page.context.close()



class StaticHosting(unittest.TestCase):
    """FR-45: 정적 호스팅(http)에서 빌드본과 개발 원본(index.html, ES 모듈)이 같은 규칙으로 동작."""

    @classmethod
    def setUpClass(cls):
        import socket
        with socket.socket() as s:
            s.bind(('127.0.0.1', 0))
            cls.port = s.getsockname()[1]
        cls.server = subprocess.Popen([sys.executable, '-m', 'http.server', str(cls.port), '--bind', '127.0.0.1'],
                                      cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch()

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()
        cls.server.terminate()
        cls.server.wait()

    def run_rounds(self, path):
        import time
        page = self.browser.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: m.type == 'error' and errors.append(m.text))
        url = f'http://127.0.0.1:{self.port}/{path}?seed={SEED}'
        for _ in range(50):  # 서버 기동 대기
            try:
                page.goto(url)
                break
            except Exception:
                time.sleep(0.1)
        page.wait_for_selector('.title-screen')
        page.locator('.title-menu .btn', has_text='AI와 대결하기').click()
        page.locator('.character-card .btn.primary').first.click()
        for _ in range(3):
            if page.locator('.side.review').count():
                page.locator('.side.review .btn.big').click()
            else:
                page.locator('.end-invest').click()
                if page.locator('.side.review').count():
                    page.locator('.side.review .btn.big').click()
            page.locator('.modal-backdrop .btn.primary').click()
        state = page.evaluate('() => JSON.stringify(window.__inflation.app.session.state)')
        page.close()
        self.assertEqual(errors, [])
        return json.loads(state)

    def test_fr44_image_and_audio_load_failure_still_playable(self):
        """FR-44: 개발 원본에서 그림(SVG·WebP)·효과음 정의 로딩이 모두 실패해도 대체 표시로 한 판 진행."""
        page = self.browser.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.route('**/*.svg', lambda r: r.abort())
        page.route('**/*.webp', lambda r: r.abort())
        page.route('**/cues.json', lambda r: r.abort())
        page.goto(f'http://127.0.0.1:{self.port}/index.html?seed={SEED}')
        page.wait_for_selector('.title-screen')
        page.locator('.title-menu .btn', has_text='AI와 대결하기').click()
        page.wait_for_function("() => document.querySelectorAll('.art-missing').length >= 3")
        self.assertEqual(page.locator('img.art').count(), 0, '실패한 그림은 대체 표시로 교체')
        self.assertTrue(page.locator('.character-card h3').first.inner_text().strip(), '텍스트로 구별 가능')
        page.locator('.character-card .btn.primary').first.click()
        page.locator('.shop button.card').first.click()
        for _ in range(2):
            if page.locator('.side.review').count():
                page.locator('.side.review .btn.big').click()
            else:
                page.locator('.end-invest').click()
                if page.locator('.side.review').count():
                    page.locator('.side.review .btn.big').click()
            page.locator('.modal-backdrop .btn.primary').click()
        self.assertEqual(page.evaluate('() => window.__inflation.app.session.state.round'), 3)
        page.wait_for_function("() => document.querySelectorAll('.battle-screen .art-missing').length > 0 && !document.querySelector('.battle-screen img.art')")
        page.close()
        self.assertEqual(errors, [])

    def test_fr45_static_build_and_dev_source_same_rules(self):
        built = self.run_rounds('dist/INFLATION.html')
        dev = self.run_rounds('index.html')
        self.assertEqual(built['round'], 4)
        self.assertEqual(built['history'], dev['history'], '빌드본과 개발 원본의 결산 기록 동일')


if __name__ == '__main__':
    unittest.main(verbosity=2)
