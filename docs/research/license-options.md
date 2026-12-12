# License options for tegakko

## Context

Tegakko is a small, single-user Japanese handwriting-practice PWA, intended for a portfolio website. The owner wants others to reuse it and keep distributed modifications open, and accepts that people may charge for copies if they share the source under the same terms. A recognized open source license permits commercial use and forbids restrictions on commercial fields of use. [Open Source Definition](https://opensource.org/osd) · [OSI FAQ](https://opensource.org/faq)

## Options

| License | Reuse and commercial charging | Source-sharing conditions | Fit here |
| --- | --- | --- | --- |
| **MIT** | Anyone may use, modify, distribute, sublicense, and sell copies or substantial portions. | Keep the copyright and permission notice with copies or substantial portions. It does not require publishing derivative source. | Best only if broad reuse, including closed commercial reuse, is acceptable. A business could incorporate it into a closed product. [MIT text](https://opensource.org/license/mit) |
| **Apache-2.0** | Permits use, modification, redistribution, sublicensing, and sale, including commercially. | Provide the license, mark modified files, preserve applicable notices, and carry forward any required `NOTICE` attributions. Also includes an express contributor patent license and a patent-litigation termination provision. | A good alternative if the explicit patent grant is a priority; its additional notice requirements are probably unnecessary for this small app. [Apache-2.0 text](https://apache.org/licenses/LICENSE-2.0.html) |
| **GPL-3.0-only** | People may charge for copies and related services. | When distributing a covered modified version, provide its corresponding source under GPL terms and preserve recipients’ redistribution rights. GPL does not generally require publishing private modifications or server-side changes merely because they are used internally. A web PWA also delivers client-side program copies to users, so distributing its built code has source and license obligations. | **Chosen.** Share-alike matches the owner's goal, and GPLv3 is the version Creative Commons recognizes as compatible with the CC BY-SA 4.0-derived catalog. [GNU GPL FAQ](https://www.gnu.org/licenses/gpl-faq.html) |
| **AGPL-3.0** | Like GPL, commercial charging is allowed. | GPL-style distribution conditions, plus users interacting remotely over a network with a modified covered program must be offered that version’s source. GNU explicitly describes interactive web applications as within this network-use case. | Consider only if the owner wants to require source availability for modified hosted versions. This is a stronger condition than the stated broad-reuse goal. [AGPL text](https://www.gnu.org/licenses/agpl-3.0.html) · [GNU guidance on applying licenses](https://www.gnu.org/licenses/gpl-howto.html) |

## Recommendation

The selected license is **GPL-3.0-only**: it allows reuse and commercial charging while requiring distributed modified versions to remain under GPLv3 with corresponding source. A portfolio website itself does not require an open source license. If preventing a hosted modified version from withholding its source were central, AGPL-3.0 would add a network-use source offer, while still permitting commercial charging.

Apache-2.0 is also permissive and commercially usable, but its patent terms and distribution notices add conditions without an apparent need in this project. MIT does not grant trademark rights, require attribution in a portfolio credit, or prevent someone from charging for a copy; its notice condition and warranty disclaimer are the relevant practical points. [MIT text](https://opensource.org/license/mit)

## Caveats

- A license applies only to material the owner has the right to license. Check third-party fonts, kana or other datasets, icons, and dependencies separately; their licenses may impose their own terms.
- Decide whether the license covers only source code or also documentation, artwork, and other assets. A root `LICENSE` file should state the copyright holder and year and make the covered material clear.
- This is a practical comparison, not jurisdiction-specific legal advice. GNU’s license guidance emphasizes including an explicit notice that identifies the license and the covered program; a license file on its own can leave ambiguity about what it covers. [GNU: How to use GNU licenses](https://www.gnu.org/licenses/gpl-howto.html) · [GNU GPL FAQ](https://www.gnu.org/licenses/gpl-faq.html)

## Compatibility check for the kanji catalog and GPL-3.0-only

The committed catalog and its generator explicitly state that the generated meanings/readings catalog is derived from KANJIDIC2 under **CC BY-SA 4.0**; the JLPT level/order list is separately attributed as **CC BY**. [Generator source](../../scripts/gen-kanji.py) · [Generated catalog header](../../src/domain/kanji.ts)

GNU and Creative Commons both identify a narrow, one-way compatibility path for adaptations of **CC BY-SA 4.0**: the adapter may license its contributions under **GPL version 3**. This does not authorize GPL-3.0-or-later as an unrestricted choice of any future GPL version. GNU explicitly says that an adapted BY-SA work cannot be licensed “GPL version 3, or ... any later version” on this compatibility basis. [CC’s compatible-license list](https://creativecommons.org/compatible-licenses/) · [GNU license list](https://www.gnu.org/licenses/license-list.html#ccbysa)

The JLPT list is identified by Jonathan Waller as Creative Commons “BY,” but his sharing page does not state a version. Do not label it CC BY 4.0 without further evidence. Preserve the required attribution; the license-version limitation described above is specifically confirmed for KANJIDIC2's CC BY-SA 4.0 data. [Waller's sharing terms](https://www.tanos.co.uk/jlpt/sharing/) · [GNU license list](https://www.gnu.org/licenses/license-list.html#ccby)

GNU describes two ways to address the BY-SA issue:

1. License the combined work under **GPL-3.0-only**. This is the simplest clear compatibility route, but changes the confirmed “or later” choice.
2. Keep GPL-3.0-or-later for the project while explicitly naming **Creative Commons as the GPL version proxy** for the BY-SA-derived combined work. GNU says GPLv3 section 14 permits this, and CC’s compatibility page describes its future-version approval role. Until CC declares a later GPL version compatible, GPLv3 is the available compatible version for the derived material. The relevant notices need to state the proxy arrangement; a bare GPL-3.0-or-later label does not express it. [GNU compatibility guidance](https://www.gnu.org/licenses/license-compatibility.en.html) · [GPLv3 §14](https://www.gnu.org/licenses/gpl-3.0.en.html) · [CC compatibility considerations](https://wiki.creativecommons.org/wiki/ShareAlike_compatibility%3A_GPLv3)

**Decision:** the owner chose GPL-3.0-only for the combined project, avoiding the additional GPLv3 §14 proxy arrangement. The app now includes a dedicated Sources screen reachable from Settings with EDRDG/KANJIDIC2 and JLPT-list credits and license links. The catalog generator and generated header retain the upstream attribution and state the GPLv3 compatibility choice. This is a compatibility assessment, not legal advice.

EDRDG's own terms require acknowledgment of KANJIDIC2 and its source in documentation and, for smartphone and tablet apps, on a separate screen reached from a menu. The in-app Sources screen and README now provide that acknowledgment and links to the source and license terms. [EDRDG license statement](https://www.edrdg.org/edrdg/licence.html)

## Compatibility check for the kana reference

The kana stroke-order reference (`src/domain/kana-reference-strokes.ts`) is derived from [animCJK](https://github.com/parsimonhi/animCJK). animCJK ships its kana medians in two forms, under different licences.

animCJK's [`licenses/COPYING.txt`](https://github.com/parsimonhi/animCJK/blob/5bcfadee2ecdea8f87bea22fef6985017b116191/licenses/COPYING.txt) says that "text files prefixed by 'graphics' and SVG files of AnimCJK project representing a character" may be redistributed "under the terms of the Arphic Public License", and that "all other files (and at your option SVG files of AnimCJK project representing Kana, Bopomofo or strokes)" may be redistributed under the GNU LGPL, "either version 3 of the license, or (at your option) any later version". The "at your option" LGPL clause names only *SVG files*, so it does not reach `graphicsJaKana.txt`: that file is Arphic Public License only.

The FSF's [license list](https://www.gnu.org/licenses/license-list.html#Arphic) describes the Arphic Public License as "a copyleft free software license, incompatible with the GPL". The reference is imported into the GPL-3.0-only bundle, so taking the medians from `graphicsJaKana.txt` would be a licence conflict, not just an attribution duty.

Each kana SVG in [`svgsJaKana/`](https://github.com/parsimonhi/animCJK/tree/5bcfadee2ecdea8f87bea22fef6985017b116191/svgsJaKana) carries its own header: "AnimCJK 2016-2026 Copyright FM-SH … under the terms of the GNU Lesser General Public License … either version 3 of the license, or (at your option) any later version". The SVGs contain the median centerlines as the `clip-path` `<path d=…>` elements. LGPLv3 section 2 lets a modified copy of the library be conveyed under the plain GNU GPL, so the extracted reference is distributed under GPL-3.0-only, whose text is already in `LICENSE`. No APL material is distributed, so no APL copy ships.

KanjiVG's stroke data, the other common source, is CC BY-SA 3.0. Creative Commons lists no GPL compatibility for BY-SA 3.0 (only 4.0 has the GPLv3 path described above), and issue #87 rules it out.

**Decision:** the generator (`scripts/extract-kana-reference-strokes.py`) reads only the kana SVGs, from the tarball of a pinned animCJK commit, and refuses an SVG whose header no longer grants LGPL-3.0-or-later. The generated file's header, the in-app Sources screen and the README credit animCJK and © 2016–2026 FM-SH. [ADR-0005](../adr/0005-project-licensed-under-gpl.md) records why the graphics file is avoided. This is a compatibility assessment, not legal advice.
