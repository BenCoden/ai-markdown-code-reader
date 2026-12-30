import type { Node } from "web-tree-sitter";
import { speakText } from "./CSharpExpressions";
import { speakName } from "./CSharpOptions";
import type { CSharpOptions } from "./CSharpOptions";
import { TEXT_TYPES } from "./CSharpSecrets";


const RANKS: Record<number, string> = { 2: "two", 3: "three", 4: "four" };

/** Letters whose names start with a vowel sound: "an X M L Reader", "a U I Panel". */
const VOWEL_LETTERS = "AEFHILMNORSX";

/** Words written with a vowel but spoken with "y" or "w": "a User", "a Unit". */
const CONSONANT_SOUNDS = /^(us[ae]|uni([^mn]|$)|util|uri|udp|uuid|eu|one)/i;

/** Speaks a type (requirements section 10.3, Types): `List<string>` -> "list of string". */
export function speakType(node: Node, options: CSharpOptions): string {
  switch (node.type) {
    case "generic_name":
      return speakGeneric(node, options);
    case "nullable_type":
      return "nullable " + speakType(node.childForFieldName("type") ?? node.namedChildren[0], options);
    case "array_type":
      return speakArray(node, options);
    case "tuple_type":
      return speakTuple(node, options);
    case "qualified_name":
    case "alias_qualified_name":
      // `System.IO.Stream` is read by its last name; the rest only says where it lives.
      return speakType(node.childForFieldName("name") ?? node.namedChildren[node.namedChildren.length - 1], options);
    case "identifier":
    case "predefined_type":
      return speakName(node.text, options);
    default:
      return speakUnknownType(node, options);
  }
}

/** With "a" or "an" where it reads naturally. Plain type names have none: "Returns Order". */
export function speakReturnType(node: Node, options: CSharpOptions): string | undefined {
  const inner = taskResult(node);
  if (inner === undefined) {
    return undefined;
  }
  const spoken = speakType(inner, options);
  if (inner.type === "tuple_type" || inner.type === "identifier" || inner.type === "qualified_name") {
    return spoken;
  }
  return withArticle(spoken);
}

export function withArticle(spoken: string): string {
  const first = spoken.split(" ")[0];
  const vowel = first.length === 1 ? VOWEL_LETTERS.includes(first.toUpperCase()) : /^[aeiou]/i.test(first) && !CONSONANT_SOUNDS.test(first);
  return (vowel ? "an " : "a ") + spoken;
}

/** "a", "a and b", "a, b and c". */
export function joinAnd(parts: string[]): string {
  if (parts.length < 2) {
    return parts.join("");
  }
  return parts.slice(0, -1).join(", ") + " and " + parts[parts.length - 1];
}

/** What the caller gets: `Task<Order>` -> `Order`. Undefined for `void` and a plain `Task`. */
export function taskResult(node: Node): Node | undefined {
  if (node.text === "void" || node.text === "Task" || node.text === "ValueTask") {
    return undefined;
  }
  if (node.type === "generic_name" && /^(Value)?Task$/.test(node.namedChildren[0].text)) {
    return typeArguments(node)[0] ?? node;
  }
  return node;
}

function speakGeneric(node: Node, options: CSharpOptions): string {
  const name = node.namedChildren[0].text;
  const args: string[] = [];
  for (const argument of typeArguments(node)) {
    args.push(speakType(argument, options));
  }
  if (args.length === 0) {
    return speakName(name, options);
  }
  switch (name) {
    case "List":
      return "list of " + args[0];
    case "Dictionary":
      return "dictionary of " + args.join(" to ");
    case "Action":
      return "action taking " + joinAnd(args);
    case "Func": {
      const result = args[args.length - 1];
      return args.length === 1 ? "function to " + result : "function from " + joinAnd(args.slice(0, -1)) + " to " + result;
    }
    default:
      return speakName(name, options) + " of " + joinAnd(args);
  }
}

function typeArguments(node: Node): Node[] {
  for (const child of node.namedChildren) {
    if (child.type === "type_argument_list") {
      return child.namedChildren;
    }
  }
  return [];
}

function speakArray(node: Node, options: CSharpOptions): string {
  const element = speakType(node.childForFieldName("type") ?? node.namedChildren[0], options);
  const rank = (node.childForFieldName("rank")?.text ?? "").split(",").length;
  return (rank > 1 ? (RANKS[rank] ?? String(rank)) + "-dimensional " : "") + element + " array";
}

function speakTuple(node: Node, options: CSharpOptions): string {
  const parts: string[] = [];
  for (const element of node.namedChildren) {
    const type = element.childForFieldName("type");
    const name = element.childForFieldName("name");
    const spoken = type === null ? "" : speakType(type, options);
    parts.push(name === null ? spoken : spoken + " " + speakName(name.text, options));
  }
  return (parts.length === 2 ? "a pair of " : "a tuple of ") + joinAnd(parts);
}

/** Rare types (pointers, ref types): their names, without the symbols. */
function speakUnknownType(node: Node, options: CSharpOptions): string {
  if (TEXT_TYPES.includes(node.type)) {
    // In broken code, a call in a class looks like a constructor with texts for types.
    return speakText(node, options);
  }
  if (node.namedChildren.length === 0) {
    return speakName(node.text, options);
  }
  const parts: string[] = [];
  for (const child of node.namedChildren) {
    parts.push(speakType(child, options));
  }
  return parts.join(" ");
}
