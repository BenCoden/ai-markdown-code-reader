import type { Node } from "web-tree-sitter";
import { mark, markToken, speakName } from "./CSharpOptions";
import type { CSharpOptions } from "./CSharpOptions";
import { speakDottedName } from "../Names";
import { speakDocs } from "./CSharpDocs";
import type { CSharpDocs } from "./CSharpDocs";
import { hasToken, partsOf } from "./CSharpExpressions";
import type { CSharpParser } from "./CSharpParser";
import { returnsValue, speakAttributes, speakMember, speakTypeDeclaration, TYPE_KINDS } from "./CSharpSignature";
import { isDocumentation, NO_DOCS, speakEnum } from "./CSharpSignatures";
import { hasFieldModifier } from "./CSharpSummary";
import { sentence, speakBody, speakConstructorCall, speakStatements } from "./CSharpStatements";

const ACCESSORS = ["get", "set", "init", "add", "remove"];

/**
 * Full level (requirements section 10.4): every declaration and statement in source order.
 * Undefined when the code can't be understood.
 */
export function speakCSharpFull(code: string, parser: CSharpParser, options: CSharpOptions): string | undefined {
  const parsed = parser.parse(code, options.marks);
  if (parsed === undefined) {
    return undefined;
  }
  try {
    if (parsed.errorSize > code.length / 2) {
      return undefined;
    }
    const sentences: string[] = [];
    speakNodes(parsed.nodes, undefined, options, sentences);
    return sentences.length === 0 ? undefined : "C# code block. " + sentences.join(" ");
  } catch (error) {
    if (error instanceof RangeError) {
      // Thousands of levels deep. The other levels don't go that far down.
      return undefined;
    }
    throw error;
  } finally {
    parsed.dispose();
  }
}

/** A method inside a method: its declaration, then its statements. */
export function speakLocalFunction(node: Node, options: CSharpOptions, sentences: string[]): void {
  speakDocumented(node, NO_DOCS, options, sentences);
}

/** Declarations and statements in source order. `parent` is the type they are in. */
function speakNodes(nodes: Node[], parent: Node | undefined, options: CSharpOptions, sentences: string[]): void {
  let docs = NO_DOCS;
  let statements: Node[] = [];
  let isAfterUsing = false;
  let isAfterType = false;

  function finishStatements(): void {
    speakStatements(statements, options, sentences);
    statements = [];
  }

  for (const node of nodes) {
    if (isDocumentation(node)) {
      docs = speakDocs(node, options);
      continue;
    }
    if (node.type === "using_directive") {
      if (!isAfterUsing) {
        finishStatements();
        sentences.push("Usings skipped.");
      }
      isAfterUsing = true;
      continue;
    }
    isAfterUsing = false;
    const declared = node.type === "global_statement" && isDeclaration(node.namedChildren[0]) ? node.namedChildren[0] : node;
    if (!isDeclaration(declared)) {
      // Comments, regions and statements. They stay together, so what ends a block can be said between them.
      statements.push(node);
      continue;
    }
    finishStatements();
    if (isAfterType && parent !== undefined && TYPE_KINDS[declared.type] === undefined) {
      sentences.push(sentence("back in " + TYPE_KINDS[parent.type].toLowerCase() + " " + speakName(parent.childForFieldName("name")?.text ?? "", options)));
    }
    isAfterType = TYPE_KINDS[declared.type] !== undefined;
    speakDeclaration(declared, docs, parent, options, sentences);
    docs = NO_DOCS;
  }
  finishStatements();
}

function isDeclaration(node: Node | undefined): node is Node {
  if (node === undefined) {
    return false;
  }
  return node.type.endsWith("_declaration") || node.type === "local_function_statement" || (node.type === "local_declaration_statement" && hasFieldModifier(node))
    || (node.type === "ERROR" && node.namedChildren.some(isDeclaration));
}

function speakDeclaration(node: Node, docs: CSharpDocs, parent: Node | undefined, options: CSharpOptions, sentences: string[]): void {
  switch (node.type) {
    case "namespace_declaration":
    case "file_scoped_namespace_declaration": {
      const name = node.childForFieldName("name");
      const spoken = name === null ? "" : mark(speakDottedName(name.text, options.words), name, options);
      sentences.push(sentence(markToken("namespace", node, "namespace", options) + " " + spoken));
      const body = node.childForFieldName("body");
      speakNodes(body === null ? partsAfterName(node) : body.namedChildren, undefined, options, sentences);
      return;
    }
    case "ERROR":
      speakNodes(node.namedChildren, parent, options, sentences);
      return;
    case "enum_declaration":
      sentences.push(...withDocs(node, speakEnum(node, options, true), docs, options));
      return;
    default:
      speakDocumented(node, docs, options, sentences);
  }
}

/** Newer parsers put what follows `namespace Shop;` inside it, next to its name. */
function partsAfterName(node: Node): Node[] {
  return node.namedChildren.slice(1);
}

/** Documentation, attributes, the declaration, and then what is in it. */
function speakDocumented(node: Node, docs: CSharpDocs, options: CSharpOptions, sentences: string[]): void {
  if (TYPE_KINDS[node.type] !== undefined) {
    sentences.push(...withDocs(node, speakTypeDeclaration(node, options), docs, options));
    speakNodes(node.childForFieldName("body")?.namedChildren ?? [], node, options, sentences);
    return;
  }
  const spoken = speakMember(node, options, true);
  if (spoken === undefined) {
    return;
  }
  sentences.push(...withDocs(node, spoken, docs, options));
  const call = node.type === "constructor_declaration" ? speakConstructorCall(node, options) : undefined;
  if (call !== undefined) {
    sentences.push(call);
  }
  speakBody(node.childForFieldName("body"), returnsValue(node), options, sentences);
  if (node.type === "indexer_declaration") {
    const value = node.childForFieldName("value");
    speakBody(value?.type === "arrow_expression_clause" ? value : null, true, options, sentences);
  }
  speakAccessors(node.childForFieldName("accessors"), options, sentences);
}

/** "Get: Return total." Accessors without a body, as in `{ get; set; }`, say nothing new. */
function speakAccessors(list: Node | null, options: CSharpOptions, sentences: string[]): void {
  for (const accessor of list === null ? [] : partsOf(list)) {
    const body = accessor.childForFieldName("body");
    if (body === null) {
      continue;
    }
    const kind = ACCESSORS.find(function isKind(name) { return hasToken(accessor, name); }) ?? "";
    const before = sentences.length;
    speakBody(body, kind === "get", options, sentences);
    sentences.splice(before, 0, sentence(markToken(kind, accessor, kind, options), ":"));
    if (sentences.length === before + 1) {
      sentences.push("Do nothing.");
    }
  }
}

function withDocs(node: Node, spoken: string, docs: CSharpDocs, options: CSharpOptions): string[] {
  return [...(docs.summary.length === 0 ? [] : [docs.summary]), ...speakAttributes(node, options), spoken, ...docs.details];
}
