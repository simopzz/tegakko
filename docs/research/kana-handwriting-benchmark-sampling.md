# Kana handwriting benchmark sampling plan

The December 1 export has 234 attempts: 208 self-graded Correct and 26 Missed. It contains at least one correct attempt for each of the 208 current cards, which gives broad target coverage. It is still one writer's single attempt per card, with too few misses to estimate false accepts reliably.

## First follow-up run

Use the balanced selector to diagnose the two models whose previous responses were all unparsed:

```sh
node --env-file=.env scripts/prototypes/kana-vision-benchmark.mjs \
  --input scripts/tegakko-export-2026-12-01-counterfactual-benchmark.json \
  --models gemini-4-hydrogen,gpt-6-luna \
  --balanced-limit 8
```

This selects four self-graded Correct and four self-graded Missed attempts, spread through the export order. It is a response-format diagnostic, not an accuracy estimate. Result files stay in `/tmp` with mode `0600`; they contain only bounded response excerpts and provider response metadata, never request payloads or credentials.

The December 2 diagnostic run confirmed why both models were unparsed: the 16-token caps were exhausted during reasoning (`MAX_TOKENS` for Gemini Hydrogen; `max_output_tokens` incomplete status for GPT Luna). The runner now uses Gemini Hydrogen's documented `low` thinking level with a larger output budget, and GPT Luna's documented `none` reasoning effort. On the same eight diagnostic samples, Gemini Hydrogen returned determinate labels for all eight and got 6/8 right; GPT Luna also returned all eight but got 4/8 right, accepting all four self-graded Missed attempts. These tiny results only confirm response handling and should not be used to rank accuracy.

The token behavior and supported reasoning controls are documented in the providers' [Gemini thinking guide](https://ai.google.dev/gemini-api/docs/thinking) and [GPT Luna model reference](https://developers.openai.com/api/docs/models/gpt-6-luna). Both guides explain that reasoning consumes output tokens; Gemini 4 Hydrogen supports `low`, and GPT Luna supports `none` reasoning effort.

## December 2 guided corpus

The tablet capture page produced 56 labeled samples across 14 high-confusion cards: 28 MATCH, 14 clear near-miss MISMATCH, and 14 UNCLEAR. These samples cover selected difficult cards, not the full kana inventory.

The first full run's 16-token caps truncated all 40 Opus outputs, all 50 Haiku outputs, and 10 GPT-6.2 Astra outputs. Those results are not comparable. The runner now gives Anthropic 1024 output tokens and runs GPT-6.2 Astra at `low` reasoning effort with a 1024-token output budget; an eight-sample diagnostic returned verdicts for all Opus and Astra samples and seven Haiku samples. The official [Anthropic Messages API reference](https://platform.claude.com/docs/en/api/messages) defines `max_tokens` as the response limit and reports `max_tokens` when that limit is reached. OpenAI documents that GPT-6.2 Astra supports `low` and rejects `none` reasoning effort in its [model guide](https://developers.openai.com/api/docs/models/gpt-6.2-astra) and [reasoning guide](https://developers.openai.com/api/docs/guides/reasoning).

After rerunning those models with corrected settings, the directly comparable results were:

| Model | Direct accuracy | Coverage |
| --- | ---: | ---: |
| Claude Opus 5.5 | 83.7% | 87.5% |
| Claude Haiku 5.5 | 65.3% | 87.5% |
| Gemini 4 Hydrogen | 79.2% | 94.6% |
| Gemini 3.1 Flash-Lite | 53.6% | 100.0% |
| GPT-6.2 Astra | 77.8% | 96.4% |
| GPT-6 Luna | 50.0% | 100.0% |
| Jev latest | 23.2% | 100.0% |

On the clear labels alone, Gemini 4 Hydrogen and GPT-6.2 Astra accepted all 28 matches and rejected all 14 near misses. Their difference was on UNCLEAR: Hydrogen returned UNCLEAR for 3/14 and MISMATCH for the rest; Astra returned UNCLEAR for 2/14 and MISMATCH for the rest. The other models returned UNCLEAR for at most 6/14 ambiguous samples. Direct accuracy counts only determinate MATCH/MISMATCH outputs, so compare it with coverage and class-specific counts. These results still come from one writer on one tablet and a selected subset of 14 cards.

The runner estimated about $0.81 for the corrected/full result sets used in this comparison. Including the earlier truncated run and the small diagnostics, its estimates total about $1.43; provider billing can differ from runner estimates. Exports and raw results remain local and out of Git.

## Expand the handwriting examples

For a fuller personal-use evaluation, collect across separate practice sessions so the samples vary naturally in size, position, speed, pressure, and fatigue. Keep the same writer and input device if the intended use is only your own practice; add devices or writers only if those are part of the intended use.

A practical per-card target is five attempts: three clear matches, one clear different-kana near miss, and one blank, partial, or genuinely ambiguous attempt. The current export already supplies one match per card, so this means four more attempts for each card, or 832 additional attempts across 208 cards. If that is too much upfront, first add samples for the kana pairs that the current models confuse, then expand to all cards before making broad per-card claims.

Do not treat every self-grade Missed as a clear MISMATCH. Review those attempts and label ambiguous or incomplete writing UNCLEAR. The optional labels sidecar is a JSON object keyed by exported attempt ID; omitted IDs continue to use selfGrade as MATCH/MISMATCH:

```json
{
  "attempt-id-for-clear-near-miss": "MISMATCH",
  "attempt-id-for-partial-writing": "UNCLEAR"
}
```

Pass it with `--labels labels.json`. For any label file, use only `MATCH`, `MISMATCH`, or `UNCLEAR`. Keep both the export and labels file local and out of Git.

## Read the results

Compare MATCH, MISMATCH, and UNCLEAR reference labels separately. The runner reports the model's output counts for each reference class, including UNPARSED and API failures. Pay particular attention to false accepts (reference MISMATCH, model MATCH), false rejects (reference MATCH, model MISMATCH), and whether the model returns UNCLEAR for genuinely ambiguous writing. Overall direct accuracy alone hides those tradeoffs and can look high when a model abstains often.

The benchmark sends each attempt independently; it does not train a model on the corpus. Repeated examples measure how consistently a model handles different writing of a target. A result from one writer cannot establish performance for other writers.
