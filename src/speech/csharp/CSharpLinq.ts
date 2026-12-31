import type { Node } from "web-tree-sitter";
import { lambdaBody, partsOf, speakExpression } from "./CSharpExpressions";
import { mark } from "./CSharpOptions";
import type { CSharpOptions } from "./CSharpOptions";

interface LinqPhrases {
  /** Without an argument, on its own and after another call. "{}" is what the method is called on. */
  bare?: [string, string];
  /** With a condition or a value, "#". */
  filled?: [string, string];
}

/** How LINQ methods are read (requirements section 10.3, LINQ and lambdas). */
const METHODS: Record<string, LinqPhrases> = {
  Where: { filled: ["{}, where #", "{}, then where #"] },
  Select: { filled: ["{}, select #", "{}, then select #"] },
  SelectMany: { filled: ["{}, select all #", "{}, then select all #"] },
  OrderBy: { filled: ["{}, sorted by #", "{}, then sort by #"] },
  OrderByDescending: { filled: ["{}, sorted by #, descending", "{}, then sort by #, descending"] },
  ThenBy: { filled: ["{}, then by #", "{}, then by #"] },
  ThenByDescending: { filled: ["{}, then by #, descending", "{}, then by #, descending"] },
  GroupBy: { filled: ["{}, grouped by #", "{}, then group by #"] },
  First: { bare: ["the first of {}", "{}, then the first"], filled: ["the first of {}, where #", "{}, then the first where #"] },
  FirstOrDefault: { bare: ["the first of {}, or default", "{}, then the first, or default"], filled: ["the first of {}, or default, where #", "{}, then the first, or default, where #"] },
  Last: { bare: ["the last of {}", "{}, then the last"], filled: ["the last of {}, where #", "{}, then the last where #"] },
  LastOrDefault: { bare: ["the last of {}, or default", "{}, then the last, or default"], filled: ["the last of {}, or default, where #", "{}, then the last, or default, where #"] },
  Single: { bare: ["the only one of {}", "{}, then the only one"], filled: ["the only one of {}, where #", "{}, then the only one where #"] },
  SingleOrDefault: { bare: ["the only one of {}, or default", "{}, then the only one, or default"], filled: ["the only one of {}, or default, where #", "{}, then the only one, or default, where #"] },
  Any: { bare: ["any {}", "{}, then whether any"], filled: ["any {} where #", "{}, then whether any #"] },
  All: { filled: ["all {} where #", "{}, then whether all #"] },
  Count: { bare: ["the count of {}", "{}, then the count"], filled: ["the count of {} where #", "{}, then the count where #"] },
  Sum: { bare: ["the sum of {}", "{}, then the sum"], filled: ["the sum of {}, by #", "{}, then the sum of #"] },
  Average: { bare: ["the average of {}", "{}, then the average"], filled: ["the average of {}, by #", "{}, then the average of #"] },
  Min: { bare: ["the lowest of {}", "{}, then the lowest"], filled: ["the lowest of {}, by #", "{}, then the lowest #"] },
  Max: { bare: ["the highest of {}", "{}, then the highest"], filled: ["the highest of {}, by #", "{}, then the highest #"] },
  Distinct: { bare: ["distinct {}", "{}, then distinct"] },
  ToList: { bare: ["{} to list", "{}, then to list"] },
  ToArray: { bare: ["{} to array", "{}, then to array"] },
  ToDictionary: { filled: ["{} to dictionary, by #", "{}, then to dictionary, by #"] }
};

/**
 * The phrase for a LINQ call, with "{}" where the collection goes. Undefined for other methods, and for calls
 * that don't look like LINQ, such as `box.First(5)` or `Math.Max(a, b)`.
 */
export function findLinqPhrase(method: Node | null, args: Node[], isChained: boolean, options: CSharpOptions): string | undefined {
  const name = method?.text ?? "";
  const phrases = Object.prototype.hasOwnProperty.call(METHODS, name) ? METHODS[name] : undefined;
  if (method === null || phrases === undefined || args.length > 1) {
    return undefined;
  }
  const form = isChained ? 1 : 0;
  if (args.length === 0) {
    return markWords(phrases.bare?.[form]);
  }
  const lambda = partsOf(args[0])[0];
  if (phrases.filled === undefined || lambda?.type !== "lambda_expression") {
    return undefined;
  }
  const body = lambdaBody(lambda);
  if (body === undefined || body.type === "block") {
    return undefined;
  }
  return markWords(phrases.filled[form])?.replace("#", function insertBody(): string {
    return speakExpression(body, options);
  });

  function markWords(phrase: string | undefined): string | undefined {
    return phrase?.replace(/[a-z]+(?: [a-z]+)*/g, function markFound(words: string): string {
      return mark(words, method as Node, options);
    });
  }
}
