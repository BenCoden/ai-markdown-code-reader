import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import type { Root, RootContent, PhrasingContent, Table } from "mdast";
import { lookUpWord, speakDottedName } from "./Names";
import { applyPronunciation } from "./Pronunciation";
import { announcesSecret, HIDDEN, hideSecrets, isPlainSetting } from "./Secrets";

/**
 * Converts a prose Markdown block (heading, paragraph, list item, blockquote, table) to spoken text
 * (requirements E4-1, E4-2, E4-3). Links read their text only; bare URLs become "link"; images read alt text.
 */
export function speakProse(sourceText: string, pronunciation: Record<string, string>): string {
  const tree = unified().use(remarkParse).use(remarkGfm).parse(stripListMarker(sourceText)) as Root;
  const parts: string[] = [];
  for (const node of tree.children) {
    speakNode(node, pronunciation, parts);
  }
  return tidy(parts.join(" "));
}

/** Tables are announced, not read (row-by-row reading is E4-4, P2). */
export function announceTable(table: Table): string {
  const rows = table.children.length;
  const columns = rows > 0 ? table.children[0].children.length : 0;
  return "Table, " + plural(rows, "row") + ", " + plural(columns, "column") + ".";
}

export function plural(count: number, word: string): string {
  return count + " " + word + (count === 1 ? "" : "s");
}

function speakNode(node: RootContent, pronunciation: Record<string, string>, parts: string[]): void {
  switch (node.type) {
    case "heading":
    case "paragraph": {
      parts.push(endSentence(speakInline(node.children, pronunciation)));
      return;
    }
    case "blockquote":
    case "list":
    case "listItem": {
      for (const child of node.children) {
        speakNode(child, pronunciation, parts);
      }
      return;
    }
    case "table":
      parts.push(announceTable(node));
      return;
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
function speakInline(nodes: PhrasingContent[], pronunciation: Record<string, string>, before = ""): string {
  const parts: string[] = [];
  let written = before;
  for (const node of nodes) {
    parts.push(speakPhrasing(node, pronunciation, written));
    written = (written + writtenText(node)).slice(-100);
  }
  return parts.join("");
}

function writtenText(node: PhrasingContent): string {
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

function speakPhrasing(node: PhrasingContent, pronunciation: Record<string, string>, before: string): string {
  switch (node.type) {
    case "text":
      return applyPronunciation(replaceSymbols(hideInText(node.value, before)), pronunciation);
    case "emphasis":
    case "strong":
    case "delete":
      return speakInline(node.children, pronunciation, before);
    case "inlineCode":
      return announcesSecret(before) && !isPlainSetting(node.value) ? HIDDEN : speakInlineCode(node.value, pronunciation);
    case "link": {
      const text = speakInline(node.children, pronunciation).trim();
      if (text.length === 0 || looksLikeUrl(text) || text === node.url) {
        return "link";
      }
      return text;
    }
    case "linkReference":
      return speakInline(node.children, pronunciation);
    case "image":
    case "imageReference":
      return applyPronunciation(hideSecrets(node.alt ?? "", true), pronunciation);
    case "break":
      return " ";
    case "html":
    case "footnoteReference":
      return "";
    default:
      return "";
  }
}

/**
 * Inline code: identifiers and dotted names are spoken as words (`OrderService.GetById` -> "Order Service Get By I D");
 * anything else has its symbols dropped.
 */
export function speakInlineCode(code: string, pronunciation: Record<string, string>): string {
  const trimmed = hideSecrets(code.trim());
  const whole = lookUpWord(trimmed, pronunciation);
  if (whole !== undefined) {
    return whole;
  }
  if (/^[\p{L}_@][\p{L}\p{M}\w.]*(\(\))?$/u.test(trimmed)) {
    return speakDottedName(trimmed.replace(/^this\.|\(\)$/g, ""), pronunciation);
  }
  const tokens = trimmed.match(/\.?[\p{L}_][\p{L}\p{M}\w]*(?:\.[\p{L}_][\p{L}\p{M}\w]*)*|\d+(\.\d+)?/gu);
  if (tokens === null) {
    return "";
  }
  const spoken: string[] = [];
  for (const token of tokens) {
    spoken.push(/^\d/.test(token) ? token : speakDottedName(token.replace(/^this\./, ""), pronunciation));
  }
  return spoken.join(" ");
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

function endSentence(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return "";
  }
  return /[.!?:;]$/.test(trimmed) ? trimmed : trimmed + ".";
}

function tidy(text: string): string {
  return text.replace(/\s+/g, " ").replace(/\s+([.,!?:;])/g, "$1").trim();
}
