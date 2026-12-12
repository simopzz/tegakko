# Project materials use GPL-3.0-only

Tegakko's original code, documentation and artwork are licensed under GPL-3.0-only so people can reuse and redistribute the project while distributed modifications remain open under the same terms. The license permits charging for copies; the project name and branding are not licensed for use as another project's identity, and third-party materials retain their own licenses.

Two third-party materials are bundled, and GPL-3.0-only is a version both can be conveyed under:

- **The kanji catalog** (`src/domain/kanji.ts`) adapts KANJIDIC2, CC BY-SA 4.0. Creative Commons recognizes GPLv3, and only version 3, as compatible with an adaptation of BY-SA 4.0 data; that is why the project is "-only", not "-or-later".
- **The kana stroke-order references** (`src/domain/kana-reference-strokes.ts`) are median centerlines extracted from animCJK's kana SVG files (`svgsJaKana/`), LGPL-3.0-or-later, © 2016–2026 FM-SH. LGPLv3 §2(b) lets the derived file be conveyed under GPL-3.0-only.

The kana references are deliberately *not* read from animCJK's `graphicsJaKana.txt`, though it holds the same medians in a handier form. animCJK's `licenses/COPYING.txt` puts text files prefixed "graphics" under the Arphic Public License, and its LGPL option names only the SVG files. The FSF lists the APL as incompatible with the GPL, so bundling that file would conflict with this licence. Switching the generator to the graphics file would look like a simplification and is not one. KanjiVG's stroke data is ruled out for the same reason: it is CC BY-SA 3.0, which has no GPL compatibility path. The evidence is in [the licence research](../research/license-options.md).
