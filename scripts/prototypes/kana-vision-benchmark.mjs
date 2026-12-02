#!/usr/bin/env node

// Throwaway POC for issue #82. Reads the app's progress export, renders only
// the selected attempt's ink to a PNG, and compares hosted vision models.
// The export itself and API keys stay local; only the target grapheme and
// rendered ink image are sent to a provider when the runner is executed.

import { readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';

const COLORS = {
  ink: '#25231F',
  guide: '#C9D6BF',
  canvas: '#FFFAF1',
};

const WIDTH_PRESETS = {
  subtle: { min: 2, max: 5 },
  expressive: { min: 1.5, max: 9 },
  calligraphy: { min: 0.75, max: 18 },
};

const MODELS = [
  { provider: 'anthropic', tier: 'flagship', env: 'ANTHROPIC_API_KEY', modelEnv: 'ANTHROPIC_FLAGSHIP_MODEL', model: 'claude-opus-5-5', inputPrice: 4, outputPrice: 20 },
  { provider: 'anthropic', tier: 'economy', env: 'ANTHROPIC_API_KEY', modelEnv: 'ANTHROPIC_ECONOMY_MODEL', model: 'claude-haiku-5-5', inputPrice: 0.1, outputPrice: 0.5 },
  { provider: 'gemini', tier: 'flagship', env: 'GEMINI_API_KEY', modelEnv: 'GEMINI_FLAGSHIP_MODEL', model: 'gemini-4-hydrogen', inputPrice: 1.5, outputPrice: 7.5 },
  { provider: 'gemini', tier: 'economy', env: 'GEMINI_API_KEY', modelEnv: 'GEMINI_ECONOMY_MODEL', model: 'gemini-3.1-flash-lite', inputPrice: 0.25, outputPrice: 1.5 },
  { provider: 'openai', tier: 'flagship', env: 'OPENAI_API_KEY', modelEnv: 'OPENAI_FLAGSHIP_MODEL', model: 'gpt-6.2-astra', inputPrice: 8, outputPrice: 40 },
  { provider: 'openai', tier: 'economy', env: 'OPENAI_API_KEY', modelEnv: 'OPENAI_ECONOMY_MODEL', model: 'gpt-6-luna', inputPrice: 0.1, outputPrice: 0.5 },
  { provider: 'typesafe', tier: 'beta', env: 'TYPESAFE_API_KEY', modelEnv: 'TYPESAFE_MODEL', model: 'jev-latest' },
];

const PROMPT = (target, script) =>
  `You are checking one kana handwriting-practice attempt. The target is ${target} (${script}). ` +
  'Compare the ink in the image with that exact target. Judge grapheme identity only; ignore neatness and stroke order. ' +
  'Return exactly one token: MATCH if the ink clearly represents the target, MISMATCH if it clearly represents a different grapheme, ' +
  'or UNCLEAR if there is not enough legible ink or you are uncertain. Do not explain.';

function parseArgs(argv) {
  const args = { input: undefined, labels: undefined, limit: undefined, balancedLimit: undefined, models: undefined, output: undefined };
  for (let i = 0; i < argv.length; i += 1) {
    const name = argv[i];
    const value = argv[i + 1];
    if (name === '--help' || name === '-h') args.help = true;
    else if (name === '--input' && value) { args.input = value; i += 1; }
    else if (name === '--labels' && value) { args.labels = value; i += 1; }
    else if (name === '--limit' && value) { args.limit = Number(value); i += 1; }
    else if (name === '--balanced-limit' && value) { args.balancedLimit = Number(value); i += 1; }
    else if (name === '--models' && value) { args.models = value.split(',').map((model) => model.trim()).filter(Boolean); i += 1; }
    else if (name === '--output' && value) { args.output = value; i += 1; }
    else throw new Error(`Unknown or incomplete argument: ${name}`);
  }
  return args;
}

function usage() {
  return [
    'Usage: npm run benchmark:kana-vision -- --input <app-export.json> [--labels <attempt-labels.json>] [--limit 50 | --balanced-limit 8] [--models <id,id>] [--output <results.json>]',
    '',
    'Reads attempts with non-empty ink from a tegakko progress export. Set any provider keys locally:',
    '  ANTHROPIC_API_KEY, GEMINI_API_KEY, OPENAI_API_KEY, TYPESAFE_API_KEY',
    '',
    'Missing keys skip that provider. Optional model overrides:',
    '  ANTHROPIC_FLAGSHIP_MODEL, ANTHROPIC_ECONOMY_MODEL',
    '  GEMINI_FLAGSHIP_MODEL, GEMINI_ECONOMY_MODEL',
    '  OPENAI_FLAGSHIP_MODEL, OPENAI_ECONOMY_MODEL, TYPESAFE_MODEL',
    '',
    '--models accepts configured model IDs (after environment overrides). --balanced-limit selects equal Correct/Missed samples spread across the export order.',
    '--labels optionally maps attempt IDs to MATCH, MISMATCH, or UNCLEAR; otherwise selfGrade supplies MATCH/MISMATCH.',
    'Each provider receives the target grapheme and a rendered PNG of the attempt ink.',
  ].join('\n');
}

function targetFromCardId(cardId) {
  if (typeof cardId !== 'string') return undefined;
  const split = cardId.lastIndexOf(':');
  if (split < 1) return undefined;
  const grapheme = cardId.slice(0, split).normalize('NFC');
  const script = cardId.slice(split + 1);
  if (script !== 'hiragana' && script !== 'katakana') return undefined;
  if (Array.from(grapheme).length < 1 || Array.from(grapheme).length > 2) return undefined;
  return { grapheme, script };
}

function usableAttempts(envelope) {
  if (!Array.isArray(envelope?.attempts)) throw new Error('Input is not a tegakko progress export with an attempts array.');
  return envelope.attempts.flatMap((attempt, index) => {
    const target = targetFromCardId(attempt.cardId);
    if (!target || !Array.isArray(attempt.strokes) || attempt.strokes.length === 0) return [];
    if (attempt.selfGrade !== 'correct' && attempt.selfGrade !== 'incorrect') return [];
    return [{ index, attempt, target }];
  });
}

function escapeXml(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function renderSvg(sample) {
  const cellCount = Array.from(sample.target.grapheme).length;
  const cellSize = 320;
  const width = cellCount * cellSize;
  const guideLines = [];
  for (let cell = 0; cell < cellCount; cell += 1) {
    const midX = Math.round((cell + 0.5) * cellSize) + 0.5;
    guideLines.push(`<path d="M${midX} 0V${cellSize}"/>`);
  }
  for (let cell = 1; cell < cellCount; cell += 1) {
    const divider = Math.round(cell * cellSize) + 0.5;
    guideLines.push(`<path d="M${divider} 0V${cellSize}" stroke-dasharray="none"/>`);
  }
  guideLines.push(`<path d="M0 ${Math.round(cellSize / 2) + 0.5}H${width}"/>`);

  const strokes = sample.attempt.strokes.map((stroke) => {
    const preset = WIDTH_PRESETS[stroke.widthPreset];
    if (!preset || !Array.isArray(stroke.points) || stroke.points.length === 0) return '';
    const points = stroke.points;
    if (points.length === 1) {
      const point = points[0];
      if (!point || !point.every(Number.isFinite)) return '';
      const diameter = preset.min + point[2] * (preset.max - preset.min);
      return `<circle cx="${point[0] * width}" cy="${point[1] * cellSize}" r="${diameter / 2}" fill="${COLORS.ink}"/>`;
    }
    return points.slice(1).map((point, i) => {
      const previous = points[i];
      if (!previous || !point || ![...previous, ...point].every(Number.isFinite)) return '';
      const diameter = preset.min + point[2] * (preset.max - preset.min);
      return `<path d="M${previous[0] * width} ${previous[1] * cellSize}L${point[0] * width} ${point[1] * cellSize}" stroke="${COLORS.ink}" stroke-width="${diameter}" stroke-linecap="round" stroke-linejoin="round"/>`;
    }).join('');
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${cellSize}" viewBox="0 0 ${width} ${cellSize}"><rect width="100%" height="100%" fill="${COLORS.canvas}"/><g fill="none" stroke="${COLORS.guide}" stroke-width="1" stroke-dasharray="6 6">${guideLines.join('')}</g><g>${strokes}</g></svg>`;
}

async function imageFor(sample) {
  const count = Array.from(sample.target.grapheme).length;
  const width = count * 640;
  return sharp(Buffer.from(renderSvg(sample))).resize({ width, height: 640 }).png().toBuffer();
}

function resultText(payload, provider) {
  if (provider === 'anthropic') return payload.content?.find((block) => block.type === 'text')?.text ?? '';
  if (provider === 'gemini') return payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('') ?? '';
  if (provider === 'openai') return payload.output?.flatMap((item) => item.content ?? []).find((block) => block.type === 'output_text')?.text ?? '';
  return '';
}

function responseDiagnostics(payload, provider, text) {
  const excerpt = text.trim().slice(0, 240);
  if (provider === 'anthropic') {
    return { stopReason: payload.stop_reason ?? null, stopSequence: payload.stop_sequence ?? null, responseExcerpt: excerpt };
  }
  if (provider === 'gemini') {
    return {
      finishReason: payload.candidates?.[0]?.finishReason ?? null,
      blockReason: payload.promptFeedback?.blockReason ?? null,
      thoughtsTokenCount: payload.usageMetadata?.thoughtsTokenCount ?? null,
      responseExcerpt: excerpt,
    };
  }
  if (provider === 'openai') {
    const outputs = payload.output ?? [];
    return {
      responseStatus: payload.status ?? null,
      incompleteReason: payload.incomplete_details?.reason ?? null,
      reasoningTokens: payload.usage?.output_tokens_details?.reasoning_tokens ?? null,
      outputTypes: outputs.map((item) => item.type).filter(Boolean),
      refusalPresent: outputs.some((item) => item.content?.some((part) => part.type === 'refusal')),
      responseExcerpt: excerpt,
    };
  }
  return { answerChoice: payload.answers?.grade?.choice ?? null };
}

function parseVerdict(text) {
  const match = text.trim().match(/\b(MISMATCH|MATCH|UNCLEAR)\b/i);
  return match?.[1]?.toUpperCase() ?? 'UNPARSED';
}

function usageFor(payload, provider) {
  if (provider === 'anthropic') return { inputTokens: payload.usage?.input_tokens, outputTokens: payload.usage?.output_tokens };
  if (provider === 'gemini') return { inputTokens: payload.usageMetadata?.promptTokenCount, outputTokens: payload.usageMetadata?.candidatesTokenCount };
  if (provider === 'openai') return { inputTokens: payload.usage?.input_tokens, outputTokens: payload.usage?.output_tokens };
  if (provider === 'typesafe') return { inputTokens: payload.usage?.input_tokens, outputTokens: payload.usage?.output_tokens };
  return {};
}

async function postJson(url, headers, body) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = payload.error?.message ?? payload.error ?? payload.detail ?? `HTTP ${response.status}`;
    throw new Error(String(message).slice(0, 500));
  }
  return payload;
}

async function callModel(model, image, target) {
  const key = process.env[model.env];
  const modelId = process.env[model.modelEnv] || model.model;
  const base64 = image.toString('base64');
  const prompt = PROMPT(target.grapheme, target.script);
  const startedAt = performance.now();
  let payload;
  if (model.provider === 'anthropic') {
    payload = await postJson('https://api.anthropic.com/v1/messages', {
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
    }, {
      model: modelId,
      max_tokens: 1024,
      messages: [{ role: 'user', content: [
        { type: 'text', text: prompt },
        { type: 'image', source: { type: 'base64', media_type: 'image/png', data: base64 } },
      ] }],
    });
  } else if (model.provider === 'gemini') {
    payload = await postJson(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent`, {
      'x-goog-api-key': key,
    }, {
      contents: [{ role: 'user', parts: [
        { text: prompt },
        { inline_data: { mime_type: 'image/png', data: base64 } },
      ] }],
      generationConfig: {
        maxOutputTokens: 1024,
        temperature: 0,
        ...(modelId === 'gemini-4-hydrogen' ? { thinkingConfig: { thinkingLevel: 'LOW' } } : {}),
      },
    });
  } else if (model.provider === 'openai') {
    payload = await postJson('https://api.openai.com/v1/responses', {
      authorization: `Bearer ${key}`,
    }, {
      model: modelId,
      ...(modelId === 'gpt-6.2-astra' ? { reasoning: { effort: 'low' } } : {}),
      ...(modelId === 'gpt-6-luna' ? { reasoning: { effort: 'none' } } : {}),
      input: [{ role: 'user', content: [
        { type: 'input_text', text: prompt },
        { type: 'input_image', image_url: `data:image/png;base64,${base64}`, detail: 'high' },
      ] }],
      max_output_tokens: modelId === 'gpt-6-luna' ? 128 : 1024,
    });
  } else {
    const assetName = `kana-${crypto.randomUUID()}`;
    payload = await postJson('https://api.typesafe.ai/v1/systemone', {
      authorization: `Bearer ${key}`,
      'TypeSafe-Danger-Zone-Images': 'true',
    }, {
      model: modelId,
      state: { target: target.grapheme, script: target.script, attemptImage: assetName },
      assets: { [assetName]: { type: 'image', format: 'png', data_base64: base64 } },
      questions: {
        grade: {
          type: 'choice',
          instructions: `Does the ink in attemptImage clearly match the target ${target.grapheme} in ${target.script}? Judge grapheme identity only; ignore neatness and stroke order.`,
          criteria: {
            match: 'The ink clearly represents the exact target grapheme.',
            mismatch: 'The ink clearly represents a different grapheme.',
            unclear: 'The ink is blank, illegible, or too uncertain to judge.',
          },
        },
      },
    });
  }

  const elapsedMs = Math.round(performance.now() - startedAt);
  const text = resultText(payload, model.provider);
  const verdict = model.provider === 'typesafe'
    ? String(payload.answers?.grade?.choice ?? 'UNPARSED').toUpperCase()
    : parseVerdict(text);
  const usage = usageFor(payload, model.provider);
  const inputCostUsd = usage.inputTokens === undefined || model.inputPrice === undefined
    ? undefined
    : usage.inputTokens * model.inputPrice / 1_000_000;
  const outputCostUsd = usage.outputTokens === undefined || model.outputPrice === undefined
    ? undefined
    : usage.outputTokens * model.outputPrice / 1_000_000;
  return { verdict, elapsedMs, ...usage, inputCostUsd, outputCostUsd, diagnostics: responseDiagnostics(payload, model.provider, text) };
}

function expectedVerdict(selfGrade) {
  return selfGrade === 'correct' ? 'MATCH' : 'MISMATCH';
}

function tally(rows) {
  const active = rows.filter((row) => row.status === 'ok');
  const determinate = active.filter((row) => row.verdict === 'MATCH' || row.verdict === 'MISMATCH');
  const bySelfGrade = Object.fromEntries(['correct', 'incorrect'].map((grade) => {
    const graded = rows.filter((row) => row.selfGrade === grade);
    const gradeActive = graded.filter((row) => row.status === 'ok');
    const accepted = gradeActive.filter((row) => row.verdict === 'MATCH').length;
    const rejected = gradeActive.filter((row) => row.verdict === 'MISMATCH').length;
    const unclear = gradeActive.filter((row) => row.verdict === 'UNCLEAR').length;
    const unparsed = gradeActive.filter((row) => row.verdict === 'UNPARSED').length;
    return [grade, {
      samples: graded.length,
      accepted,
      rejected,
      unclear,
      unparsed,
      failed: graded.filter((row) => row.status === 'error').length,
      determinateCoverage: gradeActive.length === 0 ? null : (accepted + rejected) / gradeActive.length,
    }];
  }));
  const byReferenceVerdict = Object.fromEntries(['MATCH', 'MISMATCH', 'UNCLEAR'].map((expected) => {
    const expectedRows = rows.filter((row) => row.expected === expected);
    const expectedActive = expectedRows.filter((row) => row.status === 'ok');
    const outputCounts = Object.fromEntries(['MATCH', 'MISMATCH', 'UNCLEAR', 'UNPARSED'].map((verdict) => [
      verdict,
      expectedActive.filter((row) => row.verdict === verdict).length,
    ]));
    return [expected, {
      samples: expectedRows.length,
      outputCounts,
      failed: expectedRows.filter((row) => row.status === 'error').length,
      exactAccuracy: expectedActive.length === 0 ? null : outputCounts[expected] / expectedActive.length,
    }];
  }));
  return {
    calls: rows.length,
    succeeded: active.length,
    failed: rows.filter((row) => row.status === 'error').length,
    determinate: determinate.length,
    unclearOrUnparsed: active.length - determinate.length,
    verdictCounts: Object.fromEntries(['MATCH', 'MISMATCH', 'UNCLEAR', 'UNPARSED'].map((verdict) => [verdict, active.filter((row) => row.verdict === verdict).length])),
    correctOnDeterminate: determinate.filter((row) => row.verdict === row.expected).length,
    directAccuracy: determinate.length === 0 ? null : determinate.filter((row) => row.verdict === row.expected).length / determinate.length,
    coverage: active.length === 0 ? null : determinate.length / active.length,
    bySelfGrade,
    byReferenceVerdict,
    meanLatencyMs: active.length === 0 ? null : Math.round(active.reduce((sum, row) => sum + row.elapsedMs, 0) / active.length),
    estimatedCostUsd: active.reduce((sum, row) => sum + (row.inputCostUsd ?? 0) + (row.outputCostUsd ?? 0), 0),
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) { process.stdout.write(`${usage()}\n`); return; }
  if (!args.input) throw new Error(`Missing --input.\n${usage()}`);
  if (args.limit !== undefined && (!Number.isInteger(args.limit) || args.limit < 1)) throw new Error('--limit must be a positive integer.');
  if (args.balancedLimit !== undefined && (!Number.isInteger(args.balancedLimit) || args.balancedLimit < 2)) throw new Error('--balanced-limit must be an integer of at least 2.');
  if (args.limit !== undefined && args.balancedLimit !== undefined) throw new Error('Use either --limit or --balanced-limit, not both.');

  const envelope = JSON.parse(await readFile(args.input, 'utf8'));
  const labels = args.labels ? JSON.parse(await readFile(args.labels, 'utf8')) : envelope.benchmarkLabels ?? {};
  if (!labels || Array.isArray(labels) || typeof labels !== 'object') throw new Error('--labels must be a JSON object mapping attempt IDs to MATCH, MISMATCH, or UNCLEAR.');
  const invalidLabels = Object.entries(labels).filter(([, label]) => !['MATCH', 'MISMATCH', 'UNCLEAR'].includes(label));
  if (invalidLabels.length > 0) throw new Error(`Invalid benchmark label for attempt ID ${invalidLabels[0][0]}; expected MATCH, MISMATCH, or UNCLEAR.`);
  let samples = usableAttempts(envelope);
  if (args.limit !== undefined) samples = samples.slice(0, args.limit);
  if (args.balancedLimit !== undefined) {
    const correct = samples.filter((sample) => sample.attempt.selfGrade === 'correct');
    const incorrect = samples.filter((sample) => sample.attempt.selfGrade === 'incorrect');
    const selectSpread = (group, count) => Array.from({ length: Math.min(count, group.length) }, (_, index) => {
      const position = Math.floor(((index + 0.5) * group.length) / Math.min(count, group.length));
      return group[position];
    });
    const correctCount = Math.ceil(args.balancedLimit / 2);
    const incorrectCount = Math.floor(args.balancedLimit / 2);
    samples = [...selectSpread(correct, correctCount), ...selectSpread(incorrect, incorrectCount)].sort((a, b) => a.index - b.index);
  }
  if (samples.length === 0) throw new Error('No non-empty hiragana/katakana attempts with a valid selfGrade were found.');

  const keyedModels = MODELS.filter((model) => process.env[model.env]);
  const activeModels = args.models
    ? keyedModels.filter((model) => args.models.includes(process.env[model.modelEnv] || model.model))
    : keyedModels;
  if (args.models) {
    const found = new Set(activeModels.map((model) => process.env[model.modelEnv] || model.model));
    const unknown = args.models.filter((model) => !found.has(model));
    if (unknown.length > 0) throw new Error(`Unknown or unkeyed model ID(s): ${unknown.join(', ')}`);
  }
  const skippedModels = MODELS.filter((model) => !process.env[model.env]).map(({ provider, tier, model }) => ({ provider, tier, model, reason: 'API key is not set' }));
  if (activeModels.length === 0) throw new Error('No provider keys are set.\nSet at least one API key listed by --help.');

  const results = [];
  process.stdout.write(`Samples: ${samples.length} (eligible non-empty kana attempts; Correct ${samples.filter((sample) => sample.attempt.selfGrade === 'correct').length}, Missed ${samples.filter((sample) => sample.attempt.selfGrade === 'incorrect').length})\n`);
  process.stdout.write(`Models enabled: ${activeModels.map((model) => process.env[model.modelEnv] || model.model).join(', ')}\n`);
  process.stdout.write('Live calls send only each target grapheme and its rendered ink image.\n');

  for (const sample of samples) {
    const image = await imageFor(sample);
    const target = sample.target;
    const expected = labels[sample.attempt.id] ?? expectedVerdict(sample.attempt.selfGrade);
    for (const model of activeModels) {
      const modelId = process.env[model.modelEnv] || model.model;
      const base = {
        sampleIndex: sample.index,
        attemptId: sample.attempt.id,
        cardId: sample.attempt.cardId,
        target: target.grapheme,
        script: target.script,
        selfGrade: sample.attempt.selfGrade,
        expected,
        provider: model.provider,
        tier: model.tier,
        model: modelId,
      };
      try {
        const call = await callModel(model, image, target);
        results.push({ ...base, status: 'ok', ...call });
        process.stdout.write(`${model.provider}/${model.tier} ${target.grapheme}: ${call.verdict} (${call.elapsedMs} ms)\n`);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        results.push({ ...base, status: 'error', error: message.slice(0, 500) });
        process.stdout.write(`${model.provider}/${model.tier} ${target.grapheme}: ERROR ${message.slice(0, 180)}\n`);
      }
    }
  }

  const summary = activeModels.map((model) => {
    const modelId = process.env[model.modelEnv] || model.model;
    return { provider: model.provider, tier: model.tier, model: modelId, ...tally(results.filter((row) => row.model === modelId)) };
  });
  const output = args.output || join(tmpdir(), `tegakko-kana-vision-${new Date().toISOString().replaceAll(':', '-')}.json`);
  await writeFile(output, `${JSON.stringify({ createdAt: new Date().toISOString(), sampleCount: samples.length, skippedModels, summary, results }, null, 2)}\n`, { mode: 0o600 });
  process.stdout.write('\nSummary (explicit benchmark labels override Self-grade; direct accuracy is correct determinate labels / determinate outputs, coverage is determinate outputs / successful calls):\n');
  for (const row of summary) {
    const accuracy = row.directAccuracy === null ? 'n/a' : `${(row.directAccuracy * 100).toFixed(1)}%`;
    const coverage = row.coverage === null ? 'n/a' : `${(row.coverage * 100).toFixed(1)}%`;
    process.stdout.write(`${row.provider}/${row.tier} ${row.model}: accuracy ${accuracy}, coverage ${coverage}, mean ${row.meanLatencyMs ?? 'n/a'} ms, est. $${row.estimatedCostUsd.toFixed(6)}, failures ${row.failed}\n`);
    process.stdout.write(`  Self-grade Correct: MATCH ${row.bySelfGrade.correct.accepted}, MISMATCH ${row.bySelfGrade.correct.rejected}, UNCLEAR ${row.bySelfGrade.correct.unclear}, UNPARSED ${row.bySelfGrade.correct.unparsed}; Missed: MATCH ${row.bySelfGrade.incorrect.accepted}, MISMATCH ${row.bySelfGrade.incorrect.rejected}, UNCLEAR ${row.bySelfGrade.incorrect.unclear}, UNPARSED ${row.bySelfGrade.incorrect.unparsed}\n`);
    for (const [expected, metrics] of Object.entries(row.byReferenceVerdict)) {
      const counts = Object.entries(metrics.outputCounts).map(([verdict, count]) => `${verdict} ${count}`).join(', ');
      process.stdout.write(`  Reference ${expected} (${metrics.samples}): ${counts}\n`);
    }
  }
  process.stdout.write(`Skipped models (missing API key): ${skippedModels.length}\n`);
  process.stdout.write(`Results saved locally: ${output}\n`);
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
