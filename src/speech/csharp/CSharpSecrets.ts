import type { Node } from "web-tree-sitter";
import { HIDDEN, hideSecrets, isPlainSetting, isSecretName } from "../Secrets";

export const TEXT_TYPES = ["string_literal", "verbatim_string_literal", "raw_string_literal", "interpolated_string_expression"];

/** Stands for a filled-in value while the text around it is checked. */
const FILLED = "\uE000";
const ESCAPED = "\uE001";

/** `config.GetValue("ApiKey")` and `header.Replace("Bearer ", "")`: the text isn't the secret. */
const OTHER_USE = /^(?:Get(?!Bytes)|TryGet|Find|Read|Load|Fetch|Resolve|Require|Has(?!h)|Contains|Remove|Delete|Is|Bind|Replace|Split|Trim|StartsWith|EndsWith|IndexOf|Log(?!in|on))/;

/** `ValidatePassword` returns a message, not a password. */
const CHECKS = /^(?:Validate|Verify|Check|Is|Has|Can|Describe)/;

const COMPARES = /^(?:Equals|SequenceEqual|CompareTo|ShouldBe|Append|Add)$/;

const ASSERTS = /^(?:Are|Is)?(?:Not)?(?:Equal|Same|StrictEqual)$/;

const VALUE_NODES = new Set(["return_statement", "arrow_expression_clause", "block", "accessor_declaration", "accessor_list", "lambda_expression", "switch_expression", "switch_body", "constant_pattern", "or_pattern", "parenthesized_pattern", "negated_pattern"]);

/** The pieces of a text in order: its characters with secrets hidden, and the nodes of filled-in values. */
export function readTextParts(node: Node): Array<string | Node> {
  const filled: Node[] = [];
  let text = "";
  for (const child of node.namedChildren) {
    switch (child.type) {
      case "interpolation":
        filled.push(child);
        text += FILLED;
        break;
      case "escape_sequence":
        text += /^\\[rn]$/.test(child.text) ? "\n" : child.text.endsWith("\"") ? "\"" : ESCAPED;
        break;
      case "string_literal_content":
      case "string_content":
      case "raw_string_content":
        text += child.text;
        break;
      default:
    }
  }
  const safe = hideSecrets(hideContinued(node, text));
  // A hidden part can have filled-in values in it, and then it can't be told which ones are left.
  if (countOf(safe, FILLED) !== filled.length) {
    return [safe.replaceAll(FILLED, " ").replaceAll(ESCAPED, " ")];
  }
  const parts: Array<string | Node> = [];
  const pieces = safe.replaceAll(ESCAPED, " ").split(FILLED);
  for (let index = 0; index < pieces.length; index++) {
    parts.push(pieces[index]);
    if (index < filled.length) {
      parts.push(filled[index]);
    }
  }
  return parts;
}

/** `"Password=" + "x;Server=y"`: the value starts in the text before this one. */
function hideContinued(node: Node, text: string): string {
  const parent = node.parent;
  if (parent?.type !== "binary_expression" || parent.childForFieldName("operator")?.text !== "+" || parent.childForFieldName("right")?.id !== node.id) {
    return text;
  }
  const left = parent.childForFieldName("left");
  const texts = left === null ? [] : TEXT_TYPES.includes(left.type) ? [left] : left.descendantsOfType(TEXT_TYPES);
  const before = /([A-Za-z_][\w .:-]*)=[^;=]*$/.exec((texts[texts.length - 1]?.text ?? "").replace(/"+$/, ""));
  return before !== null && isSecretName(before[1]) ? text.replace(/^[^;]+/, HIDDEN) : text;
}

function countOf(text: string, character: string): number {
  return text.split(character).length - 1;
}

function hasSecretBefore(code: string, end: number): boolean {
  const names = code.slice(Math.max(0, end - 200), end).match(/[A-Za-z_][\w:.-]*/g) ?? [];
  return names.some(isSecretName);
}

/** A text without its closing quote, as in code that is cut off, isn't text for the parser. So it is hidden before. */
export function hideUnfinishedText(code: string): string {
  if (code.split("\"").length % 2 === 1) {
    // Every text has its closing quote.
    return code;
  }
  return code.replace(/([=(,+:[?>{&|]\s*[$@]*|\b[a-z]+\s+[$@]*)"([^"]*)$/, function hide(_found: string, sign: string, text: string, index: number): string {
    // The parser can't say what the text belongs to, so a secret's name shortly before it is enough.
    return sign + "\"" + (hasSecretBefore(code, index) ? HIDDEN + "\"" : hideSecrets(text));
  });
}

/** Hides texts right after a secret's name, `password = "x"` or `"ApiKey", "x"`, and the secret parts of other texts. */
export function hideInBrokenCode(code: string): string {
  return code.replace(/(?:("?)(?<![\w:.-])([\w:.-]{1,80})("?\s*(?:[,=:]|\]\s*=|\?\?=)\s*[$@]*))?"((?:\\.|[^"\\\n])*)("?)/g, function hide(_found: string, quote: string | undefined, name: string | undefined, sign: string | undefined, text: string, end: string): string {
    const isSecret = name !== undefined && isSecretName(name) && !isPlainSetting(text);
    return (quote ?? "") + (name ?? "") + (sign ?? "") + "\"" + (isSecret ? HIDDEN : hideSecrets(text)) + end;
  });
}

/** True for text that is the value of something named like a secret: `password = "x"`, `Add("ApiKey", "x")`. */
export function isSecretText(node: Node): boolean {
  if (isPlainSetting(node.text.replace(/^[$@]*"+|"+$/g, ""))) {
    return false;
  }
  let child = node;
  for (let parent = node.parent; parent !== null; parent = parent.parent) {
    const answer = checkParent(parent, child);
    if (answer !== undefined) {
      return answer || isInBrokenCode(node);
    }
    child = parent;
  }
  return isInBrokenCode(node);
}

/** Where a statement can't be parsed, a secret's name before the text in it is enough. */
function isInBrokenCode(node: Node): boolean {
  for (let parent = node.parent; parent !== null; parent = parent.parent) {
    if (parent.parent === null || /_statement$|(?<!variable)_declaration$/.test(parent.type)) {
      return parent.hasError && hasSecretBefore(parent.text, node.startIndex - parent.startIndex);
    }
  }
  return false;
}

/** Undefined when the parent only passes the value on, as in `(a ?? "x")`. */
function checkParent(parent: Node, child: Node): boolean | undefined {
  switch (parent.type) {
    case "variable_declarator":
    case "property_declaration":
    case "parameter":
      return isSecretName(parent.childForFieldName("name")?.text ?? "");
    case "method_declaration":
    case "local_function_statement": {
      const name = parent.childForFieldName("name")?.text ?? "";
      return isSecretName(name) && !CHECKS.test(name);
    }
    case "assignment_expression": {
      const left = parent.childForFieldName("left");
      if (left?.id === child.id) {
        return false;
      }
      // `secrets = new() { ["Db"] = "x" }`
      return isSecretTarget(left) || (left?.type === "element_binding_expression" ? undefined : false);
    }
    case "anonymous_object_creation_expression":
      return isSecretTarget(previousPart(child));
    case "binary_expression": {
      const operator = parent.childForFieldName("operator")?.text ?? "";
      if (operator === "+" || operator === "??") {
        return undefined;
      }
      const left = parent.childForFieldName("left");
      return isSecretTarget(left?.id === child.id ? parent.childForFieldName("right") : left);
    }
    case "is_pattern_expression":
      return isSecretTarget(parent.childForFieldName("expression"));
    case "switch_statement":
      return isSecretTarget(parent.childForFieldName("value"));
    case "switch_section":
      return child.type.endsWith("pattern") ? undefined : isInSecretMember(parent);
    case "subpattern":
      return isSecretTarget(previousPart(child));
    case "conditional_expression":
      return parent.childForFieldName("condition")?.id === child.id ? false : undefined;
    case "argument":
    case "attribute_argument": {
      const name = parent.childForFieldName("name");
      return name !== null && isSecretName(name.text) ? true : undefined;
    }
    case "initializer_expression":
      // `{ "ApiKey", "x" }` in a dictionary. In a list, every text stands for itself.
      return parent.parent?.type === "initializer_expression" && isNamedByText(previousPart(child)) ? true : undefined;
    case "argument_list":
    case "parameter_list":
    case "attribute_argument_list":
    case "tuple_expression":
      // `Add("ApiKey", "x")` and `("ApiKey", "x")`.
      return isNamedByText(previousPart(child)) ? true : undefined;
    case "bracketed_argument_list":
    case "element_binding_expression":
    case "throw_expression":
    case "throw_statement":
      return false;
    case "attribute": {
      const name = parent.childForFieldName("name")?.text ?? "";
      return isSecretName(name) || (name === "DefaultValue" && isSecretName(parent.parent?.parent?.childForFieldName("name")?.text ?? ""));
    }
    case "object_creation_expression":
      return isSecretName(parent.childForFieldName("type")?.text ?? "") ? true : undefined;
    case "invocation_expression":
      return parent.childForFieldName("function")?.id === child.id ? undefined : checkCall(parent);
    case "switch_expression_arm":
      return child.type.endsWith("pattern") ? isSecretTarget(parent.parent?.namedChildren[0]) : undefined;
    default:
      return parent.type.endsWith("_expression") || VALUE_NODES.has(parent.type) || parent.type.endsWith("_element") || parent.type.endsWith("_clause") || parent.type.endsWith("_statement") && VALUE_NODES.has(child.type)
        ? undefined : false;
  }
}

/** `SetPassword("x")` and `password.Equals("x")` have a secret; `GetSecret("name")` has only its name. */
function checkCall(call: Node): boolean | undefined {
  const target = call.childForFieldName("function");
  const name = target?.type === "member_access_expression" ? target.childForFieldName("name") : target;
  if (name === null || OTHER_USE.test(name.text)) {
    return false;
  }
  if (isSecretName(name.text)) {
    return true;
  }
  if (ASSERTS.test(name.text)) {
    return call.childForFieldName("arguments")?.namedChildren.some(isSecretTarget) ? true : undefined;
  }
  return target?.type === "member_access_expression" && COMPARES.test(name.text) && isSecretTarget(target.childForFieldName("expression")) ? true : undefined;
}

/** `password`, `options.Password`, `config["Smtp:Password"]`. */
function isSecretTarget(node: Node | null | undefined): boolean {
  if (node === null || node === undefined) {
    return false;
  }
  switch (node.type) {
    case "identifier":
      return isSecretName(node.text);
    case "member_access_expression": {
      const name = node.childForFieldName("name")?.text ?? "";
      return isSecretName(name) || (/^(?:Value|Text)$/.test(name) && isSecretTarget(node.childForFieldName("expression")));
    }
    case "element_access_expression":
    case "element_binding_expression": {
      const list = node.childForFieldName("subscript") ?? node;
      return list.namedChildren.some(isNamedByText) || isSecretTarget(node.childForFieldName("expression"));
    }
    case "argument":
    case "parenthesized_expression":
    case "postfix_unary_expression":
    case "conditional_access_expression":
    case "member_binding_expression":
      return isSecretTarget(node.namedChildren[node.namedChildren.length - 1]);
    case "invocation_expression":
      return isSecretTarget(node.childForFieldName("function"));
    default:
      return false;
  }
}

/** A text that is the name of a secret: `"ApiKey"`, `"Smtp:Password"`. */
function isNamedByText(node: Node | undefined): boolean {
  if (node === undefined) {
    return false;
  }
  if (node.type === "argument" || node.type.endsWith("_element")) {
    return isNamedByText(node.namedChildren[node.namedChildren.length - 1]);
  }
  const name = /^[$@]*"+([@\w.:-]+)"+$/.exec(node.text);
  if (name !== null) {
    return isSecretName(name[1]);
  }
  // `Add(Names.ApiKey, "x")`, but not `(password, "x")`: those are two values.
  return node.type === "member_access_expression" && isSecretName(node.childForFieldName("name")?.text ?? "") && !/^[a-z_]/.test(node.text);
}

function previousPart(node: Node): Node | undefined {
  let previous = node.previousNamedSibling;
  while (previous !== null && previous.type === "comment") {
    previous = previous.previousNamedSibling;
  }
  return previous ?? undefined;
}

function isInSecretMember(node: Node): boolean {
  for (let parent: Node | null = node; parent !== null; parent = parent.parent) {
    if (parent.type === "method_declaration" || parent.type === "property_declaration" || parent.type === "local_function_statement") {
      return isSecretName(parent.childForFieldName("name")?.text ?? "");
    }
  }
  return false;
}

/** The code of a statement up to `end`, with "hidden" in place of secret texts. */
export function textWithoutSecrets(node: Node, end: number): string {
  let code = "";
  let done = node.startIndex;
  for (const text of node.descendantsOfType(TEXT_TYPES)) {
    if (text === null || text.startIndex < done || text.endIndex > end) {
      continue;
    }
    const hidden = isSecretText(text) ? "\"" + HIDDEN + "\"" : hideInText(text);
    code += node.text.slice(done - node.startIndex, text.startIndex - node.startIndex) + hidden;
    done = text.endIndex;
  }
  return code + node.text.slice(done - node.startIndex, end - node.startIndex);
}

function hideInText(node: Node): string {
  const parts = readTextParts(node);
  let text = "";
  for (const part of parts) {
    text += typeof part === "string" ? part.replace(/["\\]/g, " ") : part.text.replace(/["\\]/g, " ");
  }
  return node.text === text || !text.includes(HIDDEN) ? node.text : "\"" + text + "\"";
}
