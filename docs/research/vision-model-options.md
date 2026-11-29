# Vision model options for handwritten kana

**Checked:** 2026-11-29. This compares current official API model options from Anthropic, Google Gemini, and OpenAI for sending a rendered handwriting image and asking for a kana label. TypeSafe Jev is excluded as requested.

## Shortlist

The providers document general image understanding, not a handwriting-specific kana recognition guarantee. Treat these as candidates for a small benchmark using representative learner strokes, including visually confusable kana, varied stroke weight, and imperfect alignment. The model's ability to accept an image does not establish that its kana predictions are accurate enough for self-grading.

| Provider | Flagship candidate | Lower-cost candidate | Current official image input and pricing |
|---|---|---|---|
| Anthropic | `claude-opus-5-5` | `claude-haiku-5-5` | Anthropic says all current Claude models accept image input and support vision. Opus 5.5 is $4 input / $20 output per million tokens; Haiku 5.5 is $0.10 / $0.50 for prompts up to 100K tokens. Sonnet 5.5 is a middle option at $2 / $10. The model overview gives retirement no earlier than Sep 22, 2027 for Opus and Oct 7, 2027 for Haiku. [Models overview](https://platform.claude.com/docs/en/models/overview), [pricing](https://platform.claude.com/docs/en/about-claude/pricing). |
| Google Gemini API | `gemini-4-hydrogen` | `gemini-3.1-flash-lite` | The model catalog lists image among Gemini 4 Hydrogen's input modalities and recommends it for new projects. Standard paid pricing is $1.50 input / $7.50 output per million tokens. Gemini 3.1 Flash-Lite is a stable catalog model with image input; standard paid pricing is $0.25 input / $1.50 output per million tokens. [Model catalog](https://aistudio.google.com/docs/models), [pricing](https://aistudio.google.com/docs/pricing#gemini-4-hydrogen), [Flash-Lite pricing](https://aistudio.google.com/docs/pricing#gemini-3.1-flash-lite). |
| OpenAI API | `gpt-6.2-astra` | `gpt-6-luna` | OpenAI says its latest models accept image input and are available through the Responses API. The catalog lists `gpt-6.2-astra` at $8 input / $40 output and `gpt-6-luna` at $0.10 input / $0.50 output per million tokens. The docs identify Luna for cost-sensitive, high-volume work. [Model catalog](https://developers.openai.com/api/docs/models), [pricing](https://platform.openai.com/pricing/). |

Prices are standard USD per million tokens for text and image input, plus text output, as published on the checked date. Image inputs consume model input tokens; actual per-request cost depends on the provider's image resizing/tokenization and the prompt/output length. Google offers a free tier for these model calls, but says free-tier content may be used to improve products; paid-tier content is not. For production or private learner handwriting, the free-tier data terms need attention. [Google pricing and tier terms](https://aistudio.google.com/docs/pricing).

## Image handling constraints that affect canvas submissions

- **Anthropic:** JPEG, PNG, GIF, and WebP are accepted; animations use only their first frame. Claude API images have a 10 MB base64-encoded per-image limit and 8,000 × 8,000 px dimension limit. Images are processed as 28 × 28 pixel patches, and model-specific resizing can downscale images. The current vision guide says Claude 4.7 and later support high-resolution images up to a 2,576 px long edge / 4,784 visual tokens. A tightly cropped, opaque canvas image should avoid unnecessary background pixels and image-token spend. [Vision guide](https://platform.claude.com/docs/en/build-with-claude/vision).
- **OpenAI:** PNG, JPEG, WebP, and non-animated GIF are accepted. Use `detail: "original"` for fine visual detail or OCR-like tasks when the chosen model supports it; the guide cautions that resizing and patch budgets still apply. Requests allow up to 512 MB total payload and 1,500 images, but lower model/detail-specific limits apply. [Images and vision guide](https://developers.openai.com/api/docs/guides/images-vision).
- **Gemini:** Images can be provided as inline base64 data or via the Files API; the official guide describes image understanding as supporting tasks including classification and visual question answering. [Image understanding guide](https://aistudio.google.com/docs/image-understanding).

OpenAI's vision guide also cautions that non-English text, including Japanese, may not perform optimally, and recommends enlarging tiny text. That caveat makes an actual kana-specific benchmark especially important. [Images and vision guide](https://developers.openai.com/api/docs/guides/images-vision).

## Practical notes for this app

- For a first accuracy comparison, test the lower-cost candidate from each provider against the same held-out set of actual learner canvas captures. Then test the higher-capability candidate only if the cheaper one misses the desired accuracy or useful feedback quality.
- Ask for a constrained response such as the single recognized kana plus an uncertainty/unclear result. This makes comparison easier, but does not make the model's recognition deterministic.
- These are hosted APIs: using them means sending each submitted image to an external provider. That is a product and privacy decision for a local-only app, separate from model capability. The Google free tier explicitly permits use of content to improve products; Google's paid tier explicitly does not. [Google pricing and tier terms](https://aistudio.google.com/docs/pricing).
- Availability and prices change. Re-check the provider model catalog and pricing before choosing a production model ID; use an explicit model ID/configuration rather than assuming that an unpinned alias has permanent behavior.
