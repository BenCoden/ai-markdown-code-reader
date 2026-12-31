import type { Node } from "web-tree-sitter";
import { mark, markToken, speakName, speakNode } from "./CSharpOptions";
import type { CSharpOptions } from "./CSharpOptions";
import { applyPronunciation } from "../Pronunciation";
import { HIDDEN } from "../Secrets";
import { withoutMarks } from "../SourceMarks";
import { isSecretText, readTextParts } from "./CSharpSecrets";
import { findLinqPhrase } from "./CSharpLinq";
import { speakPattern } from "./CSharpPatterns";
import { speakStatements } from "./CSharpStatements";
import { joinAnd, speakType, withArticle } from "./CSharpTypes";

const BINARY_OPERATORS: Record<string, string> = {
  "+": "plus",
  "-": "minus",
  "*": "times",
  "/": "divided by",
  "%": "modulo",
  "==": "equals",
  "!=": "does not equal",
  ">": "is greater than",
  "<": "is less than",
  ">=": "is at least",
  "<=": "is at most",
  "&&": "and",
  "||": "or",
  "&": "bitwise and",
  "|": "bitwise or",
  "^": "exclusive or",
  "<<": "shifted left by",
  ">>": "shifted right by",
  ">>>": "shifted right by"
};

const UNARY_OPERATORS: Record<string, string> = { "!": "not", "-": "minus", "+": "", "~": "bitwise not", "&": "address of", "*": "value at" };

const CHARACTERS: Record<string, string> = {
  " ": "a space", ",": "a comma", ".": "a period", ";": "a semicolon", ":": "a colon", "-": "a dash", "_": "an underscore",
  "/": "a slash", "\\\\": "a backslash", "|": "a pipe", "\\n": "a new line", "\\r": "a carriage return", "\\t": "a tab", "\\0": "a null character",
  "\\'": "a quote", "\"": "a double quote"
};

/** Speaks an expression (requirements section 10.3, Statements, LINQ and Operators), without a period. */
export function speakExpression(node: Node, options: CSharpOptions): string {
  switch (node.type) {
    case "identifier":
      return speakNode(node, options);
    case "generic_name":
    case "predefined_type":
    case "qualified_name":
    case "array_type":
    case "nullable_type":
      return speakType(node, options);
    case "integer_literal":
    case "real_literal":
      return mark(speakNumber(node.text), node, options);
    case "string_literal":
    case "verbatim_string_literal":
    case "raw_string_literal":
    case "interpolated_string_expression":
      return speakText(node, options);
    case "character_literal": {
      const character = node.text.slice(1, -1);
      return mark(CHARACTERS[character] ?? "'" + character + "'", node, options);
    }
    case "parenthesized_expression":
    case "checked_expression":
      return speakInner(node, options);
    case "member_access_expression":
      return speakMemberAccess(node, options);
    case "member_binding_expression":
      return speakNode(node.childForFieldName("name"), options);
    case "conditional_access_expression":
      return speakConditionalAccess(node, options);
    case "element_access_expression":
      return speakField(node, "expression", options) + " at " + speakArguments(node.childForFieldName("subscript"), options);
    case "element_binding_expression":
      return "item at " + speakArguments(node, options);
    case "range_expression":
      return speakRange(node, options);
    case "invocation_expression":
      return speakInvocation(node, options);
    case "argument":
      return speakArgument(node, options);
    case "declaration_expression":
      return speakDeclared(node, options);
    case "binary_expression":
      return speakBinary(node, options);
    case "prefix_unary_expression":
    case "postfix_unary_expression":
      return speakUnary(node, options);
    case "assignment_expression":
      return speakAssignment(node, options);
    case "conditional_expression":
      return "if " + speakField(node, "condition", options) + " " + markToken("then", node, "?", options) + " " + speakField(node, "consequence", options) + ", " + markToken("otherwise", node, ":", options) + " " + speakField(node, "alternative", options);
    case "is_pattern_expression":
      return speakField(node, "expression", options) + " " + markToken("is", node, "is", options) + " " + speakPattern(node.childForFieldName("pattern"), options);
    case "is_expression":
      return speakField(node, "left", options) + " " + markToken("is", node, "is", options) + " " + withArticle(speakTypeField(node, "right", options));
    case "as_expression":
      return speakField(node, "left", options) + " " + markToken("as", node, "as", options) + " " + speakTypeField(node, "right", options);
    case "cast_expression":
      return speakField(node, "value", options) + " as " + speakTypeField(node, "type", options);
    case "await_expression":
      return markToken("await", node, "await", options) + " " + speakInner(node, options);
    case "ref_expression":
      return markToken("ref", node, "ref", options) + " " + speakInner(node, options);
    case "throw_expression":
      return speakThrow(node, options);
    case "typeof_expression":
      return markToken("type of", node, "typeof", options) + " " + speakTypeField(node, "type", options);
    case "sizeof_expression":
      return markToken("size of", node, "sizeof", options) + " " + speakTypeField(node, "type", options);
    case "default_expression":
      return (markToken("default", node, "default", options) + " " + speakTypeField(node, "type", options)).trim();
    case "object_creation_expression":
      return speakCreation(node, speakTypeField(node, "type", options), node.childForFieldName("arguments"), node.childForFieldName("initializer"), options);
    case "implicit_object_creation_expression":
      return speakImplicitCreation(node, "", options);
    case "array_creation_expression":
    case "implicit_array_creation_expression":
      return speakArrayCreation(node, options);
    case "anonymous_object_creation_expression":
      return speakWith(markToken("new", node, "new", options) + " object", speakAssignedNames(node, options));
    case "with_expression":
      return speakCopy(node, options);
    case "initializer_expression":
      return speakInitializerItem(node, options);
    case "collection_expression":
      return speakList("a list", node, options);
    case "spread_element":
      return "everything in " + speakInner(node, options);
    case "tuple_expression":
      return speakTuple(node, options);
    case "lambda_expression":
    case "anonymous_method_expression":
      return speakLambda(node, options);
    case "switch_expression":
      return speakSwitchExpression(node, options);
    case "query_expression":
      return speakQuery(node, options);
    default:
      return speakUnknown(node, options);
  }
}

/** The children that carry meaning. Comments can stand anywhere, also inside an expression. */
export function partsOf(node: Node): Node[] {
  const parts: Node[] = [];
  for (const child of node.namedChildren) {
    if (child.type !== "comment" && child.type !== "documentation_comment" && !child.type.startsWith("preproc_")) {
      parts.push(child);
    }
  }
  return parts;
}

export function hasToken(node: Node, token: string): boolean {
  for (const child of node.children) {
    if (child.type === token) {
      return true;
    }
  }
  return false;
}

/** "5" for `5`, `5m` and `5L`; "zero" for `0`. */
export function speakNumber(text: string): string {
  if (/^0[xb]/i.test(text)) {
    return (text.charAt(1).toLowerCase() === "x" ? "hex " : "binary ") + text.slice(2).replace(/_/g, "").split("").join(" ");
  }
  const number = text.replace(/_/g, "").replace(/[a-zA-Z]+$/, "");
  return number === "0" ? "zero" : number;
}

/** Text in quotes. The voice makes them a short pause. Filled-in values are read where they stand. */
export function speakText(node: Node, options: CSharpOptions): string {
  if (isSecretText(node)) {
    return mark(HIDDEN, node, options);
  }
  let spoken = "";
  const parts = readTextParts(node);
  for (const part of parts) {
    if (typeof part !== "string") {
      spoken += speakInner(part, options);
    } else {
      spoken += applyPronunciation(part.replace(/"/g, ""), options.words);
    }
  }
  const text = spoken.replace(/\s+/g, " ").trim();
  if (text.length === 0) {
    return mark("empty text", node, options);
  }
  // With filled-in values, each of those is a token of its own.
  return "'" + (parts.some(isNode) ? text : mark(text, node, options)) + "'";
}

function isNode(part: string | Node): boolean {
  return typeof part !== "string";
}

/** `variable = value`, `int x = value`: "new" takes the declared type. */
export function speakValue(value: Node, type: Node | null, options: CSharpOptions): string {
  if (value.type === "implicit_object_creation_expression" && type !== null) {
    return speakImplicitCreation(value, speakType(type, options), options);
  }
  if (value.type === "initializer_expression") {
    return speakList("a list", value, options);
  }
  return speakExpression(value, options);
}

/** "throw Argument Exception, 'Invalid id'". Arguments after the message are skipped. */
export function speakThrow(node: Node, options: CSharpOptions): string {
  const thrown = partsOf(node)[0];
  const verb = markToken(thrown === undefined ? "rethrow" : "throw", node, "throw", options);
  if (thrown === undefined) {
    return verb;
  }
  if (thrown.type !== "object_creation_expression") {
    return verb + " " + speakExpression(thrown, options);
  }
  const list = thrown.childForFieldName("arguments");
  const message = list === null ? undefined : partsOf(list)[0];
  return verb + " " + speakTypeField(thrown, "type", options) + (message === undefined ? "" : ", " + speakExpression(message, options));
}

/** "order and true". */
export function speakArguments(list: Node | null, options: CSharpOptions): string {
  return list === null ? "" : joinAnd(speakAll(partsOf(list), options));
}

/** The one expression inside: `(a)`, `await a`, `return this`. */
export function speakInner(node: Node, options: CSharpOptions): string {
  for (const part of partsOf(node)) {
    if (part.type !== "interpolation_brace" && part.type !== "modifier") {
      return speakExpression(part, options);
    }
  }
  return hasToken(node, "this") ? markToken("this", node, "this", options) : hasToken(node, "base") ? markToken("base", node, "base", options) : "";
}

function speakField(node: Node, field: string, options: CSharpOptions): string {
  const child = node.childForFieldName(field);
  return child === null ? "" : speakExpression(child, options);
}

function speakTypeField(node: Node, field: string, options: CSharpOptions): string {
  const child = node.childForFieldName(field);
  return child === null ? "" : speakType(child, options);
}

/** `order.Total` -> "order Total", `this.total` -> "total". */
function speakMemberAccess(node: Node, options: CSharpOptions): string {
  const owner = node.childForFieldName("expression");
  const name = speakField(node, "name", options);
  if (owner === null || owner.type === "this") {
    return name;
  }
  return speakExpression(owner, options) + (endsWithList(owner) ? ", then " : " ") + name;
}

/** After "Find, with id" the next name would sound like part of the list. */
function endsWithList(node: Node): boolean {
  if (node.type === "invocation_expression") {
    const list = node.childForFieldName("arguments");
    return list !== null && partsOf(list).length > 0;
  }
  return node.type === "object_creation_expression" || node.type === "parenthesized_expression";
}

/** `x?.Name` -> "x's Name, if x exists". */
function speakConditionalAccess(node: Node, options: CSharpOptions): string {
  const owner = speakField(node, "condition", options);
  const path: string[] = [];
  let step: Node | undefined = node;
  while (step !== undefined && step.type === "conditional_access_expression") {
    const condition = step.childForFieldName("condition");
    if (path.length > 0 || step.id !== node.id) {
      path.push(condition === null ? "" : speakExpression(condition, options));
    }
    const parts = partsOf(step);
    step = parts.length > 1 ? parts[parts.length - 1] : undefined;
  }
  if (step !== undefined) {
    path.push(speakExpression(step, options));
  }
  const possessive = owner + (withoutMarks(owner).endsWith("s") ? "' " : "'s ");
  return possessive + path.join(", then ") + ", if " + (path.length > 1 ? "each part" : owner) + " exists";
}

function speakRange(node: Node, options: CSharpOptions): string {
  let from = "the start";
  let to = "the end";
  let isAfterDots = false;
  for (const child of node.children) {
    if (child.type === "..") {
      isAfterDots = true;
    } else if (child.isNamed && isAfterDots) {
      to = speakExpression(child, options);
    } else if (child.isNamed) {
      from = speakExpression(child, options);
    }
  }
  return from + " to " + to;
}

function speakInvocation(node: Node, options: CSharpOptions): string {
  const target = node.childForFieldName("function");
  const list = node.childForFieldName("arguments");
  if (target === null) {
    return speakArguments(list, options);
  }
  const args = list === null ? [] : partsOf(list);
  if (target.type === "identifier" && target.text === "nameof") {
    return mark("name of", target, options) + " " + speakArguments(list, options);
  }
  const owner = target.type === "member_access_expression" ? target.childForFieldName("expression") : null;
  if (owner !== null) {
    const isChained = owner.type === "invocation_expression" && owner.childForFieldName("function")?.type === "member_access_expression";
    const phrase = findLinqPhrase(target.childForFieldName("name"), args, isChained, options);
    if (phrase !== undefined) {
      return phrase.replace("{}", function insertOwner(): string {
        return speakExpression(owner, options);
      });
    }
    if (isChained) {
      return speakWith(speakExpression(owner, options) + ", then " + speakField(target, "name", options), speakAll(args, options));
    }
  }
  return speakWith(speakExpression(target, options), speakAll(args, options));
}

/** Code that is left out, as in `Save(id, ...)`, gives nothing to read. */
function speakAll(nodes: Node[], options: CSharpOptions): string[] {
  const spoken: string[] = [];
  for (const node of nodes) {
    spoken.push(speakExpression(node, options));
  }
  return spoken.filter(isFilled);
}

/** "Save, with order and true", or only "Save". */
function speakWith(what: string, parts: string[]): string {
  return parts.length === 0 ? what : what + ", with " + joinAnd(parts);
}

/** `name: value` is read "name value"; `ref` and `out` change what the call does. */
export function speakArgument(node: Node, options: CSharpOptions): string {
  const name = node.childForFieldName("name");
  let value = "";
  for (const part of partsOf(node)) {
    if (part.id !== name?.id) {
      value = speakExpression(part, options);
    }
  }
  if (value.length === 0) {
    value = speakInner(node, options);
  }
  const direction = hasToken(node, "out") ? markToken("out", node, "out", options) + " " : hasToken(node, "ref") ? markToken("ref", node, "ref", options) + " " : "";
  return (name === null ? "" : speakNode(name, options) + " ") + direction + value;
}

/** `var b` -> "b", `var (k, v)` -> "k and v". */
function speakDeclared(node: Node, options: CSharpOptions): string {
  const names: string[] = [];
  for (const name of node.descendantsOfType(["identifier", "discard"])) {
    if (name !== null && name.id !== node.childForFieldName("type")?.id) {
      names.push(speakNode(name, options));
    }
  }
  return joinAnd(names.filter(isFilled)) || "anything";
}

function speakBinary(node: Node, options: CSharpOptions): string {
  const sign = node.childForFieldName("operator");
  const operator = sign?.text ?? "";
  const right = node.childForFieldName("right");

  function markSign(spoken: string): string {
    return sign === null ? spoken : mark(spoken, sign, options);
  }

  if (right?.type === "null_literal" && (operator === "==" || operator === "!=")) {
    return speakField(node, "left", options) + " " + markSign(operator === "==" ? "is" : "is not") + " " + mark("null", right, options);
  }
  if (operator === "??") {
    return speakField(node, "left", options) + ", " + markSign("or") + " " + speakField(node, "right", options) + " " + markSign("if null");
  }
  const left = node.childForFieldName("left");
  const spokenLeft = speakField(node, "left", options) + (left !== null && isGroup(left) ? "," : "");
  const spokenRight = right !== null && isGroup(right) ? ", " + speakField(node, "right", options) + "," : " " + speakField(node, "right", options);
  return spokenLeft + " " + markSign(BINARY_OPERATORS[operator] ?? operator) + spokenRight;
}

/** Parentheses that change the meaning become short pauses: `(a + b) * c` -> "a plus b, times c". */
function isGroup(node: Node): boolean {
  if (node.type !== "parenthesized_expression") {
    return false;
  }
  const inner = partsOf(node)[0];
  return inner !== undefined && (inner.type === "binary_expression" || inner.type === "conditional_expression" || inner.type === "is_pattern_expression");
}

function speakUnary(node: Node, options: CSharpOptions): string {
  const operator = node.text.startsWith("++") || node.text.endsWith("++") ? "++" : node.text.startsWith("--") || node.text.endsWith("--") ? "--" : node.child(0)?.text ?? "";
  const operand = partsOf(node)[0];
  const value = operand === undefined ? speakInner(node, options) : speakExpression(operand, options);
  if (operator === "++" || operator === "--") {
    return markToken(operator === "++" ? "increment" : "decrement", node, operator, options) + " " + value;
  }
  if (node.type === "postfix_unary_expression") {
    // `x!` only silences a warning.
    return value;
  }
  if (operator === "^") {
    return value + " " + markToken("from the end", node, operator, options);
  }
  const group = operand !== undefined && isGroup(operand);
  return (markToken(UNARY_OPERATORS[operator] ?? "", node, operator, options) + (group ? ", " : " ") + value + (group ? "," : "")).trim();
}

/** "set total to zero", "add 5 to total". `a = b = c` sets both. */
function speakAssignment(node: Node, options: CSharpOptions): string {
  const sign = node.childForFieldName("operator");
  const operator = sign?.text ?? "=";
  const target = speakField(node, "left", options);
  const right = node.childForFieldName("right");
  if (right === null) {
    return target;
  }

  function markSign(spoken: string): string {
    return sign === null ? spoken : mark(spoken, sign, options);
  }

  if (operator === "=") {
    const targets = [target];
    let value: Node = right;
    while (value.type === "assignment_expression" && value.childForFieldName("operator")?.text === "=") {
      targets.push(speakField(value, "left", options));
      value = value.childForFieldName("right") ?? value;
    }
    const names = targets.filter(isFilled);
    // `_ = Save()` ignores the result.
    return names.length === 0 ? speakExpression(value, options) : "set " + joinAnd(names) + " " + (names.length === 1 ? markSign("to") : "to") + " " + speakExpression(value, options);
  }
  const value = speakExpression(right, options);
  switch (operator) {
    case "+=":
      if (right.type === "lambda_expression" || right.type === "anonymous_method_expression") {
        // Its body is long, and "to" after it would sound like part of it.
        return markSign("add to") + " " + target + ", " + value;
      }
      return markSign("add") + " " + value + " " + markSign("to") + " " + target;
    case "-=":
      return markSign("subtract") + " " + value + " " + markSign("from") + " " + target;
    case "*=":
      return markSign("multiply") + " " + target + " " + markSign("by") + " " + value;
    case "/=":
      return markSign("divide") + " " + target + " " + markSign("by") + " " + value;
    case "??=":
      return "if " + target + " " + markSign("is null, set it to") + " " + value;
    default:
      return "set " + target + " to " + target + " " + markSign(BINARY_OPERATORS[operator.slice(0, -1)] ?? "") + " " + value;
  }
}

/** "new Order, with I D 5 and Name 'A'", "a new list of int: 1, 2, 3". */
function speakCreation(node: Node, type: string, list: Node | null, initializer: Node | null, options: CSharpOptions): string {
  const verb = markToken("new", node, "new", options);
  const args = list === null ? [] : speakAll(partsOf(list), options);
  const items = initializer === null ? [] : partsOf(initializer);
  if (items.length > 0 && items[0].type !== "assignment_expression") {
    return speakWith("a " + verb + " " + type, args) + ": " + speakItems(items, options);
  }
  for (const item of items) {
    args.push(speakInitializerItem(item, options));
  }
  return speakWith(verb + " " + type, args);
}

function speakImplicitCreation(node: Node, type: string, options: CSharpOptions): string {
  let list: Node | null = null;
  let initializer: Node | null = null;
  for (const part of partsOf(node)) {
    if (part.type === "argument_list") {
      list = part;
    } else if (part.type === "initializer_expression") {
      initializer = part;
    }
  }
  return speakCreation(node, type.length === 0 ? "object" : type, list, initializer, options);
}

function speakArrayCreation(node: Node, options: CSharpOptions): string {
  const type = node.childForFieldName("type");
  const spokenType = type === null ? "array" : speakType(type, options);
  const parts = partsOf(node);
  const initializer = parts[parts.length - 1];
  if (initializer?.type === "initializer_expression") {
    return speakList(withArticle(spokenType), initializer, options);
  }
  const rank = type?.childForFieldName("rank") ?? null;
  const size = speakArguments(rank, options);
  return markToken("new", node, "new", options) + " " + spokenType + (size.length === 0 ? "" : " of size " + size);
}

function speakList(what: string, node: Node, options: CSharpOptions): string {
  const items = partsOf(node);
  return items.length === 0 ? what.replace(/^an? /, "an empty ") : what + ": " + speakItems(items, options);
}

function speakItems(items: Node[], options: CSharpOptions): string {
  const spoken: string[] = [];
  for (const item of items) {
    spoken.push(speakInitializerItem(item, options));
  }
  return spoken.join(", ");
}

/** `Id = 5` -> "I D 5", `["a"] = 1` and `{ "a", 1 }` -> "'a' to 1". */
function speakInitializerItem(item: Node, options: CSharpOptions): string {
  if (item.type === "collection_element" || item.type === "expression_element") {
    const inner = partsOf(item)[0];
    return inner === undefined ? item.text : speakInitializerItem(inner, options);
  }
  if (item.type === "assignment_expression") {
    const left = item.childForFieldName("left");
    const right = item.childForFieldName("right");
    const isKey = left !== null && left.type !== "identifier";
    const value = right === null ? "" : speakValue(right, null, options);
    return (left === null ? "" : isKey ? speakArguments(left, options) + " to " : speakExpression(left, options) + " ") + value;
  }
  if (item.type === "initializer_expression") {
    return speakAll(partsOf(item), options).join(" to ");
  }
  return speakExpression(item, options);
}

/** `{ A = 1, b.C }`: the parser puts names and values side by side, so the "=" tells them apart. */
function speakAssignedNames(node: Node, options: CSharpOptions): string[] {
  const spoken: string[] = [];
  let part = "";
  for (const child of node.children) {
    if (child.type === "," || child.type === "}") {
      if (part.length > 0) {
        spoken.push(part);
      }
      part = "";
    } else if (child.isNamed && child.type !== "comment") {
      part += (part.length > 0 ? " " : "") + speakExpression(child, options);
    }
  }
  return spoken;
}

/** `order with { Name = "B" }` -> "a copy of order, with Name 'B'". */
function speakCopy(node: Node, options: CSharpOptions): string {
  const changes: string[] = [];
  let source = "";
  for (const part of partsOf(node)) {
    if (part.type === "with_initializer") {
      changes.push(speakAll(partsOf(part), options).join(" "));
    } else {
      source = speakExpression(part, options);
    }
  }
  return speakWith("a copy of " + source, changes);
}

function speakTuple(node: Node, options: CSharpOptions): string {
  const parts = speakAll(partsOf(node), options);
  // `(a, b) = (b, a)` assigns names, not a pair.
  const isTarget = node.parent?.type === "assignment_expression";
  return (isTarget ? "" : parts.length === 2 ? "a pair of " : "a tuple of ") + joinAnd(parts);
}

/** "a function of x: x plus 1". A body with statements is read statement by statement. */
function speakLambda(node: Node, options: CSharpOptions): string {
  const names: string[] = [];
  const parameters = node.childForFieldName("parameters");
  if (parameters !== null) {
    const list = parameters.type === "parameter_list" ? partsOf(parameters) : [parameters];
    for (const parameter of list) {
      names.push(speakNode(parameter.childForFieldName("name") ?? parameter, options));
    }
  }
  const known = names.filter(isFilled);
  const isAsync = hasModifierText(node, "async");
  const head = (isAsync ? "an async function" : "a function") + (known.length === 0 ? "" : " of " + joinAnd(known));
  const body = lambdaBody(node);
  if (body === undefined) {
    return head;
  }
  if (body.type !== "block") {
    return head + ": " + speakExpression(body, options);
  }
  const sentences: string[] = [];
  speakStatements(partsOfBlock(body), options, sentences);
  return head + (sentences.length === 0 ? " that does nothing" : ": " + sentences.join(" ").replace(/\.$/, ""));
}

export function lambdaBody(node: Node): Node | undefined {
  const body = node.childForFieldName("body");
  if (body !== null) {
    return body;
  }
  const parts = partsOf(node);
  const last = parts[parts.length - 1];
  return last?.type === "block" ? last : undefined;
}

/** Statements and the comments between them. */
export function partsOfBlock(block: Node): Node[] {
  return block.namedChildren;
}

function hasModifierText(node: Node, modifier: string): boolean {
  for (const child of node.namedChildren) {
    if (child.type === "modifier" && child.text === modifier) {
      return true;
    }
  }
  return false;
}

/** "depending on x: A gives 1, otherwise 0". */
function speakSwitchExpression(node: Node, options: CSharpOptions): string {
  let value = "";
  const arms: string[] = [];
  for (const part of partsOf(node)) {
    if (part.type !== "switch_expression_arm") {
      value = speakExpression(part, options);
      continue;
    }
    const parts = partsOf(part);
    const result = speakExpression(parts[parts.length - 1], options);
    const condition = parts.length > 2 ? ", " + markToken("when", parts[1], "when", options) + " " + speakInner(parts[1], options) + "," : "";
    if (parts[0].type === "discard" && condition.length === 0) {
      arms.push(mark("otherwise", parts[0], options) + " " + result);
    } else {
      arms.push(speakPattern(parts[0], options) + condition + " " + markToken("gives", part, "=>", options) + " " + result);
    }
  }
  return markToken("depending on", node, "switch", options) + " " + value + ": " + arms.join(", ");
}

const QUERY_WORDS: Record<string, string> = { where_clause: "where", select_clause: "select", order_by_clause: "sort by", group_clause: "group", let_clause: "let", join_clause: "join" };

/** `from o in orders where o.A select o.B` -> "for each o in orders, where o A, select o B". */
function speakQuery(node: Node, options: CSharpOptions): string {
  const clauses: string[] = [];
  for (const clause of partsOf(node)) {
    const parts = partsOf(clause);
    if (clause.type === "from_clause") {
      const name = clause.childForFieldName("name");
      clauses.push(markToken("for each", clause, "from", options) + " " + speakNode(name, options) + " " + markToken("in", clause, "in", options) + " " + (parts.length === 0 ? "" : speakExpression(parts[parts.length - 1], options)));
    } else if (clause.type === "order_by_clause") {
      clauses.push(markToken("sort by", clause, "orderby", options) + " " + joinAnd(speakAll(parts, options)) + (hasToken(clause, "descending") ? ", " + markToken("descending", clause, "descending", options) : ""));
    } else if (clause.type === "group_clause") {
      clauses.push(markToken("group", clause, "group", options) + " " + speakAll(parts, options).join(" " + markToken("by", clause, "by", options) + " "));
    } else if (clause.type === "let_clause") {
      clauses.push(speakAll(parts, options).join(" equals "));
    } else {
      const word = QUERY_WORDS[clause.type] ?? "";
      clauses.push((markToken(word, clause, word, options) + " " + speakAll(parts, options).join(" ")).trim());
    }
  }
  return clauses.join(", ");
}

/** New or rare syntax, and code that doesn't parse: the names in it, without the symbols. */
export function speakUnknown(node: Node, options: CSharpOptions): string {
  const parts = partsOf(node);
  if (parts.length > 0) {
    return speakAll(parts, options).join(" ");
  }
  const spoken: string[] = [];
  for (const token of node.text.matchAll(/[\p{L}_][\p{L}\p{M}\w]*|\d+(?:\.\d+)?/gu)) {
    const start = node.startIndex + token.index;
    const word = speakName(token[0], options);
    spoken.push(options.marks === undefined ? word : options.marks.add(word, start, start + token[0].length));
  }
  return spoken.join(" ");
}

function isFilled(text: string): boolean {
  return text.length > 0;
}
