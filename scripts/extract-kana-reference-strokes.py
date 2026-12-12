#!/usr/bin/env python3
"""Regenerate src/domain/kana-reference-strokes.ts, the kana median centerlines.

Source: animCJK's Japanese kana SVGs, `svgsJaKana/<codepoint>.svg` (one per
kana), read from the GitHub tarball of the pinned commit ANIMCJK_SHA so a
re-run reproduces the shipped data. Each SVG carries its own header:
copyright FM-SH, LGPL-3.0-or-later. The script refuses an SVG whose header
says otherwise. LGPLv3 section 2 lets us convey the derived file under
GPL-3.0-only, the project's licence, so the generated header says so. The
output holds only median centerlines, not SVG outlines or font-derived
glyph shapes.

Do not swap in other data, however convenient:
  - KanjiVG stroke data is CC BY-SA 3.0, which issue #87 rules out.
  - animCJK's `graphicsJaKana.txt` has the same medians, but its
    licences/COPYING.txt puts "graphics" text files under the Arphic Public
    License, which the FSF lists as GPL-incompatible. Its LGPL option names
    only the SVG files. See docs/adr/0005-project-licensed-under-gpl.md.

Pen strokes, not SVG paths: animCJK splits a stroke that overlaps itself
(あ, ぬ, ...) into pieces whose clip ids share the stroke number (`c3a`,
`c3b`). The `a` piece's median is already the whole pen stroke, and the
others repeat it with their first points pushed off-canvas, so the output
keeps one median per stroke number: the first piece's.

Coordinates are the SVG's own: y-down in a 1024 viewBox, divided by 1024,
which is the same orientation as the app's ink (`src/domain/ink.ts`).
(graphicsJaKana.txt is in makemeahanzi space, y' = 900 - y; never mix them.)

Needs network and a python3 (stdlib only); run via `mise run gen-kana-strokes`.
"""
import re
import tarfile
import urllib.request

ANIMCJK_SHA = "5bcfadee2ecdea8f87bea22fef6985017b116191"
REPO_URL = "https://github.com/parsimonhi/animCJK"
TARBALL_URL = f"https://codeload.github.com/parsimonhi/animCJK/tar.gz/{ANIMCJK_SHA}"
FOLDER = "svgsJaKana"
OUT_PATH = "src/domain/kana-reference-strokes.ts"

BASE = "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんがぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ"
KATAKANA = "アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲンガギグゲゴザジズゼゾダヂヅデドバビブベボパピプペポ"
SUFFIXES = "ゃゅょャュョ"
YOON_ROWS = "きしちにひみりぎじびぴキシチニヒミリギジビピ"
# The output is keyed by single character: the app composes a yoon's
# reference from its two characters at runtime (`src/domain/stroke-order.ts`),
# so covering every yoon row and every small suffix covers every yoon.
TARGETS = set(BASE + KATAKANA + SUFFIXES + YOON_ROWS)

MEDIAN = re.compile(r'<path\b[^>]*\bclip-path="url\(#z\d+c(\d+)([a-z]?)\)"[^>]*\bd="([^"]+)"')
POINT = re.compile(r"(-?\d+(?:\.\d+)?)[ ,](-?\d+(?:\.\d+)?)")
COPYRIGHT = re.compile(r"AnimCJK (\d{4})-(\d{4}) Copyright ([^,]+),")
LGPL3_OR_LATER = re.compile(
    r"GNU\s+Lesser\s+General\s+Public\s+License.*?version\s+3\s+of\s+the\s+license,\s+or\s+\(at\s+your\s+option\)\s+any\s+later\s+version",
    re.S | re.I,
)


def pen_stroke_medians(svg: str) -> list[list[list[float]]]:
    """One median per pen stroke, in stroke order, normalized to 0..1."""
    by_stroke: dict[int, list[list[float]]] = {}
    for number, piece, d in MEDIAN.findall(svg):
        if piece not in ("", "a"):
            continue  # a later piece of a split stroke
        stroke = int(number)
        if stroke in by_stroke:
            raise ValueError(f"stroke {stroke} appears twice")
        by_stroke[stroke] = [[round(float(x) / 1024, 6), round(float(y) / 1024, 6)] for x, y in POINT.findall(d)]
    if sorted(by_stroke) != list(range(1, len(by_stroke) + 1)):
        raise ValueError(f"non-contiguous stroke numbers: {sorted(by_stroke)}")
    return [by_stroke[stroke] for stroke in sorted(by_stroke)]


def svg_licence(character: str, svg: str) -> tuple[str, str]:
    """The (years, holder) of an SVG whose header grants LGPL-3.0-or-later."""
    header = svg.split("-->", 1)[0]
    copyright = COPYRIGHT.search(header)
    if not copyright or not LGPL3_OR_LATER.search(header):
        raise SystemExit(f"{character}: SVG header no longer grants LGPL-3.0-or-later; re-check the licence")
    return f"{copyright[1]}–{copyright[2]}", copyright[3].strip()


def fetch_kana_svgs() -> dict[str, str]:
    """Stream the pinned tarball, keeping only the target kana SVGs."""
    wanted = {f"{ord(character)}.svg": character for character in TARGETS}
    svgs: dict[str, str] = {}
    with urllib.request.urlopen(TARBALL_URL, timeout=120) as response:
        with tarfile.open(fileobj=response, mode="r|gz") as archive:
            for member in archive:
                parts = member.name.split("/")
                if len(parts) == 3 and parts[1] == FOLDER and parts[2] in wanted and member.isfile():
                    data = archive.extractfile(member)
                    assert data is not None
                    svgs[wanted[parts[2]]] = data.read().decode("utf-8")
    return svgs


def render(references: dict[str, list[list[list[float]]]], years: str, holder: str) -> str:
    tree = f"{REPO_URL}/tree/{ANIMCJK_SHA}/{FOLDER}"
    copying = f"{REPO_URL}/blob/{ANIMCJK_SHA}/licenses/COPYING.txt"
    lines = [
        "// GENERATED by scripts/extract-kana-reference-strokes.py",
        "// (`mise run gen-kana-strokes`) -- never edit by hand; regenerate instead.",
        "//",
        "// Source and licence:",
        f"// - animCJK ({REPO_URL}): the median centerline of each pen",
        f"//   stroke in each kana SVG of folder {FOLDER}/ at the pinned commit",
        f"//   {tree}",
        f"// - © {years} {holder}, LGPL-3.0-or-later, as each SVG's own header states;",
        "//   animCJK's licence terms:",
        f"//   {copying}",
        "// - This derived file is distributed under GPL-3.0-only, as",
        "//   LGPL-3.0-or-later permits.",
        "// - Never regenerate from animCJK's graphicsJaKana.txt (Arphic Public",
        "//   License, GPL-incompatible) or KanjiVG (CC BY-SA 3.0): see the",
        "//   generator's docstring and docs/adr/0005-project-licensed-under-gpl.md.",
        "//",
        "// Coordinates: x right, y down, 0..1 across the kana's square (the SVG's",
        "// 1024 viewBox divided by 1024), the same orientation as src/domain/ink.ts.",
        "",
        "export type ReferencePoint = readonly [number, number];",
        "export type ReferenceStroke = readonly ReferencePoint[];",
        "/** Kana -> its pen strokes in stroke order -> each stroke's median. */",
        "export type KanaReferences = Readonly<Record<string, readonly ReferenceStroke[]>>;",
        "",
        "// Each kana goes through this function so its strokes are typed and frozen",
        "// all the way down, like KANJI_CARDS: shared module state that no caller",
        "// may corrupt (docs/agents/coding-standards.md rule 6).",
        "function kana(strokes: [number, number][][]): readonly ReferenceStroke[] {",
        "  return Object.freeze(strokes.map((stroke) =>",
        "    Object.freeze(stroke.map((point) => Object.freeze(point) as ReferencePoint))));",
        "}",
        "",
        "export const KANA_REFERENCE_STROKES: KanaReferences = Object.freeze({",
    ]
    for character in sorted(references):
        strokes = ",".join(
            "[" + ",".join(f"[{x!r},{y!r}]" for x, y in stroke) + "]"
            for stroke in references[character]
        )
        lines.append(f"  '{character}': kana([{strokes}]),")
    lines.append("});")
    return "\n".join(lines) + "\n"


def main() -> None:
    svgs = fetch_kana_svgs()
    missing = TARGETS - svgs.keys()
    if missing:
        raise SystemExit(f"missing kana SVGs for: {''.join(sorted(missing))}")
    licences = {svg_licence(character, svg) for character, svg in svgs.items()}
    if len(licences) != 1:
        raise SystemExit(f"kana SVGs disagree on their copyright: {sorted(licences)}")
    (years, holder), = licences
    references = {character: pen_stroke_medians(svg) for character, svg in svgs.items()}
    empty = [character for character, medians in references.items() if not medians]
    if empty:
        raise SystemExit(f"no median centerlines for: {''.join(sorted(empty))}")
    with open(OUT_PATH, "w", encoding="utf-8") as out:
        out.write(render(references, years, holder))
    print(f"wrote {len(references)} kana to {OUT_PATH} from animCJK@{ANIMCJK_SHA[:7]}")


if __name__ == "__main__":
    main()
