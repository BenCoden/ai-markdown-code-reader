import { SaxesParser } from "saxes";

export interface XmlElement {
  name: string;
  attributes: Array<[string, string]>;
  children: XmlElement[];
  /** Everything between the tags in order, also text and comments. */
  content: XmlContent[];
}

export type XmlContent = { kind: "element"; element: XmlElement } | { kind: "text" | "comment" | "cdata"; text: string };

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

/** The same, with the text and comments around the elements. Blank text is left out. */
export function parseXmlContent(xml: string): XmlContent[] {
  const top: XmlContent[] = [];
  const open: XmlElement[] = [];
  const parser = new SaxesParser({ fragment: true });

  function add(item: XmlContent): void {
    (open.length === 0 ? top : open[open.length - 1].content).push(item);
  }

  function addText(kind: "text" | "comment" | "cdata", text: string): void {
    if (text.trim().length > 0) {
      add({ kind, text });
    }
  }

  parser.on("error", function ignoreError(): void {
    // The parser carries on after an error once it has a handler.
  });
  parser.on("opentag", function openElement(tag): void {
    const element: XmlElement = { name: tag.name, attributes: Object.entries(tag.attributes), children: [], content: [] };
    open[open.length - 1]?.children.push(element);
    add({ kind: "element", element });
    open.push(element);
  });
  parser.on("closetag", function closeElement(): void {
    open.pop();
  });
  parser.on("text", function readText(text): void {
    // An end tag without a start comes in as text.
    addText("text", text.replace(/<\/[\w:.-]+\s*>/g, " "));
  });
  parser.on("comment", function readComment(text): void {
    addText("comment", text);
  });
  parser.on("cdata", function readData(text): void {
    addText("cdata", text);
  });

  try {
    parser.write(escapeLooseSymbols(xml)).close();
  } catch {
    // Keep what was read so far.
  }
  return top;
}

/** A comment or CDATA without an end runs to the end, or a long row of them would take seconds. */
const LOOSE_SYMBOLS = /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|&(?!(?:#\d+|#x[\da-f]+|[a-z][\w.-]*);)|<(?![A-Za-z_:/!?])/gi;

/** A plain `&` or `<` in text is common and not valid. The parser drops what follows it, so it is escaped first. */
export function escapeLooseSymbols(xml: string): string {
  return xml.replace(LOOSE_SYMBOLS, function escape(found: string): string {
    // Comments and CDATA may have them as they are.
    return found === "&" ? "&amp;" : found === "<" ? "&lt;" : found;
  });
}

/** Element names in order of appearance, outside comments, for text the parser gets nothing from. */
export function findElementNames(xml: string): string[] {
  const names: string[] = [];
  for (const match of xml.replace(/<!--[\s\S]*?(-->|$)/g, "").matchAll(/<\s*([A-Za-z_][\w:.-]*)/g)) {
    names.push(match[1]);
  }
  return names;
}
