import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import type { InlineCode, Root, RootContent, PhrasingContent } from "mdast";
import { lookUpWord, speakDottedName } from "./Names";
import { applyPronunciation } from "./Pronunciation";
import type { SourceMarks } from "./SourceMarks";
import { announcesSecret, HIDDEN, hideSecrets, isPlainSetting } from "./Secrets";

export type CodeSpeaker = (node: InlineCode, pronunciation: Record<string, string>) => string;

/**
 * Converts a prose Markdown block (heading, paragraph, list item, blockquote) to spoken text
 * (requirements E4-1, E4-2, E4-3). Links read their text only; bare URLs become "link"; images read alt text.
 * `speakCode` reads inline code; `speakInlineCode` when left out.
 */
export function speakProse(sourceText: string, pronunciation: Record<string, string>, speakCode: CodeSpeaker = speakCodeNode): string {
  const tree = parseProse(sourceText);
  const parts: string[] = [];
  for (const node of tree.children) {
    speakNode(node, pronunciation, parts, speakCode);
  }
  return tidy(parts.join(" "));
}

export function parseProse(sourceText: string): Root {
  return unified().use(remarkParse).use(remarkGfm).parse(stripListMarker(sourceText)) as Root;
}

function speakCodeNode(node: InlineCode, pronunciation: Record<string, string>): string {
  return speakInlineCode(node.value, pronunciation);
}

export function plural(count: number, word: string): string {
  return count + " " + word + (count === 1 ? "" : "s");
}

function speakNode(node: RootContent, pronunciation: Record<string, string>, parts: string[], speakCode: CodeSpeaker): void {
  switch (node.type) {
    case "heading":
    case "paragraph": {
      parts.push(endSentence(speakInline(node.children, pronunciation, speakCode)));
      return;
    }
    case "blockquote":
    case "list":
    case "listItem": {
      for (const child of node.children) {
        speakNode(child, pronunciation, parts, speakCode);
      }
      return;
    }
    case "thematicBreak":
    case "html":
    case "code":
    case "definition":
      return;
    default:
      return;
  }
}

/** `before` is the text in front of the nodes, as it is written: "The password is " hides the code after it. */
export function speakInline(nodes: PhrasingContent[], pronunciation: Record<string, string>, speakCode: CodeSpeaker, before = ""): string {
  const parts: string[] = [];
  let written = before;
  for (const node of nodes) {
    parts.push(speakPhrasing(node, pronunciation, speakCode, written));
    written = (written + writtenText(node)).slice(-100);
  }
  return parts.join("");
}

export function writtenText(node: PhrasingContent): string {
  if ("value" in node) {
    return node.type === "html" ? "" : node.value;
  }
  return "children" in node ? node.children.map(writtenText).join("") : "";
}

/** The start of the text can be a value too, as in "**Password:** x1". */
function hideInText(text: string, before: string): string {
  if (!announcesSecret(before)) {
    return hideSecrets(text, true);
  }
  const safe = hideSecrets(before + text, true);
  return safe.startsWith(before) ? safe.slice(before.length) : hideSecrets(text, true);
}

function speakPhrasing(node: PhrasingContent, pronunciation: Record<string, string>, speakCode: CodeSpeaker, before: string): string {
  switch (node.type) {
    case "text":
      return applyPronunciation(replaceSymbols(hideInText(node.value, before)), pronunciation);
    case "emphasis":
    case "strong":
    case "delete":
      return speakInline(node.children, pronunciation, speakCode, before);
    case "inlineCode":
      return announcesSecret(before) && !isPlainSetting(node.value) ? HIDDEN : speakCode(node, pronunciation);
    case "link": {
      const text = speakInline(node.children, pronunciation, speakCode).trim();
      if (text.length === 0 || looksLikeUrl(text) || text === node.url) {
        return "link";
      }
      return text;
    }
    case "linkReference":
      return speakInline(node.children, pronunciation, speakCode);
    case "image":
    case "imageReference":
      return applyPronunciation(hideSecrets(node.alt ?? "", true), pronunciation);
    case "break":
      return " ";
    case "html":
      return /^<br\b/i.test(node.value) ? " " : "";
    case "footnoteReference":
      return "";
    default:
      return "";
  }
}

/**
 * Inline code: identifiers and dotted names are spoken as words (`OrderService.GetById` -> "Order Service Get By I D");
 * anything else has its symbols dropped. `readAsync` false leaves out the "Async" at the end of names.
 */
export function speakInlineCode(code: string, pronunciation: Record<string, string>, readAsync = true, marks?: SourceMarks): string {
  const trimmed = hideSecrets(code.trim());
  const isMarked = marks !== undefined && trimmed === code.trim();
  const start = code.length - code.trimStart().length;
  const whole = lookUpWord(trimmed, pronunciation);
  if (whole !== undefined) {
    return isMarked ? marks.add(whole, start, start + trimmed.length) : whole;
  }
  if (/^[\p{L}_@][\p{L}\p{M}\w.]*(\(\))?$/u.test(trimmed)) {
    return speakName(trimmed.replace(/\(\)$/, ""), 0);
  }
  const tokens = Array.from(trimmed.matchAll(/\.?[\p{L}_][\p{L}\p{M}\w]*(?:\.[\p{L}_][\p{L}\p{M}\w]*)*|\d+(\.\d+)?/gu));
  const spoken: string[] = [];
  for (const token of tokens) {
    spoken.push(/^\d/.test(token[0]) ? mark(token[0], token.index, token.index + token[0].length) : speakName(token[0], token.index));
  }
  return spoken.join(" ");

  function mark(words: string, from: number, to: number): string {
    return isMarked ? marks.add(words, start + from, start + to) : words;
  }

  function speakName(token: string, from: number): string {
    const name = token.replace(/^this\./, "");
    const read = withoutAsync(name, readAsync);
    const nameStart = from + token.length - name.length;
    if (read !== name) {
      // The places of the parts have moved.
      return mark(speakDottedName(read, pronunciation), nameStart, nameStart + name.length);
    }
    return speakDottedName(name, pronunciation, function markPart(words, partStart, partEnd) { return mark(words, nameStart + partStart, nameStart + partEnd); });
  }
}

function withoutAsync(name: string, readAsync: boolean): string {
  return readAsync ? name : name.replace(/(?<=[\p{L}\d])Async(?=\.|$)/gu, "");
}

/** Symbols that voices read badly in prose. */
export function replaceSymbols(text: string): string {
  return text
    .replace(/\s*->\s*|\s*→\s*/g, " to ")
    .replace(/\s*=>\s*/g, " gives ")
    .replace(/\s+&\s+/g, " and ")
    .replace(/(\d)\s*[–-]\s*(\d)/g, "$1 to $2")
    .replace(/\s+[—–]\s+/g, ", ");
}

function stripListMarker(text: string): string {
  return text.replace(/^\s*\[[ xX]\]\s+/, "");
}

function looksLikeUrl(text: string): boolean {
  return /^(https?:\/\/|www\.)\S+$/i.test(text);
}

export function endSentence(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return "";
  }
  return /[.!?:;]$/.test(trimmed) ? trimmed : trimmed + ".";
}

export function tidy(text: string): string {
  return text.replace(/\s+/g, " ").replace(/\s+([.,!?:;])/g, "$1").trim();
}
