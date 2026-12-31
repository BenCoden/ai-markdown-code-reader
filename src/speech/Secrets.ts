import type { SourceMarks } from "./SourceMarks";

/**
 * Passwords and keys in code are never read. "hidden" is said instead, so the value reaches neither the voice
 * service nor the audio cache (requirements section 10.6).
 */
export const HIDDEN = "hidden";

/** Names of secrets, matched in the words of a name: `DB_PASSWORD` -> "db password". */
const SECRET_NAME = new RegExp(
  "password|passwd|passphrase|passcode|apikey|" +
  "(?:pwd|secret|token|credential|authorization|connectionkey|sharedaccesssignature|shared access signature)s?\\d*(?= |$)|" +
  "(?:^| )(?:pass|pw)$|" +
  "(?:^|[ a-z])(?:api|app|access|account|auth|client|consumer|decryption|encryption|jwt|license|master|private|secret|security|shared|signing|storage|subscription|symmetric|validation) ?keys?\\d*(?= |$)"
);

/** `PasswordLength`, `TokenEndpoint`: about a secret, but not the secret itself. */
const ABOUT_SECRET = / (?:length|name|endpoint|ur[li]|type|count|policy|required|expir\w*|lifetime|timeout|minutes|seconds|hours|days|label|hint|title|message|error|field|box|format|header|path|file|provider|validator|service|handler|issuer|audience|scheme|algorithm|char|mode|style|visible|level|percentage|threshold|time|exception|attribute|parameter|generator|factory|reader|writer|manager|requirement|status)s?$/;

/** Not secret at all, or a choice about secrets: `IncludeToken`, `RequirePassword`. */
const PUBLIC_NAME = /^(?:include|allow|protect|negotiate|require|enable|persist|show|max|min) |(?:^| )(?:public key token|cancellation token|(?:max|min|input|output|prompt|completion|total) tokens)$/;

/** A cheap test, so most text is not looked at further. */
const MAY_HAVE_SECRET = /pass|pwd|\bpw\b|secret|token|key|credential|authorization|signature|bearer|:\/\/[^\s/]*@|eyJ|\b(?:sk|gh[a-z]|xox[a-z]|github_pat)[-_]|AKIA/i;

/** Keys that are known by how they start, and signed web tokens. */
const KNOWN_KEYS = /\beyJ[\w-]{8,}\.[\w-]+(?:\.[\w-]*)?|\b(?:sk|pk|rk)[-_][\w-]{16,}|\bgh[a-z]_\w{16,}|\bgithub_pat_\w{16,}|\bxox[a-z]-[\w-]{10,}|\bAKIA[A-Z\d]{12,}/g;

/** True for a name such as `Password`, `ApiKey`, `client_secret` or `Smtp:Password`. */
export function isSecretName(name: string): boolean {
  const words = name
    .replace(/([a-z\d])([A-Z])|([A-Z])(?=[A-Z][a-z])/g, "$1$3 $2")
    .replace(/[^A-Za-z\d]+/g, " ")
    .trim()
    .toLowerCase();
  return SECRET_NAME.test(words) && !ABOUT_SECRET.test(words) && !PUBLIC_NAME.test(words);
}

/** Nothing to hide: no value, "..." for a value left out, or only on, off or unknown. */
export function isPlainSetting(value: string): boolean {
  return /^\s*(?:true|false|null|\.\.\.|…)?\s*$/i.test(value);
}

/**
 * Replaces the secret parts of a text: `User Id=sa;Password=x;` -> `User Id=sa;Password=hidden;`. Also query
 * strings, `"apiKey": "x"`, `name="ApiKey" value="x"`, `user:x@host` and "Bearer x".
 * In prose a value ends at the first space, so the rest of the sentence is still read.
 */
export function hideSecrets(text: string, isProse = false): string {
  if (!MAY_HAVE_SECRET.test(text)) {
    return text;
  }
  const named = hideNamedValues(hidePairs(text), isProse);
  const hidden = isProse ? hideStatedValues(named) : named;
  return hidden
    .replace(/(:\/\/[^\s/:@"']*:)[^\s"']+(?=@)/g, "$1" + HIDDEN)
    .replace(/\b(Bearer|Basic)\s+(?=[\w+/=.~-]*\d)[\w+/=.~-]{8,}/gi, "$1 " + HIDDEN)
    .replace(KNOWN_KEYS, HIDDEN);
}

/** "password is", "Password:" or "set the token to", right before a value. */
const BEFORE_VALUE = /([A-Za-z_](?:[\w.:-]*\w)?(?: [\w.-]*\w){0,2}?)(?:\s*[=:]|\s+(?:is|was|(to)))\s*["'“‘]?$/;

/** True when what comes after this text is a secret: "The password is " and then `x`. */
export function announcesSecret(before: string): boolean {
  const text = before.slice(-80);
  const found = BEFORE_VALUE.exec(text);
  if (found === null || !isSecretName(found[1])) {
    return false;
  }
  // "The arguments you pass to `Save`" and "send the token to `Save`" are about something else.
  return found[2] === undefined || /\b(?:set|change|update|reset)\b/i.test(text);
}

/** "The password is x1": only a word that looks like a password, because "the password is required" is a sentence. */
function hideStatedValues(text: string): string {
  return text.replace(/\b(is|was|to)(\s+)(["'“‘]?)([^\s"'”’]+)/g, function hide(found: string, verb: string, space: string, quote: string, value: string, index: number): string {
    const word = value.replace(/[.,;:!?)]+$/, "");
    const looksSecret = quote.length > 0 || /\d|[!@#$%^&*_+=]|[a-z][A-Z]/.test(word);
    if (!looksSecret || word.length < 3 || word === HIDDEN || isPlainSetting(word) || !announcesSecret(text.slice(Math.max(0, index - 80), index) + verb + " ")) {
      return found;
    }
    return verb + space + quote + HIDDEN + value.slice(word.length);
  });
}

/** `key="ApiKey" value="x"`, when it is text and not parsed as XML. */
export function hidePairs(text: string, marks?: SourceMarks): string {
  const pairs = /(\b(?:key|name)\s*=\s*(["'])([^"'<>]*)\2\s+value\s*=\s*)(?:"[^"]*"?|'[^']*'?)/gi;
  function hide(found: string, start: string, _quote: string, name: string): string {
    return isSecretName(name) ? start + HIDDEN : found;
  }
  return marks === undefined ? text.replace(pairs, hide) : marks.replace(text, pairs, hide);
}

function hideNamedValues(text: string, isProse: boolean): string {
  let result = "";
  let done = 0;
  for (const match of text.matchAll(/[=:]/g)) {
    const index = match.index;
    if (index < done || /[=<>!:]/.test(text.charAt(index - 1)) || (match[0] === "=" ? /[=>]/ : /[=:/]/).test(text.charAt(index + 1))) {
      continue;
    }
    const name = /([A-Za-z_][\w.:-]*(?: [\w.:-]+){0,2})(["'\]]{0,2})\s*$/.exec(text.slice(Math.max(done, index - 60), index));
    if (name === null || !isSecretName(name[1])) {
      continue;
    }
    const before = text.charAt(Math.max(done, index - 60) + name.index - 1);
    const end = endOfValue(text, index + 1, match[0], name[2].length > 0, before, isProse);
    const start = index + 1;
    if (end > start && !isPlainSetting(text.slice(start, end).replace(/["']/g, ""))) {
      result += text.slice(done, start) + (/\s/.test(text.charAt(start)) ? " " : "") + HIDDEN;
      done = end;
    }
  }
  return result + text.slice(done);
}

/** Where the value after a "=" or ":" ends. The same as `start` when it isn't a value. */
function endOfValue(text: string, start: number, sign: string, isQuotedName: boolean, before: string, isProse: boolean): number {
  const rest = text.slice(start);
  const quoted = /^\s*(?:[$@]*"(?:\\.|""|[^"\\])*(?:"|$)|'(?:''|[^'])*(?:'|$)|\{[^}]*\})/.exec(rest);
  if (quoted !== null) {
    // `{a}b`: what touches the closing quote belongs to it.
    return start + quoted[0].length + (/^[^\s;,<>()[\]{}"'&]*/.exec(rest.slice(quoted[0].length)) ?? [""])[0].length;
  }
  if (sign === ":") {
    // "Password: enter it here." is a sentence. The only word, or one with a digit in it, can be the password.
    const word = /^\s*([^\s,;"'}]+)/.exec(rest);
    if (word === null) {
      return start;
    }
    const isAlone = /^[ \t]*(?:$|[\r\n])/.test(rest.slice(word[0].length));
    return isQuotedName || isAlone || /^(?=.*\d).{6,}$/.test(word[1]) ? start + word[0].length : start;
  }
  if (before === "?" || before === "&") {
    return start + (/^[^&\s"';]*/.exec(rest) ?? [""])[0].length;
  }
  const isList = !isProse || /;\s*[A-Za-z][\w ]*=|^[^\s;]*;/.test(rest.slice(0, 300)) || /=[^=;]*;[^;]*$/.test(text.slice(Math.max(0, start - 300), start - 1));
  return start + ((isList ? /^[^;\r\n]*/ : /^[ \t]*[^\s]*/).exec(rest) ?? [""])[0].length;
}
