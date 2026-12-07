#!/usr/bin/env python3
"""Extract app kana median centerlines from animCJK graphicsJaKana.txt.

Source file: https://github.com/parsimonhi/animCJK/blob/master/svgsJaKana/graphicsJaKana.txt
The kana SVGs are LGPL; this generated file contains only median centerlines,
not SVG paths or font-derived glyph outlines. Do not substitute KanjiVG data.
"""
import json
import sys
from pathlib import Path

BASE = "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんがぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ"
KATAKANA = "アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲンガギグゲゴザジズゼゾダヂヅデドバビブベボパピプペポ"
SUFFIXES = "ゃゅょャュョ"
YOON_ROWS = "きしちにひみりぎじびぴキシチニヒミリギジビピ"
TARGETS = set(BASE + KATAKANA + SUFFIXES + "".join(a + b for a in YOON_ROWS for b in SUFFIXES))


def main() -> None:
    if len(sys.argv) != 3:
        raise SystemExit("usage: extract-kana-reference-strokes.py graphicsJaKana.txt output.json")
    source, output = map(Path, sys.argv[1:])
    extracted = {}
    with source.open(encoding="utf-8") as file:
        for line in file:
            record = json.loads(line)
            character = record["character"]
            medians = record.get("medians")
            if character in TARGETS and medians:
                extracted[character] = [
                    [[round(x / 1024, 6), round(y / 1024, 6)] for x, y in path]
                    for path in medians
                ]
    missing = TARGETS - extracted.keys()
    if missing:
        raise SystemExit(f"missing median centerlines for: {''.join(sorted(missing))}")
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(extracted, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
