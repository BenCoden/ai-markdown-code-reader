/**
 * Acronym run before a capitalized word, a capitalized or lowercase word, a remaining acronym run, letters without
 * case (as in Japanese), or digits.
 */
const WORDS = /\p{Lu}+(?=\p{Lu}\p{Ll})|\p{Lu}?\p{Ll}+|\p{Lu}+|[\p{Lo}\p{Lm}\p{Lt}\p{M}]+|\d+/gu;

/**
 * Splits code identifiers into spoken words (requirements section 10.2).
 * GetOrderById -> "Get Order By Id"; _repository -> "repository"; XMLParser -> "XML Parser"; Grid1 -> "Grid 1".
 */
export function splitIdentifier(identifier: string): string[] {
  let name = identifier;
  if (name.startsWith("this.")) {
    name = name.slice(5);
  }
  name = name.replace(/^_+/, "").replace(/^@/, "");

  const words: string[] = [];
  const pieces = name.split(/[_\s]+/);
  for (const piece of pieces) {
    if (piece.length === 0) {
      continue;
    }
    const matches = piece.normalize("NFC").match(WORDS);
    if (matches !== null) {
      for (const match of matches) {
        words.push(match);
      }
    }
  }
  return words;
}

/** Spells all-caps acronyms letter by letter so voices don't try to pronounce them ("XML" -> "X M L"). */
export function spellAcronym(word: string): string {
  if (word.length >= 2 && word.length <= 5 && /^[A-Z]+$/.test(word)) {
    return word.split("").join(" ");
  }
  return word;
}

/** The dictionary's entry for a word. A plain lookup would also find JavaScript's own "constructor". */
export function lookUpWord(word: string, pronunciation: Record<string, string>): string | undefined {
  return Object.prototype.hasOwnProperty.call(pronunciation, word) ? pronunciation[word] : undefined;
}

/** Splits, applies the pronunciation dictionary to whole words, and spells acronyms. */
export function speakIdentifier(identifier: string, pronunciation: Record<string, string>): string {
  const spoken: string[] = [];
  for (const word of splitIdentifier(identifier)) {
    const replacement = lookUpWord(word, pronunciation);
    if (replacement !== undefined) {
      spoken.push(replacement);
    } else {
      spoken.push(spellAcronym(word));
    }
  }
  return spoken.join(" ");
}

/** Gets the words for `start` to `end` of a text, and can put a mark in them. */
type MarkPiece = (spoken: string, start: number, end: number) => string;

/**
 * `Microsoft.NET.Test.Sdk` -> "Microsoft dot net Test S D K". Entries of the pronunciation list with dots in them,
 * such as ".NET" and "ASP.NET", are matched to whole parts of the name.
 * `mark` is told which part of the name each piece is.
 */
export function speakDottedName(name: string, pronunciation: Record<string, string>, mark: MarkPiece = leaveOut): string {
  const pieces = name.split(".").filter(isFilled);
  const spoken: string[] = [];
  let end = 0;
  for (let index = 0; index < pieces.length; index++) {
    const start = name.indexOf(pieces[index], end);
    end = start + pieces[index].length;
    const pair = index + 1 < pieces.length ? lookUpWord(pieces[index] + "." + pieces[index + 1], pronunciation) : undefined;
    if (pair !== undefined) {
      index++;
      end = name.indexOf(pieces[index], end) + pieces[index].length;
      spoken.push(mark(pair, start, end));
      continue;
    }
    const dotted = index > 0 || name.startsWith(".") ? lookUpWord("." + pieces[index], pronunciation) : undefined;
    spoken.push(mark(dotted ?? speakIdentifier(pieces[index], pronunciation), start, end));
  }
  return spoken.join(" ");
}

function leaveOut(spoken: string): string {
  return spoken;
}

function isFilled(text: string): boolean {
  return text.length > 0;
}

const NUMBERS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];

/** "Three" at the start of a sentence, "12" above ten. */
export function speakCount(count: number): string {
  return NUMBERS[count] ?? String(count);
}
