import type { WordTiming } from "../tts/TtsProvider";
import type { SourceToken, SpokenToken } from "./types";

/** Private characters, one for each marked token. The first two of the private use area are taken by CSharpSecrets. */
const FIRST_MARK = 0xf0000;
const LAST_MARK = 0xffffd;
const MARKS = /[\u{F0000}-\u{FFFFD}]/gu;

/** A piece of text that was replaced by one of `length` characters. */
interface Edit {
  start: number;
  end: number;
  length: number;
}

interface Entry {
  spoken: string;
  source: SourceToken;
}

/**
 * Remembers which token of the code each spoken word came from (E5-6). The speakers put a mark behind the words of a
 * token. Joining and tidying the text moves the marks along with the words, so at the end their place says which words
 * belong to which token.
 */
export class SourceMarks {
  private readonly entries: Entry[] = [];
  /** How the code was changed before it was parsed, oldest first. */
  private changes: Edit[][] = [];
  private source = "";
  private code = 0;

  /** The code that is read next. `code` counts the pieces of inline code in a block. */
  begin(source: string, code = 0): void {
    this.source = source;
    this.code = code;
    this.restart();
  }

  /** The code is read again from the start, in another way. */
  restart(): void {
    this.changes = [];
  }

  /** `edits` in order, with positions in the text before the change. */
  changed(edits: Edit[]): void {
    this.changes.push(edits);
  }

  /** The same for two texts where only one place differs. */
  changedTo(before: string, after: string): void {
    this.changed([findEdit(before, after, 0)]);
  }

  /** `text.replace`, remembering what moved. */
  replace(text: string, pattern: RegExp, change: (...found: string[]) => string): string {
    const edits: Edit[] = [];
    const result = text.replace(pattern, function replaceFound(...found: unknown[]): string {
      const index = found.find(isNumber) as number;
      const replacement = change(...(found as string[]));
      edits.push(findEdit(found[0] as string, replacement, index));
      return replacement;
    });
    this.changed(edits);
    return result;
  }

  /** `spoken` with a mark, when it is clear where `start` to `end` of the parsed text is in the code. */
  add(spoken: string, start: number, end: number): string {
    const from = this.locate(start, false);
    const to = this.locate(end, true);
    const words = spoken.replace(/[\s.,:;!?]+$/, "");
    if (from === undefined || to === undefined || from >= to || words.length === 0 || FIRST_MARK + this.entries.length > LAST_MARK) {
      return spoken;
    }
    const mark = String.fromCodePoint(FIRST_MARK + this.entries.length);
    this.entries.push({ spoken: withoutMarks(words), source: { code: this.code, start: from, end: to, text: this.source.slice(from, to) } });
    // In front of the punctuation, so that what tidies the text still finds that at the end.
    return words + mark + spoken.slice(words.length);
  }

  /** The tokens in `spokenText`, which must be the marked text without its marks. Nothing when it isn't. */
  resolve(marked: string, spokenText: string): SpokenToken[] {
    if (withoutMarks(marked) !== spokenText) {
      return [];
    }
    const tokens: SpokenToken[] = [];
    let removed = 0;
    for (const match of marked.matchAll(MARKS)) {
      const end = match.index - removed;
      removed += match[0].length;
      const entry = this.entries[(match[0].codePointAt(0) as number) - FIRST_MARK];
      const start = end - entry.spoken.length;
      if (spokenText.slice(Math.max(0, start), end).toLowerCase() === entry.spoken.toLowerCase()) {
        tokens.push({ start, end, source: entry.source });
      }
    }
    return tokens;
  }

  private locate(position: number, isEnd: boolean): number | undefined {
    let place: number | undefined = position;
    for (let index = this.changes.length - 1; index >= 0 && place !== undefined; index--) {
      place = undo(this.changes[index], place, isEnd);
    }
    return place;
  }
}

/** Where a position was before the edits. Undefined inside a replaced piece. */
function undo(edits: Edit[], position: number, isEnd: boolean): number | undefined {
  let moved = 0;
  for (const edit of edits) {
    const start = edit.start + moved;
    const end = start + edit.length;
    if (position < start || (isEnd && position === start)) {
      break;
    }
    if (isEnd && position === end) {
      return edit.end;
    }
    if (position < end) {
      return position === start ? edit.start : undefined;
    }
    moved += edit.length - (edit.end - edit.start);
  }
  return position - moved;
}

/** Without what is the same at the start and the end. */
function findEdit(before: string, after: string, offset: number): Edit {
  const shortest = Math.min(before.length, after.length);
  let same = 0;
  while (same < shortest && before.charAt(same) === after.charAt(same)) {
    same++;
  }
  let sameEnd = 0;
  while (sameEnd < shortest - same && before.charAt(before.length - 1 - sameEnd) === after.charAt(after.length - 1 - sameEnd)) {
    sameEnd++;
  }
  return { start: offset + same, end: offset + before.length - sameEnd, length: after.length - same - sameEnd };
}

function isNumber(value: unknown): boolean {
  return typeof value === "number";
}

export function withoutMarks(text: string): string {
  return text.replace(MARKS, "");
}

/** The timings of one part of a text, each with the token its word belongs to. Words the reader added have none. */
export function addSources(timings: WordTiming[], spokenText: string, parts: string[], part: number, tokens: SpokenToken[]): WordTiming[] {
  let offset = 0;
  for (let index = 0; index <= part; index++) {
    offset = spokenText.indexOf(parts[index], index === 0 ? 0 : offset + parts[index - 1].length);
  }
  const result: WordTiming[] = [];
  let last = offset;
  for (const timing of timings) {
    const start = offset + timing.spokenStart;
    const end = offset + timing.spokenEnd;
    // After a jump over other words, this can be the wrong one of two equal words.
    const isSure = start >= last && !/[\p{L}\p{N}]/u.test(spokenText.slice(last, start));
    const source = isSure ? findToken(spokenText, start, end, tokens) : undefined;
    result.push(source === undefined ? timing : { ...timing, source });
    last = end;
  }
  return result;
}

function findToken(text: string, start: number, end: number, tokens: SpokenToken[]): SourceToken | undefined {
  const word = /[\p{L}\p{N}](?:.*[\p{L}\p{N}])?/su.exec(text.slice(start, end));
  if (word === null) {
    return undefined;
  }
  const from = start + word.index;
  const to = from + word[0].length;
  if (/[\p{L}\p{N}]$/u.test(text.slice(Math.max(0, from - 2), from)) || /^[\p{L}\p{N}]/u.test(text.slice(to, to + 2))) {
    return undefined;
  }
  return tokens.find(function hasWord(token) { return token.start <= from && to <= token.end; })?.source;
}
