"""FR-42 에셋 생성기: 콘텐츠 ID마다 원본 SVG 엠블럼을 만든다 (외부 소스·폰트·이미지 없음).

실행: python tools/gen_assets.py   → assets/{characters,companies,rewards,eras}/*.svg + assets/manifest.json
결과는 결정적(같은 입력 → 같은 파일). 카탈로그(content/catalog.json)의 ID를 기준으로 하며, 누락·중복 검사는
tests/assets.test.js가 맡는다. 그림에는 글자를 넣지 않는다(카드 이름·설명은 텍스트로 별도 표시).
"""

import hashlib
import json
import math
import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'assets'
CATALOG = json.loads((ROOT / 'content' / 'catalog.json').read_text(encoding='utf-8'))

INK = '#0d1b25'
PANEL = '#142a3b'
GOLD = '#e5c58b'
IVORY = '#efe6d2'


def h(seed, n):
    return int(hashlib.sha256(seed.encode()).hexdigest()[:8], 16) % n


# ------------------------------------------------------------------ 기본 도형 (0~100 좌표, 선 그림)

def line(*pts):
    return 'M' + ' L'.join(f'{x} {y}' for x, y in pts)


def P(d, w=3.2, fill='none'):
    return f'<path d="{d}" fill="{fill}" stroke-width="{w}"/>'


def C(cx, cy, r, w=3.2, fill='none'):
    return f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{fill}" stroke-width="{w}"/>'


def R(x, y, w_, h_, w=3.2, rx=1.5, fill='none'):
    return f'<rect x="{x}" y="{y}" width="{w_}" height="{h_}" rx="{rx}" fill="{fill}" stroke-width="{w}"/>'


def poly(pts, w=3.2, fill='none'):
    return f'<polygon points="{" ".join(f"{x},{y}" for x, y in pts)}" fill="{fill}" stroke-width="{w}"/>'


def hexagon(cx, cy, r, w=3.2):
    return poly([(round(cx + r * math.cos(math.pi / 3 * i + math.pi / 6), 2), round(cy + r * math.sin(math.pi / 3 * i + math.pi / 6), 2)) for i in range(6)], w)


def gear(cx, cy, r, teeth=8, w=3.2):
    pts = []
    for i in range(teeth * 2):
        a = math.pi * i / teeth
        rr = r if i % 2 == 0 else r * 0.78
        for da in (-0.18, 0.18):
            pts.append((round(cx + rr * math.cos(a + da), 2), round(cy + rr * math.sin(a + da), 2)))
    return poly(pts, w) + C(cx, cy, r * 0.32, w)


def coin(cx, cy, r, w=3.2):
    return C(cx, cy, r, w) + C(cx, cy, r * 0.72, w * 0.6)


def arrow(x1, y1, x2, y2, w=3.2, head=7):
    a = math.atan2(y2 - y1, x2 - x1)
    l = (round(x2 - head * math.cos(a - 0.5), 2), round(y2 - head * math.sin(a - 0.5), 2))
    r = (round(x2 - head * math.cos(a + 0.5), 2), round(y2 - head * math.sin(a + 0.5), 2))
    return P(line((x1, y1), (x2, y2))) + P(line(l, (x2, y2), r), w)


def globe(cx, cy, r, w=3):
    return (C(cx, cy, r, w) + f'<ellipse cx="{cx}" cy="{cy}" rx="{r * 0.45}" ry="{r}" fill="none" stroke-width="{w * 0.7}"/>'
            + P(line((cx - r, cy), (cx + r, cy)), w * 0.7) + P(f'M{cx - r * 0.86} {cy - r * 0.5} Q{cx} {cy - r * 0.62} {cx + r * 0.86} {cy - r * 0.5}', w * 0.6)
            + P(f'M{cx - r * 0.86} {cy + r * 0.5} Q{cx} {cy + r * 0.38} {cx + r * 0.86} {cy + r * 0.5}', w * 0.6))


def shield(inner=''):
    return P('M50 18 L76 28 Q76 62 50 82 Q24 62 24 28 Z') + inner


def wheat(x=50):
    s = P(line((x, 84), (x, 22)))
    for i, y in enumerate(range(30, 72, 10)):
        s += P(f'M{x} {y + 6} Q{x - 11} {y + 2} {x - 12} {y - 6} Q{x - 3} {y - 2} {x} {y + 6}', 2.6)
        s += P(f'M{x} {y + 6} Q{x + 11} {y + 2} {x + 12} {y - 6} Q{x + 3} {y - 2} {x} {y + 6}', 2.6)
    return s


def drop(cx, cy, s=1.0):
    return P(f'M{cx} {cy - 18 * s} Q{cx + 13 * s} {cy} {cx + 10 * s} {cy + 7 * s} A{10.5 * s} {10.5 * s} 0 0 1 {cx - 10 * s} {cy + 7 * s} Q{cx - 13 * s} {cy} {cx} {cy - 18 * s} Z')


def nodes(points, edges, r=4.5):
    s = ''.join(P(line(points[a], points[b]), 2.4) for a, b in edges)
    return s + ''.join(C(x, y, r, 2.6, fill=INK) for x, y in points)


def bars(xs, heights, base=80, width=9):
    return ''.join(R(x, base - hh, width, hh, 2.8) for x, hh in zip(xs, heights))


def building():
    return (poly([(22, 38), (50, 20), (78, 38)]) + P(line((24, 42), (76, 42)))
            + ''.join(P(line((x, 46), (x, 72))) for x in (31, 43, 57, 69)) + R(20, 74, 60, 7, 3))


def umbrella():
    return (P('M18 50 Q50 12 82 50 Q74 44 66 50 Q58 44 50 50 Q42 44 34 50 Q26 44 18 50 Z')
            + P('M50 50 L50 76 Q50 84 42 82'))


# ------------------------------------------------------------------ ID별 도안

COMPANY_ICONS = {
    'steel': lambda: R(24, 26, 52, 9, 3) + R(24, 65, 52, 9, 3) + R(44, 35, 12, 30, 3),
    'rail': lambda: P(line((40, 18), (28, 84))) + P(line((60, 18), (72, 84))) + ''.join(P(line((38 - i * 2.2, 28 + i * 13), (62 + i * 2.2, 28 + i * 13)), 3.6) for i in range(5)),
    'bank': building,
    'exchange': lambda: ''.join(P(line((x, y1), (x, y2)), 2.4) + R(x - 5, b1, 10, b2 - b1, 2.8) for x, y1, y2, b1, b2 in ((30, 30, 74, 40, 62), (50, 20, 66, 28, 52), (70, 34, 80, 44, 70))),
    'gold': lambda: poly([(22, 74), (30, 60), (50, 60), (58, 74)]) + poly([(42, 74), (50, 60), (70, 60), (78, 74)]) + poly([(32, 58), (40, 44), (60, 44), (68, 58)]),
    'coal': lambda: poly([(20, 48), (80, 48), (72, 72), (28, 72)]) + C(36, 78, 5) + C(64, 78, 5) + poly([(32, 46), (40, 34), (50, 40), (60, 30), (70, 46)]),
    'auto': lambda: P('M16 66 L16 54 Q18 48 26 47 L34 36 Q37 32 44 32 L62 32 Q68 32 72 37 L80 47 Q86 49 86 56 L86 66 Z') + C(32, 68, 7, 3, INK) + C(70, 68, 7, 3, INK) + P(line((40, 36), (40, 47))),
    'manufacture': lambda: P('M16 80 L16 48 L30 38 L30 48 L44 38 L44 48 L58 38 L58 48 L72 38 L72 26 L82 26 L82 80 Z') + ''.join(R(x, 60, 8, 8, 2.4) for x in (24, 40, 56)),
    'insurance': umbrella,
    'development': lambda: P('M14 70 L86 70') + P('M18 70 Q50 18 82 70') + ''.join(P(line((x, 70), (x, round(70 - (1 - ((x - 50) / 32) ** 2) * 38 + 1, 1))), 2.2) for x in (30, 40, 50, 60, 70)),
    'oil': lambda: poly([(36, 84), (50, 20), (64, 84)]) + P(line((40, 66), (60, 66))) + P(line((43, 50), (57, 50))) + P(line((46, 36), (54, 36))) + P(line((38, 74), (58, 40)), 2.2) + drop(76, 64, 0.6),
    'grain': lambda: wheat(),
    'holding': lambda: R(38, 18, 24, 16, 3) + P('M50 34 L50 46 M24 46 L76 46 M24 46 L24 56 M50 46 L50 56 M76 46 L76 56') + R(14, 56, 20, 16, 3) + R(40, 56, 20, 16, 3) + R(66, 56, 20, 16, 3),
    'logistics': lambda: P('M14 62 L86 62 L76 80 L24 80 Z') + R(22, 44, 16, 16, 2.6) + R(40, 44, 16, 16, 2.6) + R(58, 44, 16, 16, 2.6) + R(31, 28, 16, 14, 2.6) + R(49, 28, 16, 14, 2.6),
    'investment': lambda: bars((20, 36, 52), (18, 30, 42)) + arrow(18, 44, 80, 16),
    'hedge': lambda: shield(P('M34 50 L44 40 L54 56 L66 38', 3)),
    'commodity': lambda: P(line((50, 18), (50, 80))) + P(line((22, 30), (78, 30))) + P('M14 54 L22 30 L30 54 Q22 62 14 54 Z') + P('M70 54 L78 30 L86 54 Q78 62 70 54 Z') + R(36, 80, 28, 4, 3),
    'reserve': lambda: ''.join(P(f'M{x} 36 L{x} 76 Q{x + 11} 82 {x + 22} 76 L{x + 22} 36', 3) + f'<ellipse cx="{x + 11}" cy="36" rx="11" ry="5" fill="none" stroke-width="3"/>' for x in (18, 52)) + P(line((40, 56), (52, 56)), 2.4),
    'chip': lambda: R(30, 30, 40, 40, 3, 4) + R(41, 41, 18, 18, 2.4, 2) + ''.join(P(line((x, 22), (x, 30)), 2.6) + P(line((x, 70), (x, 78)), 2.6) for x in (38, 50, 62)) + ''.join(P(line((22, y), (30, y)), 2.6) + P(line((70, y), (78, y)), 2.6) for y in (38, 50, 62)),
    'ai': lambda: nodes([(24, 32), (24, 68), (50, 22), (50, 50), (50, 78), (76, 36), (76, 64)], [(0, 2), (0, 3), (0, 4), (1, 2), (1, 3), (1, 4), (2, 5), (3, 5), (3, 6), (4, 6), (2, 6), (4, 5)]),
    'crypto': lambda: hexagon(38, 42, 16) + hexagon(62, 58, 16) + P(line((44, 50), (56, 50)), 2.4),
    'stable': lambda: coin(50, 50, 30) + P(line((38, 44), (62, 44))) + P(line((38, 56), (62, 56))),
    'mining': lambda: P('M22 30 Q50 14 78 30', 3.4) + P(line((50, 22), (32, 72)), 3.6) + hexagon(64, 64, 15),
    'grid': lambda: hexagon(50, 50, 32, 2.4) + poly([(54, 22), (36, 54), (50, 54), (44, 80), (66, 44), (52, 44)], 3),
}

CHARACTER_ICONS = {
    'central_bank': lambda: building() + P('M36 60 A14 14 0 0 1 64 60', 2.2),
    'mint': lambda: coin(42, 58, 20) + coin(58, 42, 20),
    'credit_rater': lambda: ''.join(poly(star(x, 30, 9), 2.4) for x in (28, 50, 72)) + C(46, 62, 12) + P(line((55, 71), (68, 84)), 4),
    'commercial_bank': lambda: C(50, 50, 30) + C(50, 50, 10) + ''.join(P(line((50 + 10 * math.cos(a), 50 + 10 * math.sin(a)), (50 + 24 * math.cos(a), 50 + 24 * math.sin(a))), 2.6) for a in [i * math.pi / 3 for i in range(6)]),
    'market_maker': lambda: arrow(20, 40, 80, 40) + arrow(80, 62, 20, 62),
    'venture': lambda: P('M50 14 Q66 30 64 58 L36 58 Q34 30 50 14 Z') + C(50, 38, 6) + P('M36 50 L24 66 L36 62 M64 50 L76 66 L64 62') + P('M44 62 Q50 82 56 62', 2.6),
    'private_equity': lambda: C(34, 50, 14) + C(34, 50, 5) + P(line((48, 50), (84, 50))) + P(line((70, 50), (70, 62))) + P(line((80, 50), (80, 60))),
    'monopolist': lambda: P('M18 70 L22 34 L38 52 L50 26 L62 52 L78 34 L82 70 Z') + R(18, 72, 64, 8, 3) + C(50, 26, 3.5, 2.4) + C(22, 34, 3, 2.2) + C(78, 34, 3, 2.2),
    'hedge_fund': lambda: shield(arrow(34, 62, 66, 34, 2.8, 6) + P(line((34, 40), (44, 46)), 2.4)),
    'short_fund': lambda: P(line((16, 80), (84, 80)), 2.4) + arrow(20, 26, 80, 70, 3.4, 9) + P(line((38, 34), (52, 50)), 2.2),
    'insurer': lambda: shield(P(line((50, 36), (50, 64))) + P(line((36, 50), (64, 50)))),
    'commodity_trader': lambda: C(50, 24, 6) + P(line((50, 30), (50, 80))) + P(line((36, 40), (64, 40))) + P('M22 60 Q26 80 50 80 Q74 80 78 60') + P('M22 60 L16 66 M78 60 L84 66', 2.6),
}

ORDER_MOTIFS = {
    'rail_boom': lambda: COMPANY_ICONS['rail'](), 'convert': lambda: coin(36, 40, 14) + arrow(52, 40, 74, 40) + poly([(52, 76), (58, 64), (78, 64), (84, 76)]),
    'loan': lambda: coin(50, 34, 14) + arrow(50, 52, 50, 80), 'acquire': lambda: R(18, 30, 24, 24) + R(58, 46, 24, 24) + arrow(42, 42, 58, 56),
    'newdeal': lambda: P('M14 34 L86 34 L74 80 L26 80 Z') + ''.join(P(line((x, 40), (x - 2, 74)), 2.2) for x in (36, 50, 64)),
    'bretton': lambda: globe(50, 50, 28), 'subsidy': lambda: gear(42, 52, 22) + P(line((74, 18), (74, 38))) + P(line((64, 28), (84, 28))),
    'release': lambda: R(22, 44, 56, 34) + P('M22 44 L32 26 L68 26 L78 44') + arrow(50, 60, 50, 14),
    'shock': lambda: drop(40, 52, 1.3) + poly([(70, 18), (58, 46), (68, 46), (60, 80), (80, 40), (70, 40)], 2.8),
    'hike': lambda: bars((22, 40, 58), (20, 34, 48)) + arrow(70, 78, 70, 20),
    'hostile': lambda: arrow(16, 30, 46, 52) + arrow(84, 30, 54, 52) + R(36, 60, 28, 18),
    'short': lambda: arrow(18, 22, 82, 76, 3.4, 9) + bars((26, 44, 62), (40, 28, 16)),
    'qe': lambda: ''.join(f'<ellipse cx="44" cy="{y}" rx="20" ry="7" fill="none" stroke-width="3"/>' for y in (74, 62, 50, 38)) + P(line((76, 20), (76, 44))) + P(line((64, 32), (88, 32))),
    'bailout': lambda: C(50, 50, 30, 3) + C(50, 50, 15, 3) + ''.join(P(line((50 + 15 * math.cos(a), 50 + 15 * math.sin(a)), (50 + 30 * math.cos(a), 50 + 30 * math.sin(a))), 5) for a in (math.pi / 4, 3 * math.pi / 4, 5 * math.pi / 4, 7 * math.pi / 4)),
    'tokenize': lambda: R(18, 40, 30, 30) + arrow(50, 55, 62, 55) + hexagon(74, 55, 14),
    'innovation': lambda: P('M50 16 Q74 16 74 40 Q74 54 60 62 L60 72 L40 72 L40 62 Q26 54 26 40 Q26 16 50 16 Z') + P(line((42, 80), (58, 80))) + P('M44 46 L50 36 L56 46', 2.4),
}

PERK_MOTIFS = {
    'scale': lambda: bars((20, 38, 56, 74), (12, 24, 36, 48), width=10), 'gold_standard': lambda: COMPANY_ICONS['gold'](),
    'compound': lambda: P(spiral(50, 50, 30), 3), 'reinvest': lambda: P('M50 20 A30 30 0 1 1 22 40', 3.2) + poly([(14, 30), (22, 44), (30, 32)], 2.8),
    'mass': lambda: gear(30, 50, 15, 7, 2.6) + gear(58, 50, 15, 7, 2.6) + gear(84, 50, 10, 6, 2.4),
    'expansion': lambda: C(50, 50, 9) + ''.join(arrow(50 + 14 * math.cos(a), 50 + 14 * math.sin(a), 50 + 34 * math.cos(a), 50 + 34 * math.sin(a), 2.8, 6) for a in [i * math.pi / 2 + math.pi / 4 for i in range(4)]),
    'safety': lambda: P('M14 40 Q50 70 86 40') + ''.join(P(line((x, 40 + (1 - ((x - 50) / 36) ** 2) * 15), (x, 78)), 2) for x in (26, 38, 50, 62, 74)) + C(50, 24, 7),
    'stockpile': lambda: COMPANY_ICONS['reserve'](), 'target': lambda: C(50, 50, 30) + C(50, 50, 19) + C(50, 50, 8) + arrow(86, 14, 54, 46, 3, 7),
    'liberal': lambda: R(30, 48, 40, 32) + P('M38 48 L38 34 Q38 20 52 20 Q64 20 66 30'),
    'vertical': lambda: ''.join(R(36, y, 28, 14, 3, 6) for y in (16, 43, 70)) + P(line((50, 30), (50, 43))) + P(line((50, 57), (50, 70))),
    'riskcapital': lambda: R(22, 30, 32, 32, 3, 5) + C(32, 40, 2.4, 2, IVORY) + C(44, 52, 2.4, 2, IVORY) + R(48, 46, 30, 30, 3, 5) + C(56, 54, 2.4, 2, IVORY) + C(70, 68, 2.4, 2, IVORY) + C(63, 61, 2.4, 2, IVORY),
    'network': lambda: nodes([(50, 22), (24, 44), (76, 44), (34, 76), (66, 76), (50, 52)], [(0, 1), (0, 2), (1, 3), (2, 4), (3, 4), (5, 0), (5, 1), (5, 2), (5, 3), (5, 4)]),
    'scarcity': lambda: poly([(30, 34), (40, 22), (60, 22), (70, 34), (50, 80)]) + P(line((30, 34), (70, 34))) + P('M40 22 L46 34 L50 80 L54 34 L60 22', 2.2),
    'automation': lambda: gear(36, 60, 18) + P('M52 70 L70 52 L70 30 L84 22', 3.4) + C(70, 52, 4) + P('M84 22 L80 14 M84 22 L92 20', 2.6),
    'globalnet': lambda: globe(50, 50, 28) + nodes([(24, 26), (78, 30), (72, 78)], [], 4),
}


def star(cx, cy, r):
    pts = []
    for i in range(10):
        rr = r if i % 2 == 0 else r * 0.45
        a = -math.pi / 2 + i * math.pi / 5
        pts.append((round(cx + rr * math.cos(a), 2), round(cy + rr * math.sin(a), 2)))
    return pts


def spiral(cx, cy, r):
    pts = []
    for i in range(120):
        t = i / 119 * 4.2 * math.pi
        rr = 2 + (r - 2) * i / 119
        pts.append((round(cx + rr * math.cos(t), 2), round(cy + rr * math.sin(t), 2)))
    return line(*pts)


# ------------------------------------------------------------------ 틀 (메달·증권 문양)

def rosette(seed, cx, cy, r, color, opacity=0.22):
    """ID마다 꽃잎 수가 다른 길로셰 문양 (증권 인쇄의 무늬를 흉내 낸 기하 패턴)."""
    petals = 9 + h(seed, 9)
    s = ''
    for k in range(2):
        rr = r - k * 8
        pts = []
        for i in range(petals * 4):  # 꽃잎당 4점 → 파일 크기 억제
            t = 2 * math.pi * i / (petals * 4)
            q = rr + 3.2 * math.sin(petals * t + k * math.pi / 2)
            pts.append((round(cx + q * math.cos(t), 1), round(cy + q * math.sin(t), 1)))
        s += f'<path d="{line(*pts)}Z" fill="none" stroke="{color}" stroke-width="0.8" opacity="{opacity}"/>'
    return s


def emblem(seed, color, accent, icon_svg, era=None, frame='circle'):
    ticks = ''
    if era:
        for i in range(era):
            a = -math.pi / 2 + (i - (era - 1) / 2) * 0.22
            ticks += f'<circle cx="{round(60 + 53 * math.cos(a), 2)}" cy="{round(60 + 53 * math.sin(a), 2)}" r="2.6" fill="{accent}"/>'
    if frame == 'circle':
        base = (f'<circle cx="60" cy="60" r="57" fill="{PANEL}" stroke="{color}" stroke-width="2"/>'
                f'<circle cx="60" cy="60" r="49" fill="none" stroke="{color}" stroke-width="0.8" opacity="0.6"/>')
    elif frame == 'ticket':  # 주문: 모서리를 깎은 증서
        base = (f'<path d="M14 6 H106 L114 14 V106 L106 114 H14 L6 106 V14 Z" fill="{PANEL}" stroke="{color}" stroke-width="2"/>'
                f'<path d="M18 12 H102 L108 18 V102 L102 108 H18 L12 102 V18 Z" fill="none" stroke="{color}" stroke-width="0.8" opacity="0.6"/>')
    else:  # 강화: 리본 달린 메달
        base = (f'<path d="M38 88 L28 118 L44 110 L52 118 L56 92 M82 88 L92 118 L76 110 L68 118 L64 92" fill="{PANEL}" stroke="{color}" stroke-width="1.6"/>'
                f'<circle cx="60" cy="56" r="50" fill="{PANEL}" stroke="{color}" stroke-width="2"/>'
                f'<circle cx="60" cy="56" r="43" fill="none" stroke="{color}" stroke-width="0.8" opacity="0.6"/>')
    cy = 56 if frame == 'medal' else 60
    art = (f'<g transform="translate({60 - 34},{cy - 34}) scale(0.68)" fill="none" stroke="{color}" '
           f'stroke-linecap="round" stroke-linejoin="round">{icon_svg}</g>')
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">'
            f'{base}{rosette(seed, 60, cy, 46 if frame != "medal" else 40, color)}{art}{ticks}</svg>')


# ------------------------------------------------------------------ 시대 배경 (1600×900)

def era_background(era):
    color = CATALOG['eras'][era - 1]['color']
    W, H = 1600, 900
    s = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" preserveAspectRatio="xMidYMid slice">',
         '<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">'
         f'<stop offset="0" stop-color="{INK}"/><stop offset="1" stop-color="{color}" stop-opacity="0.35"/></linearGradient></defs>',
         f'<rect width="{W}" height="{H}" fill="{INK}"/><rect width="{W}" height="{H}" fill="url(#g)"/>',
         f'<g fill="none" stroke="{color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.55">']
    if era == 1:  # 산업 자본: 굴뚝 공장, 연기, 철로
        x = 40
        for i in range(9):
            w = 120 + h(f'e1-{i}', 60)
            top = 640 - h(f'e1h-{i}', 120)
            s.append(f'<path d="M{x} 760 V{top} L{x + w / 3} {top - 40} V{top} L{x + 2 * w / 3} {top - 40} V{top} L{x + w} {top - 40} V760"/>')
            cx = x + w - 20
            s.append(f'<path d="M{cx} {top - 40} V{top - 200} H{cx + 22} V{top - 40}"/>')
            s.append(f'<path d="M{cx + 11} {top - 210} q30 -40 0 -80 q-30 -40 10 -90" opacity="0.6"/>')
            x += w + 50
        s.append(f'<path d="M0 800 H{W} M0 820 H{W}"/>' + ''.join(f'<path d="M{t} 795 V825"/>' for t in range(0, W, 40)))
    elif era == 2:  # 국가와 대량생산: 댐, 마천루, 조립 라인 톱니
        s.append('<path d="M60 760 L260 420 H520 L720 760 Z"/>' + ''.join(f'<path d="M{300 + i * 50} 430 V760" opacity="0.6"/>' for i in range(5)))
        for i, (x, w, top) in enumerate(((820, 90, 300), (930, 120, 200), (1070, 80, 360), (1170, 110, 260), (1300, 90, 340), (1410, 130, 230))):
            s.append(f'<path d="M{x} 760 V{top + 60} L{x + w / 2} {top} L{x + w} {top + 60} V760"/>')
            s.append(''.join(f'<path d="M{x + 12} {y} H{x + w - 12}" opacity="0.5"/>' for y in range(top + 90, 760, 34)))
        for i in range(8):
            cx, cy = 120 + i * 190, 830
            s.append(f'<circle cx="{cx}" cy="{cy}" r="34"/><circle cx="{cx}" cy="{cy}" r="10"/>')
        s.append(f'<path d="M0 800 H{W}"/>')
    elif era == 3:  # 글로벌 금융: 지구 경선, 캔들 차트, 컨테이너
        cx, cy, r = 1150, 360, 280
        s.append(f'<circle cx="{cx}" cy="{cy}" r="{r}"/>' + ''.join(f'<ellipse cx="{cx}" cy="{cy}" rx="{r * k}" ry="{r}" opacity="0.6"/>' for k in (0.25, 0.55, 0.85)))
        s.append(''.join(f'<path d="M{cx - r} {cy + d} H{cx + r}" opacity="0.4"/>' for d in (-180, -90, 0, 90, 180)))
        y = 520
        for i in range(22):
            x = 60 + i * 34
            o = 520 - i * 9 + (h(f'c{i}', 60) - 30)
            c = o + (h(f'd{i}', 70) - 35)
            s.append(f'<path d="M{x + 8} {min(o, c) - 20} V{max(o, c) + 20}"/><rect x="{x}" y="{min(o, c)}" width="16" height="{abs(o - c) + 4}"/>')
        for i in range(10):
            for j in range(2):
                s.append(f'<rect x="{40 + i * 110}" y="{700 + j * 50}" width="100" height="44"/>')
    else:  # 디지털 자본: 회로 기판 배선, 네트워크 노드
        for i in range(26):
            y = 80 + i * 32
            x0 = h(f'a{i}', 400)
            x1 = x0 + 200 + h(f'b{i}', 600)
            s.append(f'<path d="M{x0} {y} H{x1} l30 30 H{x1 + 260}" opacity="0.5"/><circle cx="{x1 + 266}" cy="{y + 30}" r="6"/>')
        pts = [(1100 + h(f'nx{i}', 420), 120 + h(f'ny{i}', 640)) for i in range(16)]
        for i, (x, y) in enumerate(pts):
            for j in range(i + 1, len(pts)):
                x2, y2 = pts[j]
                if (x - x2) ** 2 + (y - y2) ** 2 < 200 ** 2:
                    s.append(f'<path d="M{x} {y} L{x2} {y2}" opacity="0.6"/>')
            s.append(f'<circle cx="{x}" cy="{y}" r="9" fill="{INK}"/>')
    s.append('</g></svg>')
    return ''.join(s)


# ------------------------------------------------------------------ 출력

def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding='utf-8', newline='\n')


# ------------------------------------------------------------------ 일러스트 (사용자 제공 원화 → WebP)
# image/ 폴더의 원화(사용자 제공, 글자 없음)를 콘텐츠 ID에 연결한다. 원화가 있으면 압축한 WebP를 쓰고,
# 원화가 없고 이전에 만든 WebP도 없으면 위의 SVG 엠블럼을 만든다. image/는 원본 보관용(빌드에 직접 쓰지 않음).

IMAGE = ROOT / 'image'

RASTER = {
    'companies': {
        'steel': 'era1_art/steelworks.png', 'rail': 'era1_art/railroad.png', 'bank': 'era1_art/bank.png',
        'exchange': 'era1_art/stock_exchange.png', 'gold': 'era1_art/gold_mine.png', 'coal': 'era1_art/coal_mine.png',
        'auto': 'companies/era2/auto_company.png', 'manufacture': 'companies/era2/general_manufacturer.png',
        'insurance': 'companies/era2/insurance_company.png', 'development': 'companies/era2/development_finance_institution.png',
        'oil': 'companies/era2/oil_field.png', 'grain': 'companies/era2/grain_reserve_depot.png',
        'holding': 'companies/era3/industrial_holding_company.png', 'logistics': 'companies/era3/global_logistics_company.png',
        'investment': 'companies/era3/investment_bank.png', 'hedge': 'companies/era3/hedge_fund.png',
        'commodity': 'companies/era3/commodity_trading_company.png', 'reserve': 'companies/era3/strategic_reserve_base.png',
        'chip': 'companies/era4/semiconductor_company.png', 'ai': 'companies/era4/ai_company.png',
        'crypto': 'companies/era4/crypto_exchange.png', 'stable': 'companies/era4/stablecoin_issuer.png',
        'mining': 'companies/era4/bitcoin_mining_company.png', 'grid': 'companies/era4/energy_grid.png',
    },
    'rewards': {
        'rail_boom': 'era1_art/railway_construction.png', 'convert': 'era1_art/economic_balance.png',
        'loan': 'era1_art/loan.png', 'acquire': 'era1_art/business_agreement.png',
        'scale': 'era1_art/factory_production.png', 'gold_standard': 'era1_art/gold_standard.png',
        'compound': 'era1_art/capital_growth.png', 'reinvest': 'era1_art/industrial_reinvestment.png',
        'newdeal': 'orders/era2/new_deal.png', 'bretton': 'orders/era2/bretton_woods.png',
        'subsidy': 'orders/era2/industrial_subsidy.png', 'release': 'orders/era2/strategic_reserve_release.png',
        'shock': 'orders/era3/oil_shock.png', 'hike': 'orders/era3/interest_rate_hike.png',
        'hostile': 'orders/era3/hostile_takeover.png', 'short': 'orders/era3/short_attack.png',
        'qe': 'orders/era4/quantitative_easing.png', 'bailout': 'orders/era4/emergency_bailout.png',
        'tokenize': 'orders/era4/asset_tokenization.png', 'innovation': 'orders/era4/technological_innovation.png',
        'mass': 'perks/era2/mass_production_system.png', 'expansion': 'perks/era2/expansionary_monetary_policy.png',
        'safety': 'perks/era2/social_safety_net.png', 'stockpile': 'perks/era2/strategic_stockpile.png',
        'target': 'perks/era3/inflation_targeting.png', 'liberal': 'perks/era3/financial_liberalization.png',
        'vertical': 'perks/era3/vertical_integration.png', 'riskcapital': 'perks/era3/risk_capital.png',
        'network': 'perks/era4/network_effect.png', 'scarcity': 'perks/era4/digital_scarce_asset.png',
        'automation': 'perks/era4/automation_economy.png', 'globalnet': 'perks/era4/global_capital_network.png',
    },
    'characters': {
        'central_bank': 'characters_hd/central_bank.png', 'mint': 'characters_hd/mint.png',
        'credit_rater': 'characters_hd/credit_rating_agency.png', 'commercial_bank': 'characters_hd/commercial_bank.png',
        'market_maker': 'characters_hd/market_maker.png', 'venture': 'characters_hd/venture_capital.png',
        'private_equity': 'characters_hd/private_equity.png', 'monopolist': 'characters_hd/monopoly_capitalist.png',
        'hedge_fund': 'characters_hd/hedge_fund_manager.png', 'short_fund': 'characters_hd/short_selling_fund.png',
        'insurer': 'characters_hd/insurance_executive.png', 'commodity_trader': 'characters_hd/commodity_merchant.png',
    },
    'eras': {str(i): f'backgrounds_hd/era_{i}_hd.png' for i in range(1, 5)},
    'branding': {'logo': 'branding/logo.png'},
}

# 출력 크기(px)·품질. 단일 HTML에 인라인되므로 화면 표시 크기의 약 2배 이하로 줄인다.
SIZES = {
    'companies': ((360, 270), 70), 'rewards': ((360, 270), 70),
    'characters': ((256, 256), 76), 'eras': ((828, 462), 66), 'branding': (None, 85),
}
CHARACTER_INSET = 0.06  # 초상 원화에 그려진 금테를 잘라내고 CSS 테두리를 쓴다


def raster(kind, cid):
    """원화가 있으면 WebP로 변환해 상대 경로를 돌려준다. 없으면 기존 WebP(있다면)를 그대로 쓰고, 둘 다 없으면 None."""
    src = RASTER.get(kind, {}).get(cid)
    rel = f'assets/{kind}/{"era-" + cid if kind == "eras" else cid}.webp'
    out = ROOT / rel
    if src and (IMAGE / src).exists():
        from PIL import Image  # 개발 의존성: 에셋을 다시 만들 때만 필요
        im = Image.open(IMAGE / src).convert('RGB')
        if kind == 'characters':
            d = round(min(im.size) * CHARACTER_INSET)
            im = im.crop((d, d, im.width - d, im.height - d))
        size, quality = SIZES[kind]
        if size:
            # 가운데 기준으로 비율을 맞춰 자른 뒤 축소 (cover)
            tw, th = size
            scale = max(tw / im.width, th / im.height)
            w, h2 = round(im.width * scale), round(im.height * scale)
            im = im.resize((w, h2), Image.LANCZOS)
            left, top = (w - tw) // 2, (h2 - th) // 2
            im = im.crop((left, top, left + tw, top + th))
        if kind == 'branding':
            # 로고 원화의 어두운 남색 바탕을 밝기 기준으로 투명하게 (어떤 배경 위에서도 사각형이 보이지 않도록)
            px = im.load()
            rgba = Image.new('RGBA', im.size)
            out_px = rgba.load()
            for y in range(im.height):
                for x in range(im.width):
                    r, g, b = px[x, y]
                    a = max(0, min(255, round((max(r, g, b) - 34) * 255 / 70)))
                    out_px[x, y] = (r, g, b, a)
            im = rgba
        out.parent.mkdir(parents=True, exist_ok=True)
        im.save(out, 'WEBP', quality=quality, method=6)
        return rel
    return rel if out.exists() else None


def place(kind, cid, rel_svg, make_svg):
    """WebP가 있으면 그것을, 없으면 SVG를 쓴다. 쓰지 않는 쪽 파일은 지운다(폴더 = 매니페스트 유지)."""
    rel = raster(kind, cid)
    if rel:
        (ROOT / rel_svg).unlink(missing_ok=True)
        return rel
    write(ROOT / rel_svg, make_svg())
    return rel_svg


def main():
    sectors = CATALOG['sectors']
    manifest = {'characters': {}, 'companies': {}, 'rewards': {}, 'eras': {}, 'branding': {}}
    for c in CATALOG['companies']:
        manifest['companies'][c['id']] = place('companies', c['id'], f"assets/companies/{c['id']}.svg",
            lambda c=c: emblem(c['id'], sectors[c['sector']]['color'], GOLD, COMPANY_ICONS[c['id']](), era=c['era']))
    for c in CATALOG['characters']:
        manifest['characters'][c['id']] = place('characters', c['id'], f"assets/characters/{c['id']}.svg",
            lambda c=c: emblem(c['id'], GOLD, IVORY, CHARACTER_ICONS[c['id']]()))
    for kind, motifs, frame in (('orders', ORDER_MOTIFS, 'ticket'), ('perks', PERK_MOTIFS, 'medal')):
        for r in CATALOG[kind]:
            def make(r=r, motifs=motifs, frame=frame):
                color = CATALOG['eras'][r['era'] - 1]['color']
                svg = emblem(r['id'], IVORY if frame == 'ticket' else GOLD, color, motifs[r['id']](), era=r['era'], frame=frame)
                return svg.replace(f'stroke="{IVORY if frame == "ticket" else GOLD}" stroke-linecap', f'stroke="{color if frame == "ticket" else GOLD}" stroke-linecap')
            manifest['rewards'][r['id']] = place('rewards', r['id'], f"assets/rewards/{r['id']}.svg", make)
    for e in CATALOG['eras']:
        manifest['eras'][str(e['id'])] = place('eras', str(e['id']), f"assets/eras/era-{e['id']}.svg", lambda e=e: era_background(e['id']))
    logo = raster('branding', 'logo')
    if logo:
        manifest['branding']['logo'] = logo
    manifest['audio'] = {'cues': 'assets/audio/cues.json'}  # 손으로 관리하는 효과음 정의 (합성음 파라미터)
    write(ASSETS / 'manifest.json', json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
    print({k: len(v) for k, v in manifest.items()})


if __name__ == '__main__':
    main()
