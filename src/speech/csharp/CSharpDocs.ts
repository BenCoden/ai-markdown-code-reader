import { SaxesParser } from "saxes";
import type { Node } from "web-tree-sitter";
import { mark, speakName } from "./CSharpOptions";
import type { CSharpOptions } from "./CSharpOptions";
import { replaceSymbols, speakInlineCode } from "../ProseSpeaker";
import { applyPronunciation } from "../Pronunciation";
import { announcesSecret, HIDDEN, hideSecrets } from "../Secrets";
import { escapeLooseSymbols } from "../xml/XmlParser";

/** The parts of an XML documentation comment that are read, as sentences. */
export interface CSharpDocs {
  summary: string;
  /** "Parameter id: The order's number." and "Returns: The order." */
  details: string[];
}

interface Section {
  tag: string;
  name: string;
  text: string;
}

/** Tags whose content is code or a list of its own, so it isn't part of the sentence around it. */
const SKIPPED_TAGS = new Set(["code", "example"]);

/** Reads `///` and `/** ... *\/` comments (requirements section 10.3). Broken tags are read with a best effort. */
export function speakDocs(comment: Node, options: CSharpOptions): CSharpDocs {
  const docs: CSharpDocs = { summary: "", details: [] };
  for (const section of readSections(stripMarkers(comment.text), options)) {
    const spoken = endSentence(section.text);
    if (spoken.length === 0) {
      continue;
    }
    const text = mark(spoken, comment, options);
    if (section.tag === "summary") {
      docs.summary = text;
    } else if (section.tag === "param") {
      docs.details.push("Parameter " + speakName(section.name, options) + ": " + text);
    } else if (section.tag === "returns") {
      docs.details.push("Returns: " + text);
    }
  }
  return docs;
}

function stripMarkers(comment: string): string {
  return comment.replace(/^\s*\/\*\*|\*\/\s*$/g, "").replace(/^[ \t]*(?:\/\/\/|\*)/gm, "");
}

/** The top-level tags with their text. A comment without any tag counts as a summary. */
function readSections(xml: string, options: CSharpOptions): Section[] {
  const loose: Section = { tag: "summary", name: "", text: "" };
  const sections: Section[] = [];
  const open: string[] = [];
  const parser = new SaxesParser<{ fragment: true; xmlns: false }>({ fragment: true, xmlns: false });

  function add(text: string): void {
    if (open.some(isSkipped)) {
      return;
    }
    const section = open.length === 0 ? loose : sections[sections.length - 1];
    section.text += text;
  }

  parser.on("error", function ignoreError(): void {
    // The parser carries on after an error once it has a handler.
  });
  parser.on("opentag", function openTag(tag): void {
    open.push(tag.name);
    if (open.length === 1) {
      sections.push({ tag: tag.name, name: tag.attributes.name ?? "", text: "" });
      return;
    }
    if (tag.isSelfClosing) {
      add(speakReference(tag.attributes, options));
    } else if (tag.name === "para" || tag.name === "item") {
      add(" ");
    }
  });
  parser.on("closetag", function closeTag(): void {
    open.pop();
  });
  parser.on("text", function readText(text): void {
    if (open[open.length - 1] === "c" && announcesSecret(sections[sections.length - 1]?.text ?? "")) {
      add(HIDDEN);
      return;
    }
    add(open[open.length - 1] === "c" ? speakInlineCode(text, options.words, options.readAsyncSuffix) : applyPronunciation(replaceSymbols(hideSecrets(text, true)), options.words));
  });

  try {
    parser.write(escapeLooseSymbols(xml)).close();
  } catch {
    // Keep what was read so far.
  }
  return sections.length === 0 ? [loose] : sections;
}

function isSkipped(tag: string): boolean {
  return SKIPPED_TAGS.has(tag);
}

/** `<see cref="T:Shop.OrderService"/>` -> "Order Service", `<paramref name="id"/>` -> "id". */
function speakReference(attributes: Record<string, string>, options: CSharpOptions): string {
  if (attributes.cref !== undefined) {
    const path = attributes.cref.replace(/^[A-Z]:/, "").replace(/[({<`].*$/, "");
    return speakName(path.slice(path.lastIndexOf(".") + 1), options);
  }
  if (attributes.href !== undefined) {
    return "link";
  }
  return speakName(attributes.name ?? attributes.langword ?? "", options);
}

function endSentence(text: string): string {
  const tidy = text.replace(/\s+/g, " ").replace(/\s+([.,!?:;])(?=\s|$)/g, "$1").trim();
  return tidy.length === 0 || /[.!?]$/.test(tidy) ? tidy : tidy.replace(/[:;,]$/, "") + ".";
}
