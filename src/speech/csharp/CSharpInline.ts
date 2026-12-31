import type { Node } from "web-tree-sitter";
import { partsOf, speakExpression } from "./CSharpExpressions";
import type { CSharpOptions } from "./CSharpOptions";
import type { CSharpParser } from "./CSharpParser";

/** A cheap test, so most inline code isn't parsed. */
const MAY_HAVE_OPERATOR = /[=!<>&|?+*/%-]/;

/** These mean the same in all languages that have them, and don't stand between words of normal text. */
const CLEAR_OPERATORS = new Set(["==", "!=", ">=", "<=", "&&", "||", "??"]);

const COMPARISONS = new Set(["<", ">"]);
const CALCULATIONS = new Set(["+", "-", "*", "/", "%"]);

/**
 * Inline code with operators, in the words of the Full level: `x != null` -> "x is not null" (E4-3).
 * Undefined when it isn't clearly C#: `src/app`, `File > Open` and `npm run build --watch` look like operators too.
 */
export function speakInlineCSharp(code: string, parser: CSharpParser, options: CSharpOptions): string | undefined {
  if (!MAY_HAVE_OPERATOR.test(code)) {
    return undefined;
  }
  const { word, expression, start } = splitKeyword(code.trim().replace(/;$/, ""));
  const trimmed = code.length - code.trimStart().length;
  const spokenWord = options.marks?.add(word, trimmed, trimmed + word.length) ?? word;
  options.marks?.changed([{ start: 0, end: trimmed + start, length: "_ = ".length }]);
  const parsed = parser.parse("_ = " + expression + ";", options.marks);
  if (parsed === undefined) {
    return undefined;
  }
  try {
    const node = parsed.errorSize === 0 && parsed.nodes.length === 1 ? valueOf(parsed.nodes[0]) : undefined;
    if (node === undefined || hasTightOperator(node) || !isClearlyCSharp(node)) {
      return undefined;
    }
    return (word.length === 0 ? "" : spokenWord + " ") + speakExpression(node, options);
  } finally {
    parsed.dispose();
  }
}

/** `start` is where the expression starts. `if (x > 5)` and `return x > 5` aren't expressions, but what is in them is. */
function splitKeyword(code: string): { word: string; expression: string; start: number } {
  const condition = /^(if|while)\s*\((.*)\)$/s.exec(code);
  if (condition !== null) {
    return { word: condition[1], expression: condition[2], start: code.length - 1 - condition[2].length };
  }
  const result = /^return\s+(.*)$/s.exec(code);
  return result === null ? { word: "", expression: code, start: 0 } : { word: "return", expression: result[1], start: code.length - result[1].length };
}

/** What `_` is set to. */
function valueOf(statement: Node): Node | undefined {
  let node: Node | undefined = statement;
  while (node !== undefined && node.type !== "assignment_expression") {
    const parts: Node[] = partsOf(node);
    node = parts.length === 1 ? parts[0] : undefined;
  }
  return node?.childForFieldName("right") ?? undefined;
}

/** `src/app`, `read-aloud` and `Ctrl+S`: one name, not a calculation. */
function hasTightOperator(node: Node): boolean {
  for (const binary of find(node, "binary_expression")) {
    const operator = binary.childForFieldName("operator");
    if (operator === null || !CALCULATIONS.has(operator.text)) {
      continue;
    }
    const left = binary.childForFieldName("left");
    const right = binary.childForFieldName("right");
    if (left?.endIndex === operator.startIndex || right?.startIndex === operator.endIndex) {
      return true;
    }
  }
  return false;
}

function isClearlyCSharp(node: Node): boolean {
  return find(node, "binary_expression").some(isClearBinary)
    || find(node, "assignment_expression").some(changesValue)
    || find(node, "prefix_unary_expression").some(isClearNot)
    || find(node, "lambda_expression").some(isClearLambda)
    || find(node, "conditional_expression").length > 0;
}

function isClearBinary(node: Node): boolean {
  const operator = node.childForFieldName("operator")?.text ?? "";
  const left = node.childForFieldName("left");
  const right = node.childForFieldName("right");
  if (left === null || right === null) {
    return false;
  }
  if (CLEAR_OPERATORS.has(operator)) {
    return true;
  }
  // "Settings > Accounts" is a menu, and "pages 3 - 5" is a range.
  const isNumber = isNumeric(left) !== isNumeric(right);
  if (COMPARISONS.has(operator)) {
    return isNumber || isMember(left) || isMember(right);
  }
  if (!CALCULATIONS.has(operator)) {
    return false;
  }
  // "Chapter - 5" is a title.
  const isTitle = /^\p{Lu}[\p{L}\d]*$/u.test(left.text) || /^\p{Lu}[\p{L}\d]*$/u.test(right.text);
  return (isNumber && !isTitle) || isMember(left) || isMember(right);
}

/** `total += 5`. A single `=` also stands in settings files, so it says nothing. */
function changesValue(node: Node): boolean {
  return (node.childForFieldName("operator")?.text ?? "=") !== "=";
}

/** `!isOpen` and `!order.IsPaid`, but not `!important`. */
function isClearNot(node: Node): boolean {
  const operand = partsOf(node)[0];
  return node.text.startsWith("!") && operand !== undefined && (isMember(operand) || /^_?[a-z]+[A-Z]\w*$/.test(operand.text));
}

/** `x => x.Id` and `(a, b) => a`, but not `Order => OrderDto`. */
function isClearLambda(node: Node): boolean {
  return /^(?:async\s+)?(?:\w\s*=>|\()/.test(node.text);
}

function isNumeric(node: Node): boolean {
  return node.type === "integer_literal" || node.type === "real_literal";
}

/** `order.Total`, `Count()` and `items[0]`, but not the file `orders.txt`. */
function isMember(node: Node): boolean {
  if (node.type === "member_access_expression") {
    return /^\p{Lu}/u.test(node.childForFieldName("name")?.text ?? "");
  }
  return node.type === "invocation_expression" || node.type === "element_access_expression";
}

/** The node itself and everything in it. */
function find(node: Node, type: string): Node[] {
  const found: Node[] = [];
  for (const child of node.descendantsOfType(type)) {
    if (child !== null) {
      found.push(child);
    }
  }
  return found;
}
