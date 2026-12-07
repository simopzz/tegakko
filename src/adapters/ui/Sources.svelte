<script lang="ts">
  import ScreenShell from './ScreenShell.svelte';
</script>

<ScreenShell bookmark="Data sources">
  <section class="source-section" aria-labelledby="kanjidic-title">
    <h2 class="section-title" id="kanjidic-title">Kanji readings and meanings</h2>
    <p class="body">
      KANJIDIC2 data is copyright © James William Breen and the Electronic Dictionary Research and
      Development Group (EDRDG), and is used under the Creative Commons Attribution-ShareAlike 4.0
      International license.
    </p>
    <p class="body">
      Tegakko adapts the data by selecting JLPT-level kanji, keeping up to three English meanings,
      and removing dots from kun'yomi readings.
    </p>
    <ul class="links">
      <li><a href="https://www.edrdg.org/wiki/index.php/KANJIDIC_Project">KANJIDIC2 project</a></li>
      <li><a href="https://www.edrdg.org/edrdg/licence.html">EDRDG license and attribution terms</a></li>
      <li><a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0 license</a></li>
    </ul>
  </section>

  <section class="source-section" aria-labelledby="jlpt-title">
    <h2 class="section-title" id="jlpt-title">JLPT level lists</h2>
    <p class="body">
      JLPT level assignments are based on Jonathan Waller's lists from Tanos, licensed under
      Creative Commons Attribution (CC BY). The app uses the CSV mirror maintained in
      Bluskyo's JLPT Vocabulary repository.
    </p>
    <p class="body">These level assignments are community estimates, not official JLPT specifications.</p>
    <ul class="links">
      <li><a href="https://github.com/Bluskyo/JLPT_Vocabulary#readme">Repository mirror and source attribution</a></li>
    </ul>
  </section>

  <section class="source-section" aria-labelledby="kana-strokes-title">
    <h2 class="section-title" id="kana-strokes-title">Kana stroke-order references</h2>
    <p class="body">
      Local stroke-order hints use median centerlines extracted from the Japanese kana SVGs in
      animCJK. Only the centerlines for the kana practised in tegakko are included, and they are
      used for advisory stroke hints; they never decide whether an attempt is correct. The kana
      SVGs are distributed under the GNU Lesser General Public License version 3 or, at your option,
      any later version (LGPL-3.0-or-later).
    </p>
    <ul class="links">
      <li><a href="https://github.com/parsimonhi/animCJK">animCJK source repository</a></li>
      <li><a href="https://github.com/parsimonhi/animCJK/blob/master/licenses/COPYING.txt">animCJK license and attribution terms</a></li>
      <li><a href="https://www.gnu.org/licenses/lgpl-3.0.html">GNU LGPL v3</a></li>
    </ul>
  </section>

  <section class="source-section" aria-labelledby="grading-privacy-title">
    <h2 class="section-title" id="grading-privacy-title">Online grading privacy</h2>
    <p class="body">
      Online checks send the target kana and a rendered image of the learner's ink to tegakko's
      Cloudflare Worker. Cloudflare receives the request IP address for abuse prevention; a keyed
      HMAC and timestamps are retained for up to 24 hours. The Worker sends the image to Anthropic's
      commercial API, which is not used for model training by default. Prompts and outputs may be
      retained for 30 days or longer where required by law or policy. Online grading is off by
      default and can be disabled in Settings.
    </p>
  </section>

  <section class="source-section" aria-labelledby="project-title">
    <h2 class="section-title" id="project-title">Project</h2>
    <p class="body">
      Tegakko was created by
      <a href="https://simopzz.com/" target="_blank" rel="noopener noreferrer">Simone Pedrazzi</a>.
    </p>
  </section>
</ScreenShell>

<style>
  .source-section {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--spacing-2);
  }

  .source-section + .source-section {
    padding-top: var(--spacing-5);
    border-top: 1px solid var(--color-paper-line);
  }

  .section-title {
    margin: 0 0 var(--spacing-1);
    font-family: var(--font-heading);
    font-size: 1.35rem;
    line-height: 1.2;
    font-weight: 600;
    color: var(--color-ink);
  }

  .body {
    max-width: 68ch;
    margin: 0;
    font-family: var(--font-body);
    color: var(--color-ink-muted);
    line-height: 1.55;
  }

  .links {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-1);
    margin: 0;
    padding-left: 1.25rem;
    color: var(--color-ink);
  }

  a {
    color: var(--color-accent-deep);
    text-underline-offset: 0.18em;
  }

  a:focus-visible {
    outline: 2px solid var(--color-accent-deep);
    outline-offset: 3px;
    border-radius: 2px;
  }
</style>
