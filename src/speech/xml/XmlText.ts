import { replaceSymbols, speakInlineCode } from "../ProseSpeaker";
import { applyPronunciation } from "../Pronunciation";
import { hideSecrets } from "../Secrets";

type Pronunciation = Record<string, string>;

/** Only what sentences are made of. Anything else, such as `$(Name)` or `{Binding Name}`, is read as code. */
const PLAIN_TEXT = /^[\p{L}\p{M}\p{N}\s.,!?'’"“”:;()%€£&<>–—-]+$/u;

/** Versions, numbers, dates and times: `13.0.3`, `net8.0`, `2027-01-05`. */
const NUMBER = /^[-+]?[A-Za-z]{0,12}\d[\w.,:+%-]*$/;

const GUID = /(?:urn:)?(?:uuid[-:])?\{?[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\}?/gi;

/** Keys, certificates and files stored as text, also over several lines. */
const ENCODED = /^[A-Za-z\d+/=]{60,}$/;

const CODE_SYMBOLS: Array<[RegExp, string]> = [
  [/==/g, " equals "],
  [/!=/g, " does not equal "],
  [/&&?/g, " and "],
  [/\|\|/g, " or "],
  [/>=/g, " is at least "],
  [/<=/g, " is at most "],
  [/</g, " less than "],
  [/>/g, " greater than "]
];

/** Reads text as sentences. Quotes are silent. */
export function speakXmlText(text: string, words: Pronunciation): string {
  const spoken = hideSecrets(text, true).replace(/&&?/g, " and ").replace(/</g, " less than ").replace(/>/g, " greater than ").replace(/["“”]/g, "");
  return tidy(applyPronunciation(replaceSymbols(spoken), words));
}

/** Reads an attribute value or the text of an element: a name, a number, a link, code or a sentence. */
export function speakXmlValue(text: string, words: Pronunciation): string {
  const value = hideSecrets(text.trim()).replace(GUID, "a G U I D");
  if (value === "*") {
    // The size of a XAML row or column, or "any".
    return "star";
  }
  if (!/[\p{L}\d]/u.test(value)) {
    // "..." for something left out.
    return "";
  }
  if (ENCODED.test(value.replace(/\s*\n\s*/g, ""))) {
    return "encoded data";
  }
  if (/^(?:https?|ftp):\/\/\S+$/i.test(value)) {
    return "a link";
  }
  if (NUMBER.test(value)) {
    return value;
  }
  if (/\s/.test(value) && PLAIN_TEXT.test(value)) {
    return speakXmlText(value, words);
  }
  // `xs:string` is the type "string" of XML Schema itself.
  let code = value.replace(/^(?:xs|xsd):/, "");
  for (const [symbol, spoken] of CODE_SYMBOLS) {
    code = code.replace(symbol, spoken);
  }
  // Letters in other scripts have no names to split.
  return tidy(speakInlineCode(code, words)) || tidy(applyPronunciation(value, words));
}

function tidy(text: string): string {
  return text.replace(/\s+/g, " ").replace(/\s+([.,!?:;])(?=\s|$)/g, "$1").trim();
}
