import { SaxesParser } from "saxes";
import type { SourceMarks } from "../SourceMarks";
import type { SourceSpan } from "../types";

export interface XmlElement {
  name: string;
  attributes: Array<[string, string]>;
  children: XmlElement[];
  /** Everything between the tags in order, also text and comments. */
  content: XmlContent[];
  /** Where the name and the attributes are in the parsed text, when that is asked for. */
  nameSpan?: SourceSpan;
  attributeSpans?: Map<string, { name: SourceSpan; value: SourceSpan }>;
}

export type XmlContent = { kind: "element"; element: XmlElement } | { kind: "text" | "comment" | "cdata"; text: string; span?: SourceSpan };

/**
 * Parses XML with a best effort (requirements E6-4): several roots, missing end tags and stray characters
 * are fine. Returns the top-level elements, and never throws.
 */
export function parseXml(xml: string): XmlElement[] {
  const roots: XmlElement[] = [];
  for (const item of parseXmlContent(xml)) {
    if (item.kind === "element") {
      roots.push(item.element);
    }
  }
  return roots;
}

/** The same, with the text and comments around the elements. Blank text is left out. `marks` asks for places. */
export function parseXmlContent(xml: string, marks?: SourceMarks): XmlContent[] {
  const top: XmlContent[] = [];
  const open: XmlElement[] = [];
  const parser = new SaxesParser({ fragment: true });
  const source = escapeLooseSymbols(xml, marks);
  let nameSpan: SourceSpan | undefined;
  let attributeSpans: XmlElement["attributeSpans"];

  function add(item: XmlContent): void {
    (open.length === 0 ? top : open[open.length - 1].content).push(item);
  }

  function addText(kind: "text" | "comment" | "cdata", text: string, written: string, end: number): void {
    if (text.trim().length > 0) {
      add({ kind, text, span: marks === undefined ? undefined : findSpan(source, written, end) });
    }
  }

  parser.on("error", function ignoreError(): void {
    // The parser carries on after an error once it has a handler.
  });
  if (marks !== undefined) {
    parser.on("opentagstart", function startElement(tag): void {
      const start = source.lastIndexOf("<" + tag.name, parser.position) + 1;
      nameSpan = { start, end: start + tag.name.length };
      attributeSpans = new Map();
    });
    parser.on("attribute", function readAttribute(attribute): void {
      const spans = findAttribute(source, attribute.name, parser.position);
      if (spans !== undefined) {
        attributeSpans?.set(attribute.name, spans);
      }
    });
  }
  parser.on("opentag", function openElement(tag): void {
    const element: XmlElement = { name: tag.name, attributes: Object.entries(tag.attributes), children: [], content: [], nameSpan, attributeSpans };
    open[open.length - 1]?.children.push(element);
    add({ kind: "element", element });
    open.push(element);
  });
  parser.on("closetag", function closeElement(): void {
    open.pop();
  });
  parser.on("text", function readText(text): void {
    // An end tag without a start comes in as text.
    addText("text", text.replace(/<\/[\w:.-]+\s*>/g, " "), text, source.charAt(parser.position - 1) === "<" ? parser.position - 1 : source.length);
  });
  parser.on("comment", function readComment(text): void {
    addText("comment", text, text, parser.position - 2);
  });
  parser.on("cdata", function readData(text): void {
    addText("cdata", text, text, parser.position - 3);
  });

  try {
    parser.write(source).close();
  } catch {
    // Keep what was read so far.
  }
  return top;
}

/** Without the space around it. Undefined when it isn't written as it is read, as with `&amp;`. */
function findSpan(source: string, text: string, end: number): SourceSpan | undefined {
  const start = end - text.length;
  if (start < 0 || source.slice(start, end) !== text) {
    return undefined;
  }
  return { start: end - text.trimStart().length, end: start + text.trimEnd().length };
}

/** `name="value"` with the closing quote right before `end`. */
function findAttribute(source: string, name: string, end: number): { name: SourceSpan; value: SourceSpan } | undefined {
  const quote = source.charAt(end - 1);
  if (quote !== "\"" && quote !== "'") {
    return undefined;
  }
  const start = source.lastIndexOf(quote, end - 2) + 1;
  const nameEnd = source.lastIndexOf("=", start - 1);
  const nameStart = source.lastIndexOf(name, nameEnd - name.length);
  if (nameStart < 0 || !/^\s*=\s*$/.test(source.slice(nameStart + name.length, start - 1))) {
    return undefined;
  }
  return { name: { start: nameStart, end: nameStart + name.length }, value: { start, end: end - 1 } };
}

/** A comment or CDATA without an end runs to the end, or a long row of them would take seconds. */
const LOOSE_SYMBOLS = /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|&(?!(?:#\d+|#x[\da-f]+|[a-z][\w.-]*);)|<(?![A-Za-z_:/!?])/gi;

/** A plain `&` or `<` in text is common and not valid. The parser drops what follows it, so it is escaped first. */
export function escapeLooseSymbols(xml: string, marks?: SourceMarks): string {
  function escape(found: string): string {
    // Comments and CDATA may have them as they are.
    return found === "&" ? "&amp;" : found === "<" ? "&lt;" : found;
  }
  return marks === undefined ? xml.replace(LOOSE_SYMBOLS, escape) : marks.replace(xml, LOOSE_SYMBOLS, escape);
}

/** Element names in order of appearance, outside comments, for text the parser gets nothing from. */
export function findElementNames(xml: string): string[] {
  const names: string[] = [];
  for (const match of xml.replace(/<!--[\s\S]*?(-->|$)/g, "").matchAll(/<\s*([A-Za-z_][\w:.-]*)/g)) {
    names.push(match[1]);
  }
  return names;
}
