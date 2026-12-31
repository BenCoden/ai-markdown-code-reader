import { readFile } from "node:fs/promises";
import * as path from "node:path";
import { Language, Parser } from "web-tree-sitter";
import type { Node, Tree } from "web-tree-sitter";
import type { SourceMarks } from "../SourceMarks";
import { hideInBrokenCode, hideUnfinishedText } from "./CSharpSecrets";

/** The parsed code. Call `dispose` when done; the tree lives outside JavaScript's memory. */
export interface ParsedCSharp {
  /** Top-level nodes of the snippet, without any wrapper added to make it parse. */
  nodes: Node[];
  /** Characters in front of the snippet. */
  prefixLength: number;
  /** Characters the parser could not make sense of. 0 when the snippet is valid. */
  errorSize: number;
  dispose(): void;
}

interface Wrapping {
  prefix: string;
  suffix: string;
  /** How many wrapper declarations surround the snippet. */
  depth: number;
}

/** A snippet can be a whole file or statements, the inside of a class, or the inside of a method. */
const WRAPPINGS: readonly Wrapping[] = [
  { prefix: "", suffix: "", depth: 0 },
  { prefix: "class __W {\n", suffix: "\n}", depth: 1 },
  { prefix: "class __W { void __M() {\n", suffix: "\n} }", depth: 2 }
];

/** Snippets are often cut off, so up to this many closing braces are added. */
const MAX_MISSING_BRACES = 3;

/** Inside a class, `if (ready) { }` parses as a constructor called "if". */
const STATEMENT_KEYWORDS = new Set(["if", "for", "foreach", "while", "switch", "using", "lock", "catch", "fixed"]);

/** Parses C# files and partial snippets (requirements section 10.5). */
export class CSharpParser {
  private constructor(private readonly parser: Parser) {}

  /** `folder` holds web-tree-sitter.wasm and tree-sitter-c_sharp.wasm (the build copies both to dist). */
  static async load(folder: string): Promise<CSharpParser> {
    await Parser.init({
      locateFile: function locateFile(name: string): string {
        return path.join(folder, name);
      }
    });
    const language = await Language.load(await readFile(path.join(folder, "tree-sitter-c_sharp.wasm")));
    const parser = new Parser();
    parser.setLanguage(language);
    return new CSharpParser(parser);
  }

  /** Tries the snippet as it is, then wrapped, and keeps the reading with the fewest errors. */
  parse(code: string, marks?: SourceMarks): ParsedCSharp | undefined {
    const unfinished = hideUnfinishedText(code);
    marks?.changedTo(code, unfinished);
    const parsed = this.parseSafely(blankPlaceholders(unfinished), marks);
    marks?.changed([{ start: 0, end: 0, length: parsed?.prefixLength ?? 0 }]);
    return parsed;
  }

  private parseSafely(source: string, marks: SourceMarks | undefined): ParsedCSharp | undefined {
    const parsed = this.parseBest(source);
    if (parsed === undefined || parsed.errorSize === 0) {
      return parsed;
    }
    // What a text belongs to can be lost in broken code, so the plain cases are hidden before it is parsed.
    const safe = hideInBrokenCode(source);
    if (safe === source) {
      return parsed;
    }
    parsed.dispose();
    marks?.changedTo(source, safe);
    return this.parseBest(safe);
  }

  private parseBest(source: string): ParsedCSharp | undefined {
    let best: ParsedCSharp | undefined;
    for (let braces = 0; braces <= MAX_MISSING_BRACES; braces++) {
      for (const wrapping of WRAPPINGS) {
        const candidate = this.parseWrapped(source + "\n" + "}".repeat(braces), wrapping);
        if (candidate === undefined) {
          continue;
        }
        if (best !== undefined && candidate.errorSize >= best.errorSize) {
          candidate.dispose();
          continue;
        }
        best?.dispose();
        best = candidate;
        if (best.errorSize === 0) {
          return best;
        }
      }
    }
    return best;
  }

  private parseWrapped(source: string, wrapping: Wrapping): ParsedCSharp | undefined {
    const tree = this.parser.parse(wrapping.prefix + source + wrapping.suffix);
    if (tree === null) {
      return undefined;
    }
    const nodes = unwrap(tree, wrapping.depth);
    if (nodes === undefined || hasStatementAsConstructor(nodes)) {
      tree.delete();
      return undefined;
    }
    return {
      nodes,
      prefixLength: wrapping.prefix.length,
      errorSize: errorSize(tree.rootNode),
      dispose: function dispose(): void {
        tree.delete();
      }
    };
  }
}

/** The nodes inside the wrapper, or undefined when the snippet broke out of it. */
function unwrap(tree: Tree, depth: number): Node[] | undefined {
  let nodes = tree.rootNode.namedChildren;
  for (let level = 0; level < depth; level++) {
    const body = nodes.length === 1 ? nodes[0].childForFieldName("body") : null;
    if (body === null) {
      return undefined;
    }
    nodes = body.namedChildren;
  }
  return nodes;
}

function hasStatementAsConstructor(nodes: Node[]): boolean {
  for (const node of nodes) {
    if (node.type === "constructor_declaration" && STATEMENT_KEYWORDS.has(node.childForFieldName("name")?.text ?? "")) {
      return true;
    }
  }
  return false;
}

function errorSize(node: Node): number {
  if (node.isMissing) {
    return 1;
  }
  if (node.isError) {
    return Math.max(1, node.endIndex - node.startIndex);
  }
  if (!node.hasError) {
    return 0;
  }
  let size = 0;
  for (const child of node.children) {
    size += errorSize(child);
  }
  // A missing name is flagged on its parent only.
  return Math.max(1, size);
}

/** "..." standing in for left-out code isn't C#. Blanks it without moving anything else. */
function blankPlaceholders(code: string): string {
  return code.replace(/^[ \t]*\.\.\.[ \t]*$/gm, blank).replace(/\{\s*\.\.\.\s*\}/g, blankInsideBraces);
}

function blank(text: string): string {
  return " ".repeat(text.length);
}

function blankInsideBraces(text: string): string {
  return text.replace("...", "   ");
}
