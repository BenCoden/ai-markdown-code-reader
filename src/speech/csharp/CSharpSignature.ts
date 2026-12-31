import type { Node } from "web-tree-sitter";
import { mark, markToken, speakName, speakNode } from "./CSharpOptions";
import type { CSharpOptions } from "./CSharpOptions";
import { applyPronunciation } from "../Pronunciation";
import { partsOf, speakArgument, speakInner, speakValue } from "./CSharpExpressions";
import { sentence, valueOf } from "./CSharpStatements";
import { joinAnd, speakReturnType, speakType, taskResult, withArticle } from "./CSharpTypes";

/** Modifiers that change what a member does (requirements section 10.3). */
const SPOKEN_MODIFIERS = new Set(["static", "async", "abstract", "virtual", "override"]);

/** Who can use a member. Only read with `csharp.readAccessModifiers`. */
const ACCESS_MODIFIERS = new Set(["public", "private", "protected", "internal"]);

/** With more parameters than this, only their names are read. */
const MAX_TYPED_PARAMETERS = 3;

interface Parameter {
  type: string;
  name: string;
}

/** The words for what a type declaration declares. */
export const TYPE_KINDS: Record<string, string> = {
  class_declaration: "Class",
  struct_declaration: "Struct",
  record_declaration: "Record",
  interface_declaration: "Interface",
  enum_declaration: "Enum"
};

const OPERATOR_NAMES: Record<string, string> = {
  "+": "plus",
  "-": "minus",
  "*": "times",
  "/": "divided by",
  "%": "modulo",
  "==": "equals",
  "!=": "does not equal",
  "<": "is less than",
  ">": "is greater than",
  "<=": "is at most",
  ">=": "is at least",
  "!": "not",
  "++": "increment",
  "--": "decrement",
  "&": "and",
  "|": "or"
};

/** "Async method Get By Id Async. Takes int id. Returns a nullable Order." */
export function speakMethod(node: Node, options: CSharpOptions): string {
  return speakCallable(node, "method " + nameOf(node, options) + speakTypeParameters(node, options), options);
}

/**
 * The declaration line of a member (requirements section 10.3), or undefined when the node isn't one.
 * With `readValues` the values of fields and properties are part of it, not only those of simple constants.
 */
export function speakMember(node: Node, options: CSharpOptions, readValues = false): string | undefined {
  switch (node.type) {
    case "method_declaration":
    case "local_function_statement":
      return speakMethod(node, options);
    case "delegate_declaration":
      return speakCallable(node, markToken("delegate", node, "delegate", options) + " " + nameOf(node, options) + speakTypeParameters(node, options), options);
    case "indexer_declaration":
      return speakCallable(node, markToken("indexer", node, "this", options), options);
    case "operator_declaration": {
      const operator = node.childForFieldName("operator");
      const symbol = operator?.text ?? "";
      const spoken = OPERATOR_NAMES[symbol] ?? speakName(symbol, options);
      return speakCallable(node, markToken("operator", node, "operator", options) + " " + (operator === null ? spoken : mark(spoken, operator, options)), options);
    }
    case "conversion_operator_declaration":
      return speakConversion(node, options);
    case "constructor_declaration": {
      const names = parameterNames(node.childForFieldName("parameters"), options);
      return capitalize(speakModifiers(node, options) + "constructor") + (names.length === 0 ? "" : ", takes " + joinAnd(names)) + ".";
    }
    case "destructor_declaration":
      return "Finalizer.";
    case "property_declaration":
      return speakVariable(node, "property", nameOf(node, options), node.childForFieldName("type"), readValues ? speakPropertyValue(node, options) : speakAccess(node), options);
    case "event_declaration":
      return speakVariable(node, markToken("event", node, "event", options), nameOf(node, options), node.childForFieldName("type"), "", options);
    case "event_field_declaration":
      return speakFields(node, markToken("event", node, "event", options), readValues, options);
    case "field_declaration":
    case "local_declaration_statement":
      return speakFields(node, "field", readValues, options);
    default:
      return undefined;
  }
}

/** "Class Admin, inherits from User, implements I Auditable." */
export function speakTypeDeclaration(node: Node, options: CSharpOptions): string {
  const kind = TYPE_KINDS[node.type].toLowerCase();
  let spoken = capitalize(speakModifiers(node, options) + markToken(kind, node, kind, options)) + " " + nameOf(node, options) + speakTypeParameters(node, options);
  if (hasModifier(node, "readonly")) {
    spoken += ", " + markToken("read-only", node, "readonly", options);
  }
  const list = childOfType(node, "parameter_list");
  if (node.type === "record_declaration") {
    const parameters = speakParameterList(list, options);
    spoken += parameters === undefined ? "" : ", with " + parameters;
  } else {
    const names = parameterNames(list, options);
    spoken += names.length === 0 ? "" : ", takes " + joinAnd(names);
  }
  return sentence(spoken + speakBases(node, options));
}

/** "Test Method attribute." for each attribute, or with its arguments: "Route attribute, with 'orders'." */
export function speakAttributes(node: Node, options: CSharpOptions): string[] {
  const spoken: string[] = [];
  if (options.attributes === "skip") {
    return spoken;
  }
  for (const list of node.namedChildren) {
    if (list.type !== "attribute_list") {
      continue;
    }
    for (const attribute of list.namedChildren) {
      const name = attribute.childForFieldName("name");
      if (attribute.type === "attribute" && name !== null) {
        const values = options.attributes === "full" ? speakAttributeArguments(childOfType(attribute, "attribute_argument_list"), options) : "";
        spoken.push(sentence(speakType(name, options) + " attribute" + (values.length === 0 ? "" : ", with " + values)));
      }
    }
  }
  return spoken;
}

function speakAttributeArguments(list: Node | null, options: CSharpOptions): string {
  const spoken: string[] = [];
  for (const argument of list === null ? [] : partsOf(list)) {
    spoken.push(speakArgument(argument, options));
  }
  return joinAnd(spoken);
}

/** An enum's own base is its number type, which isn't read. */
function speakBases(node: Node, options: CSharpOptions): string {
  const list = childOfType(node, "base_list");
  if (list === null || node.type === "enum_declaration") {
    return "";
  }
  let base = "";
  const interfaces: string[] = [];
  for (const child of list.namedChildren) {
    if (child.type === "argument_list" || child.type === "comment") {
      continue;
    }
    const type = child.type === "primary_constructor_base_type" ? child.childForFieldName("type") ?? child : child;
    const isBaseClass = base.length === 0 && interfaces.length === 0 && canHaveBaseClass(node) && !isInterfaceName(type);
    if (isBaseClass) {
      base = speakType(type, options);
    } else {
      interfaces.push(speakType(type, options));
    }
  }
  const verb = node.type === "interface_declaration" ? ", inherits from " : ", implements ";
  return (base.length === 0 ? "" : ", inherits from " + base) + (interfaces.length === 0 ? "" : verb + joinAnd(interfaces));
}

function canHaveBaseClass(node: Node): boolean {
  return node.type === "class_declaration" || node.type === "record_declaration";
}

/** `IOrderService`, `Shop.IOrderService` and `IStore<Order>` are interfaces; `Item` is not. */
function isInterfaceName(type: Node): boolean {
  const name = type.type === "qualified_name" ? type.childForFieldName("name") ?? type : type;
  return /^I[A-Z]/.test(name.text);
}

/** Modifiers, what it is, then "Takes ..." and "Returns ...". */
function speakCallable(node: Node, what: string, options: CSharpOptions): string {
  const sentences = [sentence(speakModifiers(node, options) + what)];
  const parameters = speakParameters(node.childForFieldName("parameters"), options);
  if (parameters !== undefined) {
    sentences.push(parameters);
  }
  // Methods have a "returns" field; everything else has "type".
  const returns = node.childForFieldName("returns") ?? node.childForFieldName("type");
  const returned = returns === null ? undefined : speakReturnType(returns, options);
  if (returned !== undefined && returned.length > 0) {
    sentences.push("Returns " + returned + ".");
  }
  return sentences.join(" ");
}

/** "Implicit conversion to int. Takes Money value." */
function speakConversion(node: Node, options: CSharpOptions): string {
  const kind = childOfType(node, "explicit") === null ? markToken("Implicit", node, "implicit", options) : markToken("Explicit", node, "explicit", options);
  const type = node.childForFieldName("type");
  const parameters = speakParameters(node.childForFieldName("parameters"), options);
  return kind + " conversion to " + (type === null ? "" : speakType(type, options)) + "." + (parameters === undefined ? "" : " " + parameters);
}

/** `int a, b;` declares two fields, read as two sentences. */
function speakFields(node: Node, what: string, readValues: boolean, options: CSharpOptions): string | undefined {
  const declaration = childOfType(node, "variable_declaration");
  if (declaration === null) {
    return undefined;
  }
  const isConstant = hasModifier(node, "const");
  const sentences: string[] = [];
  for (const variable of declaration.namedChildren) {
    if (variable.type !== "variable_declarator") {
      continue;
    }
    const type = declaration.childForFieldName("type");
    const value = valueOf(variable);
    let suffix = isConstant ? ", " + markToken("constant", node, "const", options) : hasModifier(node, "readonly") ? ", " + markToken("read-only", node, "readonly", options) : "";
    if (value !== undefined && (readValues || (isConstant && isPlainValue(value)))) {
      suffix += ", " + markToken("equals", variable, "=", options) + " " + speakValue(value, type, options);
    }
    sentences.push(speakVariable(node, what, nameOf(variable, options), type, suffix, options));
  }
  return sentences.length === 0 ? undefined : sentences.join(" ");
}

/** "Field repository, an I Order Repository, read-only." */
function speakVariable(node: Node, what: string, name: string, type: Node | null, suffix: string, options: CSharpOptions): string {
  let spokenType = "";
  if (type !== null) {
    // Tuples already start with "a pair of".
    spokenType = ", " + (type.type === "tuple_type" ? speakType(type, options) : withArticle(speakType(type, options)));
  }
  return sentence(speakModifiers(node, options) + what + " " + name + spokenType + suffix);
}

/** What can be done with a property from anywhere: `{ get; }` and `=>` are read-only. */
function speakAccess(node: Node): string {
  const accessors = node.childForFieldName("accessors");
  if (accessors === null) {
    return ", read-only";
  }
  let reads = false;
  let writes = false;
  for (const accessor of accessors.namedChildren) {
    reads = reads || childOfType(accessor, "get") !== null;
    writes = writes || childOfType(accessor, "set") !== null || childOfType(accessor, "init") !== null;
  }
  if (reads === writes) {
    return "";
  }
  return reads ? ", read-only" : ", write-only";
}

/** Full level: `=> value` and `= value`. A property without `set` is read-only, which `=>` already says. */
function speakPropertyValue(node: Node, options: CSharpOptions): string {
  const value = node.childForFieldName("value");
  if (value === null) {
    return speakAccess(node);
  }
  if (value.type === "arrow_expression_clause") {
    return ", " + markToken("returns", value, "=>", options) + " " + speakInner(value, options);
  }
  return speakAccess(node) + ", " + markToken("equals", node, "=", options) + " " + speakValue(value, node.childForFieldName("type"), options);
}

/** A number, text, true, false or null, short enough to be part of a signature. */
function isPlainValue(value: Node): boolean {
  if (value.type === "prefix_unary_expression") {
    return value.namedChildren.length === 1 && isPlainValue(value.namedChildren[0]);
  }
  return /^(integer|real|string|verbatim_string|character|boolean|null)_literal$/.test(value.type);
}

/** False for `void`, a plain `Task`, constructors and finalizers. */
export function returnsValue(node: Node): boolean {
  const type = node.childForFieldName("returns") ?? node.childForFieldName("type");
  return type !== null && taskResult(type) !== undefined;
}

function nameOf(node: Node, options: CSharpOptions): string {
  return speakNode(node.childForFieldName("name"), options);
}

export function childOfType(node: Node, type: string): Node | null {
  for (const child of node.children) {
    if (child.type === type) {
      return child;
    }
  }
  return null;
}

function hasModifier(node: Node, modifier: string): boolean {
  for (const child of node.namedChildren) {
    if (child.type === "modifier" && child.text === modifier) {
      return true;
    }
  }
  return false;
}

function speakModifiers(node: Node, options: CSharpOptions): string {
  let spoken = "";
  for (const child of node.namedChildren) {
    if (child.type !== "modifier") {
      continue;
    }
    // Operators are always static, so that says nothing.
    const isSpoken = SPOKEN_MODIFIERS.has(child.text) && node.type !== "operator_declaration";
    if (isSpoken || (options.readAccessModifiers && ACCESS_MODIFIERS.has(child.text))) {
      spoken += mark(applyPronunciation(child.text, options.words), child, options) + " ";
    }
  }
  return spoken;
}

function speakTypeParameters(node: Node, options: CSharpOptions): string {
  const list = childOfType(node, "type_parameter_list");
  if (list === null) {
    return "";
  }
  const names: string[] = [];
  for (const parameter of list.namedChildren) {
    names.push(speakNode(parameter.childForFieldName("name") ?? parameter, options));
  }
  return ", generic in " + joinAnd(names);
}

function speakParameters(list: Node | null, options: CSharpOptions): string | undefined {
  const spoken = speakParameterList(list, options);
  return spoken === undefined ? undefined : "Takes " + spoken + ".";
}

/** "int id and bool force", or "4 parameters: a, b, c, d". */
function speakParameterList(list: Node | null, options: CSharpOptions): string | undefined {
  const parameters = readParameters(list, options);
  if (parameters.length === 0) {
    return undefined;
  }
  if (parameters.length > MAX_TYPED_PARAMETERS) {
    return parameters.length + " parameters: " + parameterNames(list, options).join(", ");
  }
  const parts: string[] = [];
  for (const parameter of parameters) {
    parts.push((parameter.type + " " + parameter.name).trim());
  }
  return joinAnd(parts);
}

function parameterNames(list: Node | null, options: CSharpOptions): string[] {
  const names: string[] = [];
  for (const parameter of readParameters(list, options)) {
    names.push(parameter.name);
  }
  return names;
}

function readParameters(list: Node | null, options: CSharpOptions): Parameter[] {
  const parameters: Parameter[] = [];
  if (list === null) {
    return parameters;
  }
  let looseType = "";
  for (const child of list.namedChildren) {
    if (child.type === "parameter") {
      const type = child.childForFieldName("type");
      parameters.push({
        type: speakDirection(child, options) + (type === null ? "" : speakType(type, options)),
        name: speakNode(child.childForFieldName("name"), options)
      });
    } else if (child.type === "identifier" && looseType.length > 0) {
      // The parser puts the type and name of a `params` parameter directly in the list.
      parameters.push({ type: looseType, name: speakNode(child, options) });
      looseType = "";
    } else if (child.type !== "attribute_list" && child.type !== "comment") {
      looseType = speakType(child, options);
    }
  }
  return parameters;
}

/** `ref` and `out` change how a parameter is used, so they are read. */
function speakDirection(parameter: Node, options: CSharpOptions): string {
  for (const child of parameter.namedChildren) {
    if (child.type === "modifier" && (child.text === "ref" || child.text === "out")) {
      return mark(child.text, child, options) + " ";
    }
  }
  return "";
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
