#!/usr/bin/env python3
"""Extract app kana median centerlines from animCJK's Japanese kana SVGs.

Source: https://github.com/parsimonhi/animCJK/tree/<ANIMCJK_SHA>/svgsJaKana
(one `<codepoint>.svg` per kana), downloaded at a pinned commit so a re-run
reproduces the shipped data. The kana SVGs are LGPL-3.0-or-later; this
generated file contains only median centerlines, not SVG outlines or
font-derived glyph shapes. Do not substitute KanjiVG data.

Pen strokes, not SVG paths: animCJK splits a stroke that overlaps itself
(あ, ぬ, ...) into pieces whose clip ids share the stroke number (`c3a`,
`c3b`). The `a` piece's median is already the whole pen stroke, and the
others repeat it with their first points pushed off-canvas, so the output
keeps one median per stroke number: the first piece's.

Coordinates are the SVG's own: y-down in a 1024 viewBox, divided by 1024,
which is the same orientation as the app's ink (`src/domain/ink.ts`).
"""
import json
import re
import sys
import urllib.request
from pathlib import Path

ANIMCJK_SHA = "5bcfadee2ecdea8f87bea22fef6985017b116191"
SVG_URL = "https://raw.githubusercontent.com/parsimonhi/animCJK/{sha}/svgsJaKana/{codepoint}.svg"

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


def fetch(character: str) -> str:
    url = SVG_URL.format(sha=ANIMCJK_SHA, codepoint=ord(character))
    with urllib.request.urlopen(url, timeout=30) as response:
        return response.read().decode("utf-8")


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit("usage: extract-kana-reference-strokes.py output.json")
    output = Path(sys.argv[1])
    extracted = {}
    for character in sorted(TARGETS):
        medians = pen_stroke_medians(fetch(character))
        if medians:
            extracted[character] = medians
    missing = TARGETS - extracted.keys()
    if missing:
        raise SystemExit(f"missing median centerlines for: {''.join(sorted(missing))}")
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(extracted, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
