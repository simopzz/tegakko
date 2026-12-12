<h1 align="center">
  <img src="assets/banner.png" alt="てがっこ TEGAKKO" width="100%">
</h1>

*Tegakko* is a quiet Japanese handwriting-recall practice app. It prompts you with a kana, you write it from memory with a pen, then judge your own attempt. Characters you miss come round more often.

Created by [Simone Pedrazzi](https://simopzz.com/).

## Idea

- **Recall, then write.** Prompts give kana in romaji and identify the script; there is no tracing guide or answer shown under your ink.
- **You stay in control of the grade.** Self-grade every attempt, or optionally check kana online and accept or override its suggestion. Kanji remain self-graded; local stroke-order hints are advisory.
- **Weak spots shape the next session.** Recent misses pull cards into the sample more often; there are no due dates or spaced-repetition schedule.
- **A notebook, not a habit tracker.** Sessions end in a plain summary, with history to see how practice is going.
- **Your progress stays on your device.** There are no accounts or sync. Optional online kana checks send only the target kana and rendered ink to the grading service. Export and import are available in Settings.

The interface and interaction choices are in [docs/design.md](docs/design.md); terminology is in [GLOSSARY.md](GLOSSARY.md), and decisions are in [docs/adr](docs/adr).

## Status

The app is a local-first PWA for handwriting practice, with scope selection, drill, summary, history and settings screens. It is designed for a portrait Chromium-based Android tablet with a stylus and works offline after installation; online grading falls back to manual self-grading when unavailable. The app is built for Cloudflare Workers; the configured deployment uses a `*.workers.dev` origin.

## Stack

TypeScript, Svelte 5 and Vite, with IndexedDB via [idb](https://github.com/jakearchibald/idb). The PWA is hosted on Cloudflare Workers.

Kanji readings and meanings are adapted from KANJIDIC2 (© James William Breen and EDRDG, CC BY-SA 4.0). JLPT levels use Jonathan Waller's lists (CC BY), via the [JLPT Vocabulary mirror](https://github.com/Bluskyo/JLPT_Vocabulary). Kana stroke-order references are median centerlines extracted from [animCJK](https://github.com/parsimonhi/animCJK)'s kana SVG files (© 2016–2026 FM-SH, LGPL-3.0-or-later). Full acknowledgments and license links are available in the app under Settings → Sources.

## Running it

Tools are managed with [mise](https://mise.jdx.dev).

```sh
mise install
mise run install
mise run dev           # serves the app locally
```

Other tasks: `mise run check` runs lint, typecheck and tests; `mise run build` builds the PWA into `.cloudflare/output/`.

Online grading is off by default. A deployment that enables it needs the `ANTHROPIC_API_KEY` and `RATE_LIMIT_HMAC_KEY` Worker secrets; the client never receives either secret. Set them on the deployed Worker with `npx cf workers secrets update`, and for local dev in an untracked `.dev.vars` file.

## License

Original project materials, including source code, documentation and artwork, are © 2026 Simone Pedrazzi and licensed under the GNU General Public License, version 3 only. See [LICENSE](LICENSE). Third-party materials retain their own licenses. The license does not grant permission to use the Tegakko name or branding as someone else's identity.
