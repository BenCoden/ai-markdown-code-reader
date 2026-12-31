import type { Node } from "web-tree-sitter";
import { mark, markToken, speakNode } from "./CSharpOptions";
import type { CSharpOptions } from "./CSharpOptions";
import { hasToken, partsOf, speakExpression, speakUnknown } from "./CSharpExpressions";
import { joinAnd, speakType, withArticle } from "./CSharpTypes";

const RELATIONS: Record<string, string> = { ">": "greater than", "<": "less than", ">=": "at least", "<=": "at most" };

/** Speaks a pattern so that it fits after "is": "null", "an Order, called o", "greater than 5". */
export function speakPattern(node: Node | null, options: CSharpOptions): string {
  if (node === null) {
    return "";
  }
  const parts = partsOf(node);
  switch (node.type) {
    case "discard":
      return mark("anything", node, options);
    case "constant_pattern":
      return parts.length === 0 ? speakUnknown(node, options) : speakConstantName(parts[0], options);
    case "negated_pattern":
      return markToken("not", node, "not", options) + " " + speakPattern(parts[0] ?? null, options);
    case "parenthesized_pattern":
      return speakPattern(parts[0] ?? null, options);
    case "and_pattern":
    case "or_pattern":
      return speakPattern(node.childForFieldName("left"), options) + " " + (node.type === "and_pattern" ? markToken("and", node, "and", options) : markToken("or", node, "or", options)) + " " + speakPattern(node.childForFieldName("right"), options);
    case "relational_pattern": {
      const relation = node.child(0);
      return (relation === null ? "" : mark(RELATIONS[relation.text] ?? "", relation, options)) + " " + (parts.length === 0 ? "" : speakExpression(parts[0], options));
    }
    case "type_pattern":
      return withArticle(speakType(parts[0] ?? node, options));
    case "declaration_pattern":
    case "var_pattern":
    case "recursive_pattern":
      return speakDeclaration(node, options);
    case "list_pattern": {
      const items: string[] = [];
      for (const part of parts) {
        items.push(part.type === "slice_pattern" ? "any others" : speakPattern(part, options));
      }
      return items.length === 0 ? "an empty list" : "a list of " + joinAnd(items);
    }
    default:
      return speakExpression(node, options);
  }
}

/** `Status.Open` is read "Open": what it is compared with already says the rest. */
function speakConstantName(node: Node, options: CSharpOptions): string {
  const name = node.type === "member_access_expression" ? node.childForFieldName("name") : null;
  return speakExpression(name ?? node, options);
}

/** `Order { Id: 5 } o` -> "an Order with I D 5, called o". */
function speakDeclaration(node: Node, options: CSharpOptions): string {
  const type = node.childForFieldName("type");
  const properties: string[] = [];
  for (const part of partsOf(node)) {
    if (part.type === "property_pattern_clause" || part.type === "positional_pattern_clause") {
      for (const property of partsOf(part)) {
        const inner = partsOf(property);
        const name = inner.length > 1 ? speakExpression(inner[0], options) + " " : "";
        properties.push(name + speakPattern(inner[inner.length - 1] ?? null, options));
      }
    }
  }
  const isNamedType = type !== null && type.type !== "implicit_type";
  let spoken = isNamedType ? withArticle(speakType(type, options)) : properties.length > 0 ? "something" : hasToken(node, "var") || type !== null ? "anything" : "not null";
  if (properties.length > 0) {
    spoken += " with " + joinAnd(properties);
  }
  const name = node.childForFieldName("name");
  return spoken + (name === null ? "" : ", called " + speakNode(name, options) + ",");
}
