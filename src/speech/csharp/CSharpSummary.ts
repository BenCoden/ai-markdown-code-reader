import type { Node } from "web-tree-sitter";
import { speakCount } from "../Names";
import { speakName, speakNode } from "./CSharpOptions";
import type { CSharpOptions } from "./CSharpOptions";
import type { CSharpParser } from "./CSharpParser";
import { textWithoutSecrets } from "./CSharpSecrets";
import { speakMethod, TYPE_KINDS } from "./CSharpSignature";

type MemberKind = "constructor" | "method" | "property" | "field" | "event" | "indexer" | "operator" | "delegate" | "finalizer";

/** The order members are read in. */
const MEMBER_KINDS: readonly MemberKind[] = ["constructor", "method", "property", "field", "event", "indexer", "operator", "delegate", "finalizer"];

/** Longer lists end with "and 5 more". */
const MAX_NAMES = 10;

/** Words read from the first statement of a snippet. */
const MAX_STATEMENT_WORDS = 30;

/** A local variable can't have these, so such a line is a field shown without its class. */
const FIELD_MODIFIERS = new Set(["public", "private", "protected", "internal", "static", "readonly"]);

interface Outline {
  types: Node[];
  methods: Node[];
  members: Map<MemberKind, string[]>;
  statements: Node[];
  usings: number;
}

/**
 * Summary level (requirements section 10.4): type names, members and counts.
 * Undefined when the code can't be understood well enough to say something true about it.
 */
export function speakCSharpSummary(code: string, parser: CSharpParser, options: CSharpOptions): string | undefined {
  const parsed = parser.parse(code);
  if (parsed === undefined) {
    return undefined;
  }
  try {
    if (parsed.errorSize > code.length / 2) {
      return undefined;
    }
    const outline = newOutline();
    collect(parsed.nodes, outline);
    const sentences = speakOutline(outline, options);
    return sentences.length === 0 ? undefined : "C# code block. " + sentences.join(" ");
  } finally {
    parsed.dispose();
  }
}

function newOutline(): Outline {
  return { types: [], methods: [], members: new Map(), statements: [], usings: 0 };
}

function speakOutline(outline: Outline, options: CSharpOptions): string[] {
  const sentences: string[] = [];
  for (const type of outline.types) {
    speakTypeSummary(type, options, sentences);
  }
  const loneMethod = outline.types.length === 0 && outline.statements.length === 0 && outline.members.size === 1 && outline.methods.length === 1;
  if (loneMethod) {
    sentences.push(speakMethod(outline.methods[0], options));
  } else {
    // Outside a type there is nothing else to name, so every kind of member is named.
    speakMembers(outline, options, true, sentences);
  }
  if (outline.statements.length > 0) {
    sentences.push(speakStatementCount(outline.statements, options));
  }
  if (sentences.length === 0 && outline.usings > 0) {
    sentences.push("Usings skipped.");
  }
  return sentences;
}

/** "Two statements, starting with: total equals a plus b." */
export function speakStatementCount(statements: Node[], options: CSharpOptions): string {
  const first = speakRawCode(statementHeader(statements[0]), options);
  return countOf(statements.length, "statement", "statements") + (statements.length === 1 ? ": " : ", starting with: ") + first + ".";
}

/** "Class Order Service. Three methods: Load, Save, Validate. One property." Nested types follow their parent. */
function speakTypeSummary(node: Node, options: CSharpOptions, sentences: string[]): void {
  const head = (TYPE_KINDS[node.type] + " " + speakName(node.childForFieldName("name")?.text ?? "", options)).trim();
  const body = node.childForFieldName("body");
  const outline = newOutline();
  if (node.type === "enum_declaration") {
    const values: string[] = [];
    for (const member of body?.namedChildren ?? []) {
      if (member.type === "enum_member_declaration") {
        values.push(member.childForFieldName("name")?.text ?? "");
      }
    }
    sentences.push(head + (values.length === 0 ? "." : ": " + listNames(values, options) + "."));
    return;
  }
  sentences.push(head + ".");
  if (node.type === "record_declaration") {
    collectRecordProperties(node, outline);
  }
  collect(body?.namedChildren ?? [], outline);
  speakMembers(outline, options, false, sentences);
  for (const nested of outline.types) {
    speakTypeSummary(nested, options, sentences);
  }
}

/** `record Order(int Id, string Name)` declares two properties. */
function collectRecordProperties(node: Node, outline: Outline): void {
  for (const child of node.namedChildren) {
    if (child.type !== "parameter_list") {
      continue;
    }
    for (const parameter of child.namedChildren) {
      if (parameter.type === "parameter") {
        addMember(outline, "property", parameter.childForFieldName("name")?.text);
      }
    }
  }
}

function speakMembers(outline: Outline, options: CSharpOptions, nameAll: boolean, sentences: string[]): void {
  for (const kind of MEMBER_KINDS) {
    const names = outline.members.get(kind);
    if (names === undefined) {
      continue;
    }
    const count = countOf(names.length, kind, kind === "property" ? "properties" : kind + "s");
    const known = names.filter(isNamed);
    const named = known.length > 0 && kind !== "constructor" && (nameAll || kind === "method");
    sentences.push(count + (named ? ": " + listNames(known, options) : "") + ".");
  }
}

/** Overloads are named once. */
export function listNames(names: Array<string | Node>, options: CSharpOptions): string {
  const known = new Map<string, string | Node>();
  for (const name of names) {
    known.set(typeof name === "string" ? name : name.text, name);
  }
  const unique = Array.from(known.values());
  const spoken: string[] = [];
  for (const name of unique.slice(0, MAX_NAMES)) {
    spoken.push(typeof name === "string" ? speakName(name, options) : speakNode(name, options));
  }
  const rest = unique.length - spoken.length;
  return spoken.join(", ") + (rest > 0 ? ", and " + rest + " more" : "");
}

function isNamed(name: string): boolean {
  return name.length > 0;
}

function countOf(count: number, one: string, many: string): string {
  return speakCount(count) + " " + (count === 1 ? one : many);
}

function addMember(outline: Outline, kind: MemberKind, name: string | undefined): void {
  const names = outline.members.get(kind) ?? [];
  names.push(name ?? "");
  outline.members.set(kind, names);
}

/** Sorts nodes into types, members and statements. Comments, attributes and directives are left out. */
function collect(nodes: Node[], outline: Outline): void {
  for (const node of nodes) {
    collectNode(node, outline);
  }
}

function collectNode(node: Node, outline: Outline): void {
  const name = node.childForFieldName("name")?.text;
  switch (node.type) {
    case "namespace_declaration":
      collect(node.childForFieldName("body")?.namedChildren ?? [], outline);
      return;
    case "file_scoped_namespace_declaration":
    case "global_statement":
    case "ERROR":
      collect(node.namedChildren, outline);
      return;
    case "using_directive":
      outline.usings++;
      return;
    case "class_declaration":
    case "struct_declaration":
    case "record_declaration":
    case "interface_declaration":
    case "enum_declaration":
      outline.types.push(node);
      return;
    case "method_declaration":
    case "local_function_statement":
      outline.methods.push(node);
      addMember(outline, "method", name);
      return;
    case "constructor_declaration":
      addMember(outline, "constructor", name);
      return;
    case "destructor_declaration":
      addMember(outline, "finalizer", undefined);
      return;
    case "property_declaration":
      addMember(outline, "property", name);
      return;
    case "event_declaration":
      addMember(outline, "event", name);
      return;
    case "indexer_declaration":
      addMember(outline, "indexer", undefined);
      return;
    case "operator_declaration":
    case "conversion_operator_declaration":
      addMember(outline, "operator", undefined);
      return;
    case "delegate_declaration":
      addMember(outline, "delegate", name);
      return;
    case "field_declaration":
      addVariables(node, "field", outline);
      return;
    case "event_field_declaration":
      addVariables(node, "event", outline);
      return;
    case "local_declaration_statement":
      if (hasFieldModifier(node)) {
        addVariables(node, "field", outline);
      } else {
        outline.statements.push(node);
      }
      return;
    case "empty_statement":
      return;
    default:
      if (node.type === "block" || node.type.endsWith("_statement")) {
        outline.statements.push(node);
      }
  }
}

/** `int a, b;` declares two fields. */
function addVariables(node: Node, kind: MemberKind, outline: Outline): void {
  for (const variable of node.descendantsOfType("variable_declarator")) {
    if (variable !== null && variable.parent?.parent?.id === node.id) {
      addMember(outline, kind, variable.childForFieldName("name")?.text);
    }
  }
}

/** Such a line is a field shown without its class. */
export function hasFieldModifier(node: Node): boolean {
  for (const child of node.namedChildren) {
    if (child.type === "modifier" && FIELD_MODIFIERS.has(child.text)) {
      return true;
    }
  }
  return false;
}

/** The statement up to its body: `foreach (var order in orders)`. */
function statementHeader(node: Node): string {
  for (const child of node.children) {
    if (child.type === "block" || child.type === "switch_body") {
      const header = textWithoutSecrets(node, child.startIndex);
      return header.trim().length > 0 ? header : textWithoutSecrets(node, node.endIndex);
    }
  }
  return textWithoutSecrets(node, node.endIndex);
}

const OPERATORS: Record<string, string> = {
  "=": "equals",
  "==": "equals",
  "!=": "does not equal",
  ">=": "is at least",
  "<=": "is at most",
  " < ": "is less than",
  " > ": "is greater than",
  "&&": "and",
  "||": "or",
  "??": "or if null",
  "=>": "returns",
  "+=": "plus equals",
  "-=": "minus equals",
  "++": "plus plus",
  "--": "minus minus",
  "+": "plus",
  "-": "minus",
  "*": "times",
  "/": "divided by",
  "%": "modulo",
  "!": "not"
};

const TOKENS = /\/\/.*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|this\.|[\p{L}_@][\p{L}\p{M}\w]*|0[xX][\da-fA-F_]+|\d[\d_]*(?:\.\d+)?|[=!<>+-]=|=>|&&|\|\||\?\?|\+\+|--| [<>] |[=+\-*/%!]/gu;

/** Word-for-word reading of one statement. Reading what it means is the Full level (E5-4). */
function speakRawCode(code: string, options: CSharpOptions): string {
  const spoken: string[] = [];
  for (const token of code.match(TOKENS) ?? []) {
    if (token.startsWith("//") || token.startsWith("/*") || token === "this." || token === "var") {
      continue;
    }
    if (spoken.length === MAX_STATEMENT_WORDS) {
      break;
    }
    if (token.startsWith("\"")) {
      spoken.push(token.slice(1, -1));
    } else if (/^\d/.test(token)) {
      spoken.push(token.replace(/_/g, ""));
    } else {
      spoken.push(OPERATORS[token] ?? speakName(token, options));
    }
  }
  return spoken.join(" ").replace(/\s+/g, " ").trim();
}
