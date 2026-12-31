import type { Node } from "web-tree-sitter";
import { speakIdentifier } from "../Names";
import type { SourceMarks } from "../SourceMarks";

/** The `readAloud.csharp.*` settings. */
export interface CSharpSettings {
  /** Read `public`, `private`, `protected` and `internal`. */
  readAccessModifiers: boolean;
  attributes: "name" | "full" | "skip";
  /** When "After the if." is said. "nested" leaves it out after an `if` that only leaves the method or loop. */
  blockEndMarkers: "none" | "nested" | "always";
  /** Read the "Async" at the end of names. */
  readAsyncSuffix: boolean;
}

/** What every C# speaker needs: the settings and the pronunciation list. */
export interface CSharpOptions extends CSharpSettings {
  words: Record<string, string>;
  /** Set to find out which token each word comes from. */
  marks?: SourceMarks;
}

export const DEFAULT_CSHARP_SETTINGS: CSharpSettings = { readAccessModifiers: false, attributes: "name", blockEndMarkers: "nested", readAsyncSuffix: true };

/** Speaks a name from the code: `GetByIdAsync` -> "Get By I D Async". */
export function speakName(name: string, options: CSharpOptions): string {
  return speakIdentifier(options.readAsyncSuffix ? name : name.replace(/(?<=\w)Async$/, ""), options.words);
}

/** Speaks a node that is a name. */
export function speakNode(node: Node | null | undefined, options: CSharpOptions): string {
  return node ? mark(speakName(node.text, options), node, options) : "";
}

/** Says that these words are how `node` is spoken. */
export function mark(spoken: string, node: Node, options: CSharpOptions): string {
  return options.marks === undefined ? spoken : options.marks.add(spoken, node.startIndex, node.startIndex + node.text.trimEnd().length);
}

/** The same for a keyword or a symbol in `parent`. */
export function markToken(spoken: string, parent: Node, token: string, options: CSharpOptions): string {
  const child = options.marks === undefined ? undefined : parent.children.find(function isToken(node) { return node.type === token || (node.type === "modifier" && node.text === token); });
  return child === undefined ? spoken : mark(spoken, child, options);
}
