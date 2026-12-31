import type { InlineCode, Nodes } from "mdast";
import type { BlockModel } from "../markdown/types";
import type { ReadLevel, SpeechUnit, SpokenToken } from "./types";
import { lookUpWord } from "./Names";
import { parseProse, plural, speakInlineCode, speakProse } from "./ProseSpeaker";
import { hideSecrets } from "./Secrets";
import { speakTable, speakTableRow } from "./TableSpeaker";
import type { TableReading } from "./TableSpeaker";
import { SourceMarks } from "./SourceMarks";
import { splitSpeech } from "./SpeechParts";
import { DEFAULT_CSHARP_SETTINGS } from "./csharp/CSharpOptions";
import type { CSharpOptions, CSharpSettings } from "./csharp/CSharpOptions";
import type { CSharpParser } from "./csharp/CSharpParser";
import { speakCSharpFull } from "./csharp/CSharpFull";
import { speakInlineCSharp } from "./csharp/CSharpInline";
import { speakCSharpSignatures } from "./csharp/CSharpSignatures";
import { speakCSharpSummary } from "./csharp/CSharpSummary";
import { speakXmlFull } from "./xml/XmlFull";
import { DEFAULT_XML_SETTINGS } from "./xml/XmlOptions";
import type { XmlOptions, XmlSettings } from "./xml/XmlOptions";
import { speakXmlSummary } from "./xml/XmlSummary";

export interface PlannerOptions {
  pronunciation: Record<string, string>;
  codeDefaultLevel: "skip" | "summary" | "signatures" | "full";
  codeOtherLanguages: "announce" | "silent";
  /** "labels" when left out. */
  tables?: TableReading;
  /** Undefined when it could not be loaded; C# blocks are then announced by their line count. */
  csharpParser?: CSharpParser;
  /** The default settings when left out. */
  csharp?: CSharpSettings;
  xml?: XmlSettings;
}

const LANGUAGE_NAMES: Record<string, string> = { csharp: "C#", xml: "XML" };

/**
 * Turns a block into the text that will be synthesized. Returns undefined for blocks that are skipped silently.
 */
export function planBlock(block: BlockModel, options: PlannerOptions, level?: ReadLevel): SpeechUnit | undefined {
  let tokens: SpokenToken[] | undefined;
  let spokenText: string;
  let unitLevel: ReadLevel = level ?? "full";

  if (block.kind === "code") {
    const code = speakCode(block, options, level);
    if (code === undefined) {
      return undefined;
    }
    spokenText = code.text;
    unitLevel = code.level;
  } else {
    spokenText = speakText(block, options);
  }

  if (spokenText.length === 0) {
    return undefined;
  }
  return {
    blockId: block.id,
    level: unitLevel,
    spokenText,
    parts: splitSpeech(spokenText),
    segments: [{ text: spokenText, source: { start: 0, end: block.sourceText.length }, pauseAfterMs: 400 }],
    tokens(): SpokenToken[] {
      tokens ??= findTokens(block, options, unitLevel, spokenText);
      return tokens;
    }
  };
}

/** Speaks the block once more, now with a mark behind each token. */
function findTokens(block: BlockModel, options: PlannerOptions, level: ReadLevel, spokenText: string): SpokenToken[] {
  const marks = new SourceMarks();
  if (block.kind !== "code") {
    return marks.resolve(speakText(block, options, marks), spokenText);
  }
  marks.begin(block.code ?? "");
  return marks.resolve(speakDetails(block, options, level, marks) ?? "", spokenText);
}

function speakText(block: BlockModel, options: PlannerOptions, marks?: SourceMarks): string {
  const places = marks === undefined ? [] : codePlaces(block.row ?? block.table?.children[0] ?? parseProse(block.sourceText));
  const reading = options.tables ?? "labels";
  if (block.table === undefined) {
    return speakProse(block.sourceText, options.pronunciation, speakCode);
  }
  return block.row === undefined
    ? speakTable(block.table, reading, options.pronunciation, speakCode)
    : speakTableRow(block.table, block.row, reading, options.pronunciation, speakCode);

  function speakCode(node: InlineCode): string {
    // A row is read with the names of its columns. Those are in another block.
    const code = places.indexOf(placeOf(node));
    marks?.begin(node.value, code);
    return speakInline(node.value, options, code < 0 ? undefined : marks);
  }
}

/** Where each piece of inline code in a block starts. */
function codePlaces(node: Nodes): number[] {
  if (node.type === "inlineCode") {
    return [placeOf(node)];
  }
  return "children" in node ? (node.children as Nodes[]).flatMap(codePlaces) : [];
}

function placeOf(node: InlineCode): number {
  return node.position?.start.offset ?? -1;
}

/** A word of your own list wins, also when it has operators in it. */
function speakInline(code: string, options: PlannerOptions, marks?: SourceMarks): string {
  const csharp = csharpOptions(options);
  if (options.csharpParser !== undefined && lookUpWord(code.trim(), options.pronunciation) === undefined) {
    const safe = hideSecrets(code);
    const spoken = speakInlineCSharp(safe, options.csharpParser, { ...csharp, marks: safe === code ? marks : undefined });
    if (spoken !== undefined) {
      return spoken;
    }
  }
  marks?.restart();
  return speakInlineCode(code, options.pronunciation, csharp.readAsyncSuffix, marks);
}

/** The level buttons a code block shows (E5-1, E6-1). Other languages have none. */
export function codeLevels(language: string | undefined): ReadLevel[] {
  if (language === "csharp") {
    return ["summary", "signatures", "full"];
  }
  if (language === "xml") {
    return ["summary", "full"];
  }
  return [];
}

/**
 * The level to read: the clicked button's level, else the `code.defaultLevel` setting.
 * A level the language doesn't have falls back to Summary.
 */
export function resolveCodeLevel(language: string | undefined, requested: ReadLevel | undefined, defaultLevel: PlannerOptions["codeDefaultLevel"]): ReadLevel {
  const wanted: ReadLevel = requested ?? (defaultLevel === "skip" ? "summary" : defaultLevel);
  return codeLevels(language).includes(wanted) ? wanted : "summary";
}

function speakCode(block: BlockModel, options: PlannerOptions, level: ReadLevel | undefined): { text: string; level: ReadLevel } | undefined {
  if (block.language === "csharp" || block.language === "xml") {
    // "skip" silences code while reading through; a level button still reads the block.
    if (options.codeDefaultLevel === "skip" && level === undefined) {
      return undefined;
    }
    const resolved = resolveCodeLevel(block.language, level, options.codeDefaultLevel);
    return { text: speakDetails(block, options, resolved) ?? speakCodeSummary(block, options), level: resolved };
  }
  const text = speakOtherCode(block, options);
  return text === undefined ? undefined : { text, level: "summary" };
}

/** Signatures and Full. Undefined when there is nothing to read at that level; the summary is read then. */
function speakDetails(block: BlockModel, options: PlannerOptions, level: ReadLevel, marks?: SourceMarks): string | undefined {
  if (block.language === "xml" && level === "full") {
    return speakXmlFull(block.code ?? "", { ...xmlOptions(options), marks });
  }
  if (block.language !== "csharp" || options.csharpParser === undefined || level === "summary") {
    return undefined;
  }
  const speak = level === "full" ? speakCSharpFull : speakCSharpSignatures;
  return speak(block.code ?? "", options.csharpParser, { ...csharpOptions(options), marks });
}

/** Summary level. Code that can't be understood gets the block's shape. */
function speakCodeSummary(block: BlockModel, options: PlannerOptions): string {
  if (block.language === "csharp" && options.csharpParser !== undefined) {
    const summary = speakCSharpSummary(block.code ?? "", options.csharpParser, csharpOptions(options));
    if (summary !== undefined) {
      return summary;
    }
  }
  if (block.language === "xml") {
    const summary = speakXmlSummary(block.code ?? "", xmlOptions(options));
    if (summary !== undefined) {
      return summary;
    }
  }
  const lines = plural(block.lineCount ?? 0, "line");
  return LANGUAGE_NAMES[block.language ?? ""] + " code block, " + lines + ".";
}

function csharpOptions(options: PlannerOptions): CSharpOptions {
  return { ...(options.csharp ?? DEFAULT_CSHARP_SETTINGS), words: options.pronunciation };
}

function xmlOptions(options: PlannerOptions): XmlOptions {
  return { ...(options.xml ?? DEFAULT_XML_SETTINGS), words: options.pronunciation };
}

function speakOtherCode(block: BlockModel, options: PlannerOptions): string | undefined {
  const lines = plural(block.lineCount ?? 0, "line");
  if (options.codeOtherLanguages === "silent") {
    return undefined;
  }
  const name = block.fenceInfo !== undefined && block.fenceInfo.length > 0 ? languageName(block.fenceInfo) : "Untagged";
  return name + " code block, " + lines + ", skipped.";
}

function languageName(fenceInfo: string): string {
  const tag = fenceInfo.trim().split(/\s+/)[0];
  const known: Record<string, string> = {
    js: "JavaScript",
    javascript: "JavaScript",
    ts: "TypeScript",
    typescript: "TypeScript",
    py: "Python",
    python: "Python",
    sql: "SQL",
    json: "JSON",
    sh: "Shell",
    bash: "Bash",
    powershell: "PowerShell",
    ps1: "PowerShell",
    yaml: "YAML",
    yml: "YAML",
    html: "HTML",
    css: "CSS"
  };
  return known[tag.toLowerCase()] ?? tag;
}
