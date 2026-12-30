/** The first part is short, so that reading starts soon. Edge needs about a second for 140 characters. */
const FIRST_PART = 250;

/** Later parts are fetched while the one before plays, also at the highest speed. */
const NEXT_PARTS = 800;

/** Shorter texts stay whole. Every new part starts with a small gap. */
const MIN_LENGTH = 300;

/**
 * Splits long text into parts that are fetched and played one after another. Parts end at the end of a sentence
 * where possible, else at a comma or a space.
 */
export function splitSpeech(text: string): string[] {
  if (text.length <= MIN_LENGTH) {
    return [text];
  }
  const parts: string[] = [];
  let rest = text;
  while (rest.length > 0) {
    const limit = parts.length === 0 ? FIRST_PART : NEXT_PARTS;
    const end = rest.length <= limit ? rest.length : findEnd(rest, limit);
    const part = rest.slice(0, end).trim();
    if (part.length > 0) {
      parts.push(part);
    }
    rest = rest.slice(end).trimStart();
  }
  return parts;
}

/** The last good place to stop within `limit` characters. Very short parts are avoided. */
function findEnd(text: string, limit: number): number {
  const window = text.slice(0, limit + 1);
  for (const pattern of [/[.!?:]['")]*\s/g, /[,;]\s/g, /\s/g]) {
    let end = 0;
    for (const match of window.matchAll(pattern)) {
      end = match.index + match[0].length;
    }
    if (end > limit / 4) {
      return end;
    }
  }
  // An emoji is two units long. Half of one is not a character.
  return /[\uD800-\uDBFF]/.test(text.charAt(limit - 1)) ? limit - 1 : limit;
}
