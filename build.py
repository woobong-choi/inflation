"""INFLATION 단일 HTML 빌드 (FR-45).

ES 모듈을 의존 순서대로 IIFE로 감싸 하나의 classic <script>에 넣고, CSS와 content/catalog.json을 인라인한다.
결과물 dist/INFLATION.html은 네트워크·서버 없이 file://로 바로 열린다. 외부 의존성 없음 (Python 3 표준 라이브러리만).

사용: python build.py [--out dist/INFLATION.html]
"""
from __future__ import annotations

import argparse
import base64
import json
import re
import urllib.parse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ENTRY = ROOT / "src" / "ui" / "main.js"
CSS = ROOT / "src" / "ui" / "style.css"
CATALOG = ROOT / "content" / "catalog.json"
MANIFEST = ROOT / "assets" / "manifest.json"

IMPORT_RE = re.compile(r"^import\s*\{([^}]*)\}\s*from\s*['\"]([^'\"]+)['\"];?\s*$", re.M)
BARE_IMPORT_RE = re.compile(r"^import\s+['\"][^'\"]+['\"];?\s*$", re.M)
OTHER_IMPORT_RE = re.compile(r"^import\s", re.M)
EXPORT_DECL_RE = re.compile(r"^export\s+(async\s+function|function|const|let|class)\s+([A-Za-z_$][\w$]*)", re.M)
EXPORT_LIST_RE = re.compile(r"^export\s*\{([^}]*)\};?\s*$", re.M)


def mod_id(path: Path) -> str:
    rel = path.relative_to(ROOT).as_posix()
    return "__m_" + re.sub(r"[^A-Za-z0-9]", "_", rel)


def parse(path: Path):
    src = path.read_text(encoding="utf-8")
    imports = []
    for m in IMPORT_RE.finditer(src):
        names = [n.strip() for n in m.group(1).split(",") if n.strip()]
        dep = (path.parent / m.group(2)).resolve()
        if not dep.exists():
            sys.exit(f"build: {path}: 모듈을 찾을 수 없음 {m.group(2)}")
        imports.append((names, dep))
    body = IMPORT_RE.sub("", src)
    body = BARE_IMPORT_RE.sub("", body)
    if OTHER_IMPORT_RE.search(body):
        sys.exit(f"build: {path}: 지원하지 않는 import 형식 (named import만 허용)")
    if re.search(r"^export\s+default", body, re.M):
        sys.exit(f"build: {path}: export default는 지원하지 않음")
    exports = [m.group(2) for m in EXPORT_DECL_RE.finditer(body)]
    for m in EXPORT_LIST_RE.finditer(body):
        exports += [n.strip() for n in m.group(1).split(",") if n.strip()]
    body = EXPORT_LIST_RE.sub("", body)
    body = EXPORT_DECL_RE.sub(lambda m: f"{m.group(1)} {m.group(2)}", body)
    return imports, body, exports


def collect(entry: Path):
    order, seen, visiting = [], {}, set()

    def visit(p: Path):
        if p in seen:
            return
        if p in visiting:
            sys.exit(f"build: 순환 import: {p}")
        visiting.add(p)
        info = parse(p)
        for names, dep in info[0]:
            visit(dep)
        visiting.discard(p)
        seen[p] = info
        order.append(p)

    visit(entry.resolve())
    return order, seen


def bundle() -> str:
    order, info = collect(ENTRY)
    parts = []
    for p in order:
        imports, body, exports = info[p]
        lines = [f"// ── {p.relative_to(ROOT).as_posix()}"]
        lines.append(f"const {mod_id(p)} = (() => {{")
        for names, dep in imports:
            lines.append(f"  const {{ {', '.join(names)} }} = {mod_id(dep)};")
        lines.append(body)
        lines.append(f"  return {{ {', '.join(exports)} }};")
        lines.append("})();")
        parts.append("\n".join(lines))
    return "'use strict';\n" + "\n\n".join(parts)


def safe_inline(text: str) -> str:
    return text.replace("</script", "<\\/script").replace("<!--", "<\\!--")


def inline_assets() -> dict:
    """assets/manifest.json의 그림을 data URI로, 효과음 정의를 JSON으로 넣는다 (FR-42/45: 단일 파일 오프라인)."""
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    art = {}
    for kind in ("characters", "companies", "rewards", "eras", "branding"):
        art[kind] = {}
        for cid, rel in manifest.get(kind, {}).items():
            if rel.endswith(".svg"):
                svg = (ROOT / rel).read_text(encoding="utf-8")
                art[kind][cid] = "data:image/svg+xml," + urllib.parse.quote(svg, safe=" ,;:=/()'<>.-_!*")
            else:  # 일러스트(WebP): base64 data URI
                mime = {".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg"}[Path(rel).suffix]
                art[kind][cid] = f"data:{mime};base64," + base64.b64encode((ROOT / rel).read_bytes()).decode("ascii")
    cues = json.loads((ROOT / manifest["audio"]["cues"]).read_text(encoding="utf-8"))
    return {"art": art, "audio": cues}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(ROOT / "dist" / "INFLATION.html"))
    args = ap.parse_args()
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))  # 유효성 확인
    js = bundle()
    css = CSS.read_text(encoding="utf-8")
    html = f"""<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>INFLATION — The Evolution of Capital</title>
<link rel="icon" href="data:,">
<style>
{css}
</style>
</head>
<body>
<div id="app"></div>
<script type="application/json" id="catalog-data">{safe_inline(json.dumps(catalog, ensure_ascii=False))}</script>
<script type="application/json" id="asset-data">{safe_inline(json.dumps(inline_assets(), ensure_ascii=False))}</script>
<script>
{safe_inline(js)}
</script>
</body>
</html>
"""
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(html, encoding="utf-8")
    print(f"built {out.relative_to(ROOT) if out.is_relative_to(ROOT) else out} ({len(html.encode('utf-8')) // 1024} KiB)")


if __name__ == "__main__":
    main()
