<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { CARDS, SMALL_KANA } from '../../domain/cards';
  import {
    CAPTURE_TASKS,
    CAPTURE_TARGETS,
    type BenchmarkVerdict,
    type CaptureDraft,
    type CaptureTask,
    newCaptureDraft,
    selfGradeForVerdict,
    verdictForTask,
  } from '../../domain/benchmark-capture';
  import { toAttemptExport } from '../../domain/export';
  import type { Attempt } from '../../domain/attempt';
  import type { Stroke, StrokeTiming } from '../../domain/ink';
  import type { InkSurface } from '../../ports/ink-surface';
  import type { BenchmarkCaptureRepository } from '../../ports/benchmark-capture-repository';
  import ScreenShell from './ScreenShell.svelte';

  interface WritableFile {
    write(data: string): Promise<void>;
    close(): Promise<void>;
  }

  interface CaptureFileHandle {
    createWritable(): Promise<WritableFile>;
  }

  interface FilePickerWindow extends Window {
    showSaveFilePicker?: (options: {
      suggestedName: string;
      types: { description: string; accept: Record<string, string[]> }[];
    }) => Promise<CaptureFileHandle>;
  }

  interface Props {
    inkSurface: InkSurface;
    repository: BenchmarkCaptureRepository;
  }

  const { inkSurface, repository }: Props = $props();
  let draft = $state<CaptureDraft | null>(null);
  let loading = $state(true);
  let loadError = $state<string | null>(null);
  let saveError = $state<string | null>(null);
  let saveState = $state('Loading local collection…');
  let fileState = $state('');
  let fileHandle = $state.raw<CaptureFileHandle | null>(null);
  let cell = $state<HTMLElement>();
  let taskStartedAt = performance.now();
  let taskStartedWallAt = Date.now();
  let saving = $state(false);

  const task = $derived(draft ? CAPTURE_TASKS[draft.taskIndex] : undefined);
  const card = $derived(task ? CARDS.find((candidate) => candidate.cardId === task.cardId) : undefined);
  const complete = $derived(draft !== null && draft.taskIndex >= CAPTURE_TASKS.length);
  const filePickerAvailable = $derived(typeof (window as FilePickerWindow).showSaveFilePicker === 'function');
  const cellCount = $derived(card?.grapheme.length ?? 1);
  const cellBoxStyle = $derived(`width: min(100%, ${cellCount * 320}px); aspect-ratio: ${cellCount} / 1`);
  const progress = $derived(draft ? Math.min(draft.taskIndex, CAPTURE_TASKS.length) : 0);

  function snapshot(source: CaptureDraft): CaptureDraft {
    return $state.snapshot(source) as CaptureDraft;
  }

  function corpusExport(source: CaptureDraft): string {
    return JSON.stringify({
      format: 'tegakko-kana-benchmark',
      version: 1,
      exportedAt: new Date().toISOString(),
      attempts: source.attempts.map(toAttemptExport),
      benchmarkLabels: source.labels,
    }, null, 2);
  }

  async function saveDraft(next: CaptureDraft): Promise<void> {
    saving = true;
    saveError = null;
    saveState = 'Saving on this device…';
    try {
      const saved = { ...next, updatedAt: new Date().toISOString() };
      await repository.save(snapshot(saved));
      draft = saved;
      saveState = 'Saved on this device';
    } catch (error) {
      saveError = error instanceof Error ? error.message : String(error);
      saveState = 'Local save failed';
    } finally {
      saving = false;
    }
  }

  async function writeConnectedFile(source: CaptureDraft): Promise<void> {
    if (!fileHandle) return;
    try {
      const writable = await fileHandle.createWritable();
      await writable.write(corpusExport(source));
      await writable.close();
      fileState = 'Export file updated';
    } catch (error) {
      fileHandle = null;
      fileState = 'Local copy is safe. Reconnect the export file or download a copy.';
      console.error('Could not update benchmark export file:', error);
    }
  }

  function currentTaskVerdict(current: CaptureTask): BenchmarkVerdict {
    return verdictForTask(current.kind);
  }

  function handleStroke(stroke: Stroke, timing: StrokeTiming): void {
    if (!draft || complete) return;
    const firstStrokeMs = draft.activeTimeToFirstStrokeMs ?? Math.max(0, Math.round(timing.startedAt - taskStartedAt));
    void saveDraft({
      ...snapshot(draft),
      activeStrokes: [...draft.activeStrokes, stroke],
      activeTimeToFirstStrokeMs: firstStrokeMs,
    });
  }

  onMount(() => {
    let active = true;
    void (async () => {
      try {
        const restored = await repository.load();
        if (!active) return;
        draft = restored ?? newCaptureDraft();
        taskStartedAt = performance.now();
        taskStartedWallAt = Date.now();
        await saveDraft(draft);
      } catch (error) {
        loadError = error instanceof Error ? error.message : String(error);
        saveState = 'Could not open the local collection';
      } finally {
        loading = false;
      }
    })();
    return () => {
      active = false;
      if (cell) inkSurface.destroy();
    };
  });

  $effect(() => {
    if (loading || loadError || !draft || !cell || complete || inkSurfaceMounted) return;
    inkSurface.onStrokeComplete(handleStroke);
    inkSurface.setCellCount(card?.grapheme.length ?? 1);
    inkSurface.mount(cell);
    if (draft.activeStrokes.length > 0) inkSurface.restore(draft.activeStrokes);
    inkSurfaceMounted = true;
  });

  let inkSurfaceMounted = false;

  function handleClear(): void {
    if (!draft || saving) return;
    inkSurface.clear();
    void saveDraft({ ...snapshot(draft), activeStrokes: [], activeTimeToFirstStrokeMs: null });
  }

  async function handleSaveAndNext(): Promise<void> {
    if (!draft || !task || saving || (task.kind !== 'unclear' && draft.activeStrokes.length === 0)) return;
    const now = new Date();
    const elapsed = Math.max(0, now.getTime() - taskStartedWallAt);
    const attemptId = crypto.randomUUID();
    const verdict = currentTaskVerdict(task);
    const attempt: Attempt = {
      id: attemptId,
      sessionId: 'benchmark-capture',
      cardId: task.cardId,
      timestamp: now.toISOString(),
      timeToFirstStrokeMs: draft.activeStrokes.length === 0 ? elapsed : (draft.activeTimeToFirstStrokeMs ?? 0),
      totalTimeMs: elapsed,
      strokeCount: draft.activeStrokes.length,
      revealUsed: true,
      selfGrade: selfGradeForVerdict(verdict),
      strokes: snapshot(draft).activeStrokes,
    };
    const next: CaptureDraft = {
      ...snapshot(draft),
      taskIndex: draft.taskIndex + 1,
      attempts: [...draft.attempts, attempt],
      labels: { ...draft.labels, [attemptId]: verdict },
      activeStrokes: [],
      activeTimeToFirstStrokeMs: null,
    };
    await saveDraft(next);
    if (saveError) return;
    await writeConnectedFile(draft ?? next);
    inkSurface.clear();
    taskStartedAt = performance.now();
    taskStartedWallAt = Date.now();
    await tick();
    inkSurface.setCellCount(CARDS.find((candidate) => candidate.cardId === CAPTURE_TASKS[next.taskIndex]?.cardId)?.grapheme.length ?? 1);
  }

  function handleDownload(): void {
    if (!draft) return;
    const blob = new Blob([corpusExport(draft)], { type: 'application/json' });
    const href = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = href;
    link.download = `tegakko-kana-benchmark-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
    fileState = 'Completed samples downloaded';
  }

  async function handleChooseFile(): Promise<void> {
    const picker = (window as FilePickerWindow).showSaveFilePicker;
    if (!picker || !draft) return;
    try {
      fileHandle = await picker.call(window, {
        suggestedName: 'tegakko-kana-benchmark.json',
        types: [{ description: 'JSON benchmark export', accept: { 'application/json': ['.json'] } }],
      });
      await writeConnectedFile(draft);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      fileState = 'Could not connect the export file. Local autosave is still on.';
    }
  }

  async function handleReset(): Promise<void> {
    if (saving || !window.confirm('Delete this local sample collection and start again? Any connected export file will also be cleared.')) return;
    try {
      await repository.clear();
      inkSurface.clear();
      const fresh = newCaptureDraft();
      draft = fresh;
      taskStartedAt = performance.now();
      taskStartedWallAt = Date.now();
      await saveDraft(fresh);
      await writeConnectedFile(draft ?? fresh);
      await tick();
      inkSurface.setCellCount(CARDS.find((candidate) => candidate.cardId === CAPTURE_TASKS[0]?.cardId)?.grapheme.length ?? 1);
    } catch (error) {
      saveError = error instanceof Error ? error.message : String(error);
    }
  }
</script>

<ScreenShell bookmark="Benchmark sample desk">
  {#if loading}
    <h1 class="heading">Opening the sample desk…</h1>
  {:else if loadError}
    <section class="message" role="alert">
      <h1 class="heading">Local collection unavailable</h1>
      <p>{loadError}</p>
      <p>Allow local site storage in this browser, then reload this page.</p>
    </section>
  {:else if draft}
    {#if complete}
      <section class="complete" aria-live="polite">
        <h1 class="heading">Collection complete</h1>
        <p>You saved {draft.attempts.length} handwriting samples across {CAPTURE_TARGETS.length} selected kana.</p>
        <p class="save-status">{saveState}{fileState ? ` · ${fileState}` : ''}</p>
        <div class="actions">
          <button type="button" class="primary" onclick={handleDownload}>Download benchmark export</button>
          {#if filePickerAvailable}
            <button type="button" class="secondary" onclick={() => void handleChooseFile()}>Choose or update file</button>
          {/if}
          <button type="button" class="text-action" onclick={() => void handleReset()}>Start over</button>
        </div>
      </section>
    {:else if task && card}
      <div class="capture-heading">
        <div>
          <h1 class="heading">Write a benchmark sample</h1>
          <p class="intro">No timer. Your work saves as you go.</p>
        </div>
        <p class="counter" aria-label="Sample progress">{progress + 1} of {CAPTURE_TASKS.length}</p>
      </div>

      <div class="progress-track" role="progressbar" aria-label="Sample collection progress" aria-valuemin="0" aria-valuemax={CAPTURE_TASKS.length} aria-valuenow={progress}>
        <span style={`width: ${(progress / CAPTURE_TASKS.length) * 100}%`}></span>
      </div>

      <section class="prompt" aria-labelledby="capture-prompt">
        <p class="task-label" id="capture-prompt">
          {task.kind === 'match' ? 'MATCH · Write it clearly' : task.kind === 'near-miss' ? 'MISMATCH · Write the near miss' : 'UNCLEAR · Make it hard to read'}
        </p>
        <p class="instructions">
          {#if task.kind === 'match'}
            Write the reference naturally, as you would during practice.
          {:else if task.kind === 'near-miss'}
            Write <span class="inline-glyph">{task.nearMiss}</span> instead of the target shown below.
          {:else}
            Write an incomplete or ambiguous version of the target. A blank sample is also useful.
          {/if}
        </p>
        <div class="reference-row" class:reference-row--unclear={task.kind === 'unclear'} aria-label="Correct target {card.grapheme}">
          {#each [...card.grapheme] as char, index (index)}
            <div class="reference-cell"><span class="glyph" class:glyph--small={SMALL_KANA.has(char)}>{char}</span></div>
          {/each}
        </div>
        <p class="script-label">{card.script === 'hiragana' ? 'Hiragana' : 'Katakana'} · {card.cardId}</p>
      </section>
    {/if}

    <div class="canvas-region" class:canvas-region--hidden={complete}>
      <div class="ink-cell" class:ink-cell--locked={saving} style={cellBoxStyle} bind:this={cell} aria-label="Writing canvas"></div>
    </div>

    {#if !complete && task}
      <div class="canvas-actions">
        <button type="button" class="secondary" disabled={draft.activeStrokes.length === 0 || saving} onclick={handleClear}>Clear this sample</button>
        <button type="button" class="primary" disabled={saving || (task.kind !== 'unclear' && draft.activeStrokes.length === 0)} onclick={() => void handleSaveAndNext()}>
          {saving ? 'Saving…' : progress + 1 === CAPTURE_TASKS.length ? 'Save final sample' : 'Save and continue'}
        </button>
      </div>

      <div class="collection-status">
        <p class="save-status" role="status" aria-live="polite">{saveError ? `Local save failed: ${saveError}` : saveState}</p>
        {#if fileState}<p class="file-status" role="status">{fileState}</p>{/if}
        <div class="file-actions">
          <button type="button" class="text-action" onclick={handleDownload}>Download completed samples</button>
          {#if filePickerAvailable}
            <button type="button" class="text-action" onclick={() => void handleChooseFile()}>{fileHandle ? 'Reconnect export file' : 'Write to a chosen file'}</button>
          {/if}
          <button type="button" class="text-action" onclick={() => void handleReset()}>Reset collection</button>
        </div>
      </div>
    {/if}
  {/if}
</ScreenShell>

<style>
  .capture-heading {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: var(--spacing-3);
  }

  .heading {
    margin: 0;
    font-family: var(--font-heading);
    font-size: clamp(1.55rem, 3.3vw, 2rem);
    line-height: 1.2;
    font-weight: 600;
  }

  .intro {
    margin: var(--spacing-1) 0 0;
    color: var(--color-ink-muted);
  }

  .counter {
    margin: 0 0 2px;
    flex: none;
    font-variant-numeric: tabular-nums;
    color: var(--color-ink-muted);
    font-weight: 600;
  }

  .progress-track {
    height: 6px;
    border-radius: var(--radius-full);
    background: var(--color-paper-line);
    overflow: hidden;
  }

  .progress-track span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--color-accent);
    transition: width var(--motion-state);
  }

  .prompt {
    display: grid;
    justify-items: center;
    gap: var(--spacing-2);
    padding: var(--spacing-3) var(--spacing-2) 0;
    text-align: center;
  }

  .task-label {
    margin: 0;
    color: var(--color-accent-strong);
    font-size: 0.8rem;
    font-weight: 700;
    letter-spacing: 0.045em;
  }

  .instructions {
    max-width: 46ch;
    margin: 0;
    line-height: 1.5;
  }

  .inline-glyph {
    font-family: var(--font-glyph-ink);
    font-size: 1.3em;
    color: var(--color-mark);
  }

  .reference-row {
    display: flex;
    width: min(100%, 240px);
    aspect-ratio: 1 / 1;
    overflow: hidden;
    border: 1px solid var(--color-grid-guide);
    border-radius: var(--radius-sm);
    background: var(--color-missed-bg);
  }

  .reference-row--unclear { background: var(--color-surface-card-secondary); }

  .reference-cell {
    container-type: size;
    display: grid;
    flex: 1;
    min-width: 0;
    place-items: center;
  }

  .reference-cell + .reference-cell { border-left: 1px solid var(--color-grid-guide); }

  .glyph {
    color: var(--color-missed-fg);
    font-family: var(--font-glyph-ink);
    font-size: min(60cqw, 60cqh);
    line-height: 1;
    white-space: nowrap;
  }

  .glyph--small { font-size: min(34cqw, 34cqh); }

  .script-label {
    margin: 0;
    color: var(--color-ink-muted);
    font-size: 0.82rem;
  }

  .canvas-region {
    display: grid;
    place-items: center;
    padding: var(--spacing-2) 0;
  }

  .canvas-region--hidden {
    position: fixed;
    top: 0;
    left: -10000px;
    width: 640px;
    visibility: hidden;
  }

  .ink-cell {
    overflow: hidden;
    border: 1px solid var(--color-grid-guide);
    border-radius: var(--radius-sm);
    background: var(--color-surface-canvas);
    touch-action: none;
    -webkit-user-select: none;
    user-select: none;
  }

  .ink-cell--locked { pointer-events: none; }

  .canvas-actions,
  .actions,
  .file-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: var(--spacing-2);
  }

  .primary,
  .secondary {
    min-height: 52px;
    padding: 0 var(--spacing-4);
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    font: 600 1rem var(--font-body);
    cursor: pointer;
  }

  .primary { background: var(--color-accent); color: var(--color-accent-on-paper); }
  .secondary { border-color: var(--color-paper-line); background: var(--color-paper); color: var(--color-ink); }
  .primary:disabled,
  .secondary:disabled { opacity: 0.5; cursor: not-allowed; }

  .collection-status {
    display: grid;
    justify-items: center;
    gap: var(--spacing-1);
    padding-top: var(--spacing-2);
    border-top: 1px solid var(--color-paper-line);
  }

  .save-status,
  .file-status { margin: 0; color: var(--color-ink-muted); font-size: 0.86rem; text-align: center; }
  .file-actions { gap: var(--spacing-3); }

  .text-action {
    min-height: 44px;
    padding: 4px var(--spacing-1);
    border: 0;
    background: transparent;
    color: var(--color-accent-strong);
    font: 600 0.9rem var(--font-body);
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }

  .complete,
  .message { display: grid; justify-items: center; gap: var(--spacing-3); text-align: center; }
  .complete p, .message p { margin: 0; line-height: 1.5; }
  .message { color: var(--color-missed-fg); }

  @media (max-width: 520px) {
    .capture-heading { align-items: flex-start; }
    .prompt { padding-inline: 0; }
    .canvas-actions { display: grid; grid-template-columns: 1fr; }
    .canvas-actions button { width: 100%; }
  }
</style>
