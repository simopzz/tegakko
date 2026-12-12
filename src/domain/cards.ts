// Pure domain data -- no DOM/IndexedDB/Svelte import ever appears here
// (docs/adr/0001-hexagonal-boundary.md).
//
// The static catalog: the 208-card kana catalog (`domain/kana-cards.ts`)
// plus the generated JLPT N5-N1 kanji catalog (`domain/kanji.ts`), all
// compiled into the bundle, never an IndexedDB store. `cardId` is the natural key
// `"<grapheme>:<script>"` -- a yoon card's grapheme is always the full
// two-character combination (e.g. "きゃ"), never decomposed into its
// base kana + small-ya/yu/yo parts, so a yoon card can never collide with
// its base-row counterpart's id.

import { KANA_CARDS, type KanaCard } from './kana-cards';
import { KANJI_CARDS } from './kanji';

export { SMALL_KANA, type KanaCard } from './kana-cards';

/** A kanji card: Set is one JLPT level, and the prompt is meanings plus
 * readings rather than romaji -- two kanji sharing a meaning are both
 * accepted answers, so no written-form disambiguator exists. Field values
 * come from KANJIDIC2; see `domain/kanji.ts` for the licences. */
export interface KanjiCard {
  cardId: string;
  grapheme: string;
  script: 'kanji';
  /** The one JLPT level this kanji is practised at: a kanji appears in a
   * single Set, never two. */
  set: 'n5' | 'n4' | 'n3' | 'n2' | 'n1';
  /** The card's first 3 English meanings, in KANJIDIC2's order. */
  meanings: readonly string[];
  /** On'yomi in katakana; kun'yomi in hiragana with the okurigana dot
   * removed (まな.ぶ -> まなぶ). A few kanji (電, 校) have no kun'yomi. */
  onyomi: readonly string[];
  kunyomi: readonly string[];
}

export type Card = KanaCard | KanjiCard;
export type Script = KanaCard['script'] | KanjiCard['script'];
export type CardSet = KanaCard['set'] | KanjiCard['set'];

/** The full static catalog: 71 base hiragana (46 seion + 25
 * dakuten/handakuten) + 71 base katakana + 33 hiragana yoon + 33 katakana
 * yoon + the 2,211 generated JLPT N5-N1 kanji cards.
 *
 * Every card and the array itself are frozen -- `CARDS` is shared module
 * state, so a caller that got a reference to it (or to one of its cards, e.g.
 * via `getById`) must not be able to corrupt it for every other reader. */
export const CARDS: Card[] = Object.freeze(
  [
    ...KANA_CARDS,
    ...KANJI_CARDS,
  ].map((card) => Object.freeze(card)),
) as Card[];
