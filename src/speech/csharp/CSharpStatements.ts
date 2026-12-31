import type { Node } from "web-tree-sitter";
import { mark, markToken, speakNode } from "./CSharpOptions";
import type { CSharpOptions } from "./CSharpOptions";
import { replaceSymbols } from "../ProseSpeaker";
import { applyPronunciation } from "../Pronunciation";
import { hideSecrets } from "../Secrets";
import { hasToken, lambdaBody, partsOf, speakArguments, speakExpression, speakInner, speakThrow, speakUnknown, speakValue } from "./CSharpExpressions";
import { speakLocalFunction } from "./CSharpFull";
import { speakPattern } from "./CSharpPatterns";
import { joinAnd, speakType, withArticle } from "./CSharpTypes";

/** What is said when the code goes on after one of these, so it is clear that the block has ended. */
const BLOCK_NAMES: Record<string, string> = {
  if_statement: "if",
  foreach_statement: "loop",
  for_statement: "loop",
  while_statement: "loop",
  do_statement: "loop",
  switch_statement: "switch",
  try_statement: "try",
  using_statement: "using",
  lock_statement: "lock",
  fixed_statement: "fixed block",
  local_function_statement: "method"
};

const JUMPS = new Set(["return_statement", "throw_statement", "break_statement", "continue_statement"]);

const LOOPS = new Set(["foreach_statement", "for_statement", "while_statement", "do_statement"]);

/** Speaks statements and the comments between them, one or more sentences each (requirements section 10.3). */
export function speakStatements(nodes: Node[], options: CSharpOptions, sentences: string[]): void {
  let ended: string | undefined;
  for (let index = 0; index < nodes.length; index++) {
    const node = nodes[index];
    const spoken: string[] = [];
    if (node.type === "comment") {
      const last = endOfComment(nodes, index);
      speakComment(nodes.slice(index, last + 1), options, spoken);
      index = last;
    } else {
      speakStatement(node, options, spoken);
    }
    if (spoken.length === 0) {
      continue;
    }
    if (ended !== undefined) {
      sentences.push("After the " + ended + ".");
    }
    sentences.push(...spoken);
    ended = node.type === "comment" || options.blockEndMarkers === "none" ? undefined : blockName(node, options.blockEndMarkers === "always");
  }
}

/** Speaks a method body, `{ }` or `=> value`. */
export function speakBody(body: Node | null, returnsValue: boolean, options: CSharpOptions, sentences: string[]): void {
  if (body === null) {
    return;
  }
  if (body.type !== "arrow_expression_clause") {
    speakStatements(body.namedChildren, options, sentences);
    return;
  }
  const value = speakInner(body, options);
  const isThrow = partsOf(body)[0]?.type === "throw_expression";
  sentences.push(sentence(returnsValue && !isThrow ? "return " + value : value));
}

/** Capitalized, with a period, and without what the parts leave behind: double commas and spaces. */
export function sentence(text: string, end = "."): string {
  const tidy = text
    .replace(/\s+/g, " ")
    .replace(/\s+([.,:])(?=\s|$)/g, "$1")
    .replace(/,(?:\s*,)+/g, ",")
    .replace(/,\s*([:.])(?=\s|$)/g, "$1")
    .replace(/[\s,:]+$/, "");
  return tidy.length === 0 ? "" : tidy.charAt(0).toUpperCase() + tidy.slice(1) + (tidy.endsWith(".") && end === "." ? "" : end);
}

function speakStatement(node: Node, options: CSharpOptions, sentences: string[]): void {
  switch (node.type) {
    case "local_declaration_statement":
      speakVariables(node, options, sentences);
      return;
    case "expression_statement":
      push(sentences, speakInner(node, options));
      return;
    case "if_statement":
      speakIf(node, markToken("if", node, "if", options) + " ", options, sentences);
      return;
    case "foreach_statement": {
      const item = node.childForFieldName("left");
      const list = node.childForFieldName("right");
      const names = item === null ? "" : speakExpression(item, options);
      speakBlock(markToken("for each", node, "foreach", options) + " " + names + " " + markToken("in", node, "in", options) + " " + (list === null ? "" : speakExpression(list, options)), node.childForFieldName("body"), options, sentences);
      return;
    }
    case "for_statement":
      speakBlock(speakForHeader(node, options), node.childForFieldName("body"), options, sentences);
      return;
    case "while_statement":
    case "do_statement": {
      const condition = node.childForFieldName("condition");
      const head = (node.type === "do_statement" ? markToken("repeat", node, "do", options) + ", " : "") + markToken("while", node, "while", options) + " ";
      speakBlock(head + (condition === null ? "" : speakExpression(condition, options)), node.childForFieldName("body"), options, sentences);
      return;
    }
    case "switch_statement":
      speakSwitch(node, options, sentences);
      return;
    case "try_statement":
      speakTry(node, options, sentences);
      return;
    case "using_statement":
      speakBlock(markToken("using", node, "using", options) + " " + speakResource(node, options), node.childForFieldName("body"), options, sentences);
      return;
    case "fixed_statement":
      speakBlock(markToken("fixed", node, "fixed", options) + " " + speakResource(node, options), lastPart(node), options, sentences);
      return;
    case "lock_statement":
      speakBlock(markToken("locked on", node, "lock", options) + " " + speakInner(node, options), lastPart(node), options, sentences);
      return;
    case "return_statement":
      push(sentences, markToken("return", node, "return", options) + " " + speakInner(node, options));
      return;
    case "yield_statement":
      push(sentences, hasToken(node, "break") ? markToken("stop yielding", node, "break", options) : markToken("yield", node, "yield", options) + " " + speakInner(node, options));
      return;
    case "throw_statement":
      push(sentences, speakThrow(node, options));
      return;
    case "break_statement":
      push(sentences, mark(isInSwitch(node) ? "leave the switch" : "stop the loop", node, options));
      return;
    case "continue_statement":
      push(sentences, mark("skip to the next item", node, options));
      return;
    case "goto_statement":
      push(sentences, markToken("go to", node, "goto", options) + " " + speakInner(node, options));
      return;
    case "labeled_statement": {
      const parts = partsOf(node);
      push(sentences, "label " + speakExpression(parts[0], options));
      speakStatements(parts.slice(1), options, sentences);
      return;
    }
    case "local_function_statement":
      speakLocalFunction(node, options, sentences);
      return;
    case "block":
    case "global_statement":
    case "checked_statement":
    case "unsafe_statement":
    case "switch_body":
      speakStatements(node.namedChildren, options, sentences);
      return;
    case "preproc_region": {
      const name = node.childForFieldName("content")?.text.trim() ?? "";
      push(sentences, name.length === 0 ? "" : "region: " + applyPronunciation(replaceSymbols(hideSecrets(name, true)), options.words));
      return;
    }
    case "empty_statement":
      return;
    default:
      if (!node.type.startsWith("preproc_") && node.type !== "documentation_comment") {
        push(sentences, speakUnknown(node, options));
      }
  }
}

function push(sentences: string[], text: string): void {
  const spoken = sentence(text);
  if (spoken.length > 0) {
    sentences.push(spoken);
  }
}

/** The heading with a colon, then what is in the block. */
function speakBlock(head: string, body: Node | null, options: CSharpOptions, sentences: string[]): void {
  sentences.push(sentence(head, ":"));
  const before = sentences.length;
  if (body !== null) {
    speakStatements([body], options, sentences);
  }
  if (sentences.length === before) {
    sentences.push("Do nothing.");
  }
}

function speakIf(node: Node, head: string, options: CSharpOptions, sentences: string[]): void {
  const condition = node.childForFieldName("condition");
  speakBlock(head + (condition === null ? "" : speakExpression(condition, options)), node.childForFieldName("consequence"), options, sentences);
  const alternative = node.childForFieldName("alternative");
  if (alternative === null) {
    return;
  }
  const other = markToken("otherwise", node, "else", options);
  if (alternative.type === "if_statement") {
    speakIf(alternative, other + ", " + markToken("if", alternative, "if", options) + " ", options, sentences);
  } else {
    speakBlock(other, alternative, options, sentences);
  }
}

/** "total equals a plus b." A variable without a value: "Declare total, an int." */
function speakVariables(node: Node, options: CSharpOptions, sentences: string[]): void {
  const isConstant = node.text.startsWith("const");
  const isUsing = hasToken(node, "using");
  for (const declaration of partsOf(node)) {
    if (declaration.type !== "variable_declaration") {
      continue;
    }
    for (const spoken of speakDeclarators(declaration, options)) {
      push(sentences, (isUsing ? markToken("using", node, "using", options) + " " : isConstant ? markToken("constant", node, "const", options) + " " : "") + (isUsing ? pauseBeforeValue(spoken) : spoken));
    }
  }
}

function speakDeclarators(declaration: Node, options: CSharpOptions): string[] {
  const type = declaration.childForFieldName("type");
  const isInferred = type === null || type.type === "implicit_type";
  const spoken: string[] = [];
  for (const variable of partsOf(declaration)) {
    if (variable.type !== "variable_declarator") {
      continue;
    }
    const name = variable.childForFieldName("name");
    const spokenName = name === null ? speakExpression(partsOf(variable)[0] ?? variable, options) : speakNode(name, options);
    const value = valueOf(variable);
    if (value === undefined) {
      spoken.push("declare " + spokenName + (isInferred ? "" : ", " + withArticle(speakType(type, options))));
    } else {
      spoken.push(spokenName + " " + markToken("equals", variable, "=", options) + " " + speakValue(value, isInferred ? null : type, options));
    }
  }
  return spoken;
}

/** "using connection, equals ...". A mark can follow the word. */
function pauseBeforeValue(spoken: string): string {
  return spoken.replace(/ equals(?=[ \u{F0000}-\u{FFFFD}])/u, ", equals");
}

/** The value in `name = value`. `this` has no named node. */
export function valueOf(variable: Node): Node | undefined {
  let isAfterEquals = false;
  for (const child of variable.children) {
    if (child.type === "=") {
      isAfterEquals = true;
    } else if (isAfterEquals && child.type !== "comment") {
      return child;
    }
  }
  return undefined;
}

/** `(var conn = Open())` or `(conn)`. */
function speakResource(node: Node, options: CSharpOptions): string {
  const resource = partsOf(node)[0];
  if (resource?.type === "variable_declaration") {
    return pauseBeforeValue(joinAnd(speakDeclarators(resource, options)));
  }
  return resource === undefined ? "" : speakExpression(resource, options);
}

function lastPart(node: Node): Node | null {
  const parts = partsOf(node);
  return parts[parts.length - 1] ?? null;
}

/** `for (int i = 0; i < n; i++)` -> "loop i from zero to n". Any other loop is read part by part. */
function speakForHeader(node: Node, options: CSharpOptions): string {
  const loop = markToken("loop", node, "for", options);
  const initializer = node.childForFieldName("initializer");
  const condition = node.childForFieldName("condition");
  const update = node.childForFieldName("update");
  const counter = initializer?.type === "variable_declaration" ? findCounter(initializer) : undefined;
  if (counter !== undefined && condition?.type === "binary_expression" && update !== null) {
    const counterName = counter.childForFieldName("name");
    const name = counterName?.text ?? "";
    const operator = condition.childForFieldName("operator")?.text ?? "";
    const start = valueOf(counter);
    const end = condition.childForFieldName("right");
    const isCounting = condition.childForFieldName("left")?.text === name && (operator === "<" || operator === "<=") && (update.text === name + "++" || update.text === "++" + name);
    if (isCounting && start !== undefined && end !== null) {
      return loop + " " + speakNode(counterName, options) + " from " + speakExpression(start, options) + " " + markToken(operator === "<" ? "to" : "through", condition, operator, options) + " " + speakExpression(end, options);
    }
  }
  const parts: string[] = [];
  if (initializer !== null) {
    parts.push(initializer.type === "variable_declaration" ? joinAnd(speakDeclarators(initializer, options)) : speakExpression(initializer, options));
  }
  if (condition !== null) {
    parts.push("while " + speakExpression(condition, options));
  }
  if (update !== null) {
    parts.push("each time " + speakExpression(update, options));
  }
  return parts.length === 0 ? loop + " forever" : loop + ": " + parts.join(", ");
}

function findCounter(declaration: Node): Node | undefined {
  const variables: Node[] = [];
  for (const part of partsOf(declaration)) {
    if (part.type === "variable_declarator") {
      variables.push(part);
    }
  }
  return variables.length === 1 ? variables[0] : undefined;
}

/** "Depending on status." then "When Open or New:" with its statements. */
function speakSwitch(node: Node, options: CSharpOptions, sentences: string[]): void {
  const value = node.childForFieldName("value");
  push(sentences, markToken("depending on", node, "switch", options) + " " + (value === null ? "" : speakExpression(value, options)));
  let labels: string[] = [];
  let isDefault = false;
  for (const section of partsOf(node.childForFieldName("body") ?? node)) {
    if (section.type !== "switch_section") {
      continue;
    }
    const statements: Node[] = [];
    for (const part of section.namedChildren) {
      if (part.type === "when_clause") {
        labels[labels.length - 1] += ", " + markToken("if", part, "when", options) + " " + speakInner(part, options) + ",";
      } else if (part.type.endsWith("pattern") || part.type === "discard") {
        labels.push(speakPattern(part, options));
      } else {
        statements.push(part);
      }
    }
    isDefault = isDefault || hasToken(section, "default");
    if (statements.length === 0) {
      continue;
    }
    sentences.push(sentence(isDefault ? markToken("otherwise", section, "default", options) : markToken("when", section, "case", options) + " " + labels.join(" or "), ":"));
    speakSection(statements, options, sentences);
    labels = [];
    isDefault = false;
  }
}

/** Every section ends with a `break`, so that one isn't read. */
function speakSection(statements: Node[], options: CSharpOptions, sentences: string[]): void {
  const body = statements.length === 1 && statements[0].type === "block" ? statements[0].namedChildren : statements;
  const isBreakLast = body[body.length - 1]?.type === "break_statement";
  const before = sentences.length;
  speakStatements(isBreakLast ? body.slice(0, -1) : body, options, sentences);
  if (sentences.length === before) {
    sentences.push("Do nothing.");
  }
}

function speakTry(node: Node, options: CSharpOptions, sentences: string[]): void {
  speakBlock(markToken("try", node, "try", options), node.childForFieldName("body"), options, sentences);
  for (const clause of partsOf(node)) {
    if (clause.type === "finally_clause") {
      speakBlock(markToken("finally", clause, "finally", options), lastPart(clause), options, sentences);
    } else if (clause.type === "catch_clause") {
      let head = markToken("if anything fails", clause, "catch", options);
      for (const part of partsOf(clause)) {
        const type = part.childForFieldName("type");
        if (part.type === "catch_declaration" && type !== null) {
          head = markToken("if", clause, "catch", options) + " " + withArticle(speakType(type, options)) + " happens";
        } else if (part.type === "catch_filter_clause") {
          head += ", and " + speakInner(part, options);
        }
      }
      speakBlock(head, clause.childForFieldName("body"), options, sentences);
    }
  }
}

function isInSwitch(node: Node): boolean {
  for (let parent = node.parent; parent !== null; parent = parent.parent) {
    if (LOOPS.has(parent.type)) {
      return false;
    }
    if (parent.type === "switch_section") {
      return true;
    }
  }
  return false;
}

/**
 * The name of the block a statement ends with. An `if` that only leaves, such as `if (x) return;`, needs none:
 * what follows is clearly the other case. With `always` it is named too.
 */
function blockName(node: Node, always: boolean): string | undefined {
  if (node.type === "global_statement") {
    return node.namedChildren.length === 0 ? undefined : blockName(node.namedChildren[0], always);
  }
  if (!always && node.type === "if_statement" && node.childForFieldName("alternative") === null && onlyLeaves(node.childForFieldName("consequence"))) {
    return undefined;
  }
  return BLOCK_NAMES[node.type] ?? (hasFunctionWithStatements(node) ? "function" : undefined);
}

function onlyLeaves(body: Node | null): boolean {
  const statements = body?.type === "block" ? partsOf(body) : body === null ? [] : [body];
  return statements.length === 1 && JUMPS.has(statements[0].type);
}

function hasFunctionWithStatements(node: Node): boolean {
  if (!node.text.includes("{")) {
    return false;
  }
  for (const lambda of node.descendantsOfType(["lambda_expression", "anonymous_method_expression"])) {
    if (lambda !== null && lambdaBody(lambda)?.type === "block") {
      return true;
    }
  }
  return false;
}

/** `//` lines right below each other are one comment. */
function endOfComment(nodes: Node[], start: number): number {
  let end = start;
  while (end + 1 < nodes.length && nodes[end + 1].type === "comment" && nodes[end + 1].text.startsWith("//") && nodes[end].text.startsWith("//")
    && nodes[end + 1].startPosition.row === nodes[end].startPosition.row + 1) {
    end++;
  }
  return end;
}

/** "Note: text." Code that was commented out isn't worth reading. */
function speakComment(comments: Node[], options: CSharpOptions, sentences: string[]): void {
  const lines: string[] = [];
  for (const comment of comments) {
    for (const line of comment.text.split("\n")) {
      const text = line.replace(/^\s*(?:\/\/+|\/\*+|\*+(?!\/))/, "").replace(/\*+\/\s*$/, "").trim();
      if (/[\p{L}\d]/u.test(text)) {
        lines.push(text);
      }
    }
  }
  const isAllCode = lines.every(endsLikeCode);
  let note: string[] = [];
  let isInCode = false;

  function finishNote(): void {
    if (note.length > 0) {
      const spokenNote = applyPronunciation(replaceSymbols(hideSecrets(note.join(" "), true)), options.words);
      // Next to code that isn't read, it isn't known which lines the note is from.
      const last = comments[comments.length - 1];
      const marked = options.marks === undefined || note.length < lines.length ? spokenNote : options.marks.add(spokenNote, comments[0].startIndex, last.startIndex + last.text.trimEnd().length);
      sentences.push(sentence("note: " + marked).replace(/([!?])\.$/, "$1"));
    }
    note = [];
  }

  for (const line of lines) {
    const isCode = isAllCode || (endsLikeCode(line) && /[=(){}[\]]|^(?:return|var|using|break|continue|throw)\b/.test(line));
    if (!isCode) {
      note.push(line);
    } else if (!isInCode) {
      finishNote();
      sentences.push("Commented-out code.");
    }
    isInCode = isCode;
  }
  finishNote();
}

/** A sentence can end this way too, so between normal lines it takes more to be code. */
function endsLikeCode(line: string): boolean {
  return /[;{}]$/.test(line);
}

/** `: base(a)` and `: this(a)` after a constructor. */
export function speakConstructorCall(node: Node, options: CSharpOptions): string | undefined {
  for (const part of partsOf(node)) {
    if (part.type === "constructor_initializer") {
      const list = partsOf(part)[0] ?? null;
      const args = speakArguments(list, options);
      return sentence((hasToken(part, "base") ? "call the base constructor" : "call the other constructor") + (args.length === 0 ? "" : ", with " + args));
    }
  }
  return undefined;
}
