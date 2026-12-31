import type { Node } from "web-tree-sitter";
import { markToken, speakNode } from "./CSharpOptions";
import type { CSharpOptions } from "./CSharpOptions";
import { speakDocs } from "./CSharpDocs";
import type { CSharpDocs } from "./CSharpDocs";
import { speakExpression } from "./CSharpExpressions";
import type { CSharpParser } from "./CSharpParser";
import { speakAttributes, speakMember, speakTypeDeclaration, TYPE_KINDS } from "./CSharpSignature";
import { hasFieldModifier, listNames, speakStatementCount } from "./CSharpSummary";

export const NO_DOCS: CSharpDocs = { summary: "", details: [] };

/** What is read after the members around it. */
interface Later {
  types: Array<{ node: Node; docs: CSharpDocs }>;
  statements: Node[];
}

/**
 * Signatures level (requirements section 10.4): the declaration of every type and member with its documentation,
 * without what is inside methods. Undefined when the code can't be understood or declares nothing.
 */
export function speakCSharpSignatures(code: string, parser: CSharpParser, options: CSharpOptions): string | undefined {
  const parsed = parser.parse(code, options.marks);
  if (parsed === undefined) {
    return undefined;
  }
  try {
    if (parsed.errorSize > code.length / 2) {
      return undefined;
    }
    const sentences: string[] = [];
    speakNodes(parsed.nodes, options, sentences);
    return sentences.length === 0 ? undefined : "C# code block. " + sentences.join(" ");
  } finally {
    parsed.dispose();
  }
}

/** Members in source order, then the types declared between them, so it stays clear which type a member is in. */
function speakNodes(nodes: Node[], options: CSharpOptions, sentences: string[]): void {
  const later: Later = { types: [], statements: [] };
  speakDeclarations(nodes, options, sentences, later);
  for (const type of later.types) {
    speakTypeSignatures(type.node, type.docs, options, sentences);
  }
  if (later.statements.length > 0) {
    sentences.push(speakStatementCount(later.statements, options));
  }
}

function speakDeclarations(nodes: Node[], options: CSharpOptions, sentences: string[], later: Later): void {
  let docs = NO_DOCS;
  for (const node of nodes) {
    if (isDocumentation(node)) {
      docs = speakDocs(node, options);
      continue;
    }
    if (node.type === "comment" || node.type.startsWith("preproc_")) {
      continue;
    }
    speakDeclaration(node, docs, options, sentences, later);
    docs = NO_DOCS;
  }
}

function speakDeclaration(node: Node, docs: CSharpDocs, options: CSharpOptions, sentences: string[], later: Later): void {
  switch (node.type) {
    case "namespace_declaration":
      speakDeclarations(node.childForFieldName("body")?.namedChildren ?? [], options, sentences, later);
      return;
    case "file_scoped_namespace_declaration":
    case "ERROR":
      speakDeclarations(node.namedChildren, options, sentences, later);
      return;
    case "global_statement":
      for (const child of node.namedChildren) {
        speakDeclaration(child, docs, options, sentences, later);
      }
      return;
    case "empty_statement":
      return;
    default:
  }
  if (TYPE_KINDS[node.type] !== undefined) {
    later.types.push({ node, docs });
    return;
  }
  const isLocal = node.type === "local_declaration_statement" && !hasFieldModifier(node);
  const spoken = isLocal ? undefined : speakMember(node, options);
  if (spoken !== undefined) {
    pushDocumented(node, spoken, docs, options, sentences);
  } else if (node.type === "block" || node.type.endsWith("_statement")) {
    later.statements.push(node);
  }
}

function speakTypeSignatures(node: Node, docs: CSharpDocs, options: CSharpOptions, sentences: string[]): void {
  const body = node.childForFieldName("body")?.namedChildren ?? [];
  if (node.type === "enum_declaration") {
    pushDocumented(node, speakEnum(node, options, false), docs, options, sentences);
    return;
  }
  pushDocumented(node, speakTypeDeclaration(node, options), docs, options, sentences);
  speakNodes(body, options, sentences);
}

/** "Enum Status: Open, Closed." With documentation: "Enum Status. Open: Can still change. Closed." */
export function speakEnum(node: Node, options: CSharpOptions, readAll: boolean): string {
  const body = node.childForFieldName("body")?.namedChildren ?? [];
  const names: Node[] = [];
  const values: string[] = [];
  const documented: string[] = [];
  let hasDocs = false;
  let summary = "";
  for (const child of body) {
    if (isDocumentation(child)) {
      summary = speakDocs(child, options).summary;
    } else if (child.type === "enum_member_declaration") {
      const name = child.childForFieldName("name") ?? child;
      const value = readAll ? child.childForFieldName("value") : null;
      const spoken = speakNode(name, options) + (value === null ? "" : " " + markToken("equals", child, "=", options) + " " + speakExpression(value, options));
      names.push(name);
      values.push(spoken);
      documented.push(spoken + (summary.length === 0 ? "." : ": " + summary));
      hasDocs = hasDocs || summary.length > 0;
      summary = "";
    }
  }
  const head = speakTypeDeclaration(node, options);
  if (hasDocs) {
    return head + " " + documented.join(" ");
  }
  return names.length === 0 ? head : head.slice(0, -1) + ": " + (readAll ? values.join(", ") : listNames(names, options)) + ".";
}

/** The summary comes first, then attributes and the declaration, then its parameters and return value. */
function pushDocumented(node: Node, spoken: string, docs: CSharpDocs, options: CSharpOptions, sentences: string[]): void {
  if (docs.summary.length > 0) {
    sentences.push(docs.summary);
  }
  sentences.push(...speakAttributes(node, options), spoken, ...docs.details);
}

export function isDocumentation(node: Node): boolean {
  return node.type === "documentation_comment" || (node.type === "comment" && node.text.startsWith("/**"));
}
