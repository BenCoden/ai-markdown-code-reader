import * as assert from "node:assert/strict";
import * as path from "node:path";
import { parseMarkdown } from "../../src/markdown/MarkdownPipeline";
import { DEFAULT_CSHARP_SETTINGS } from "../../src/speech/csharp/CSharpOptions";
import type { CSharpSettings } from "../../src/speech/csharp/CSharpOptions";
import { CSharpParser } from "../../src/speech/csharp/CSharpParser";
import { planBlock } from "../../src/speech/SpeechPlanner";

let parser: CSharpParser;

/** How "Use `code`" is read, without "Use". */
function spoken(code: string, settings: Partial<CSharpSettings> = {}, words: Record<string, string> = { Id: "I D" }): string {
  const options = { pronunciation: words, codeDefaultLevel: "summary", codeOtherLanguages: "announce", csharpParser: parser, csharp: { ...DEFAULT_CSHARP_SETTINGS, ...settings } } as const;
  const { blocks } = parseMarkdown("Use `" + code + "`");
  return planBlock(blocks[0], options)?.spokenText.replace(/^Use |\.$/g, "") ?? "";
}

describe("Operators in inline code", function () {
  before(async function () {
    parser = await CSharpParser.load(path.join(process.cwd(), "dist"));
  });

  it("are read in the words of the Full level", function () {
    const cases: Array<[string, string]> = [
      ["x != null", "x is not null"],
      ["x!=null", "x is not null"],
      ["order.Customer == null", "order Customer is null"],
      ["count >= 5", "count is at least 5"],
      ["node >= 18", "node is at least 18"],
      ["Count > 0", "Count is greater than zero"],
      ["i<10", "i is less than 10"],
      ["order.Total > limit", "order Total is greater than limit"],
      ["isOpen && !isPaid", "is Open and not is Paid"],
      ["a || b", "a or b"],
      ["!order.IsPaid", "not order Is Paid"],
      ["name ?? \"none\"", "name, or 'none' if null"],
      ["total += line.Price", "add line Price to total"],
      ["i % 2 == 0", "i modulo 2 equals zero"],
      ["count - 1", "count minus 1"],
      ["(a + b) * 2", "a plus b, times 2"],
      ["x => x.Id", "a function of x: x I D"],
      ["x > 5 ? 1 : 2", "if x is greater than 5 then 1, otherwise 2"],
      ["if (x != null)", "if x is not null"],
      ["while (i < 10)", "while i is less than 10"],
      ["return x == null;", "return x is null"]
    ];
    for (const [code, expected] of cases) {
      assert.equal(spoken(code), expected, code);
    }
  });

  it("are left out as before when it isn't clearly C#", function () {
    const cases: Array<[string, string]> = [
      ["npm run build --watch", "npm run build watch"],
      ["npm install && npm test", "npm install npm test"],
      ["git log --oneline", "git log oneline"],
      ["src/app", "src app"],
      ["src/app/Order.cs", "src app Order cs"],
      ["<div>", "div"],
      ["List<string>", "List string"],
      ["read-aloud", "read aloud"],
      ["Ctrl+S", "Ctrl S"],
      ["Ctrl+1", "Ctrl 1"],
      ["File > Open", "File Open"],
      ["Settings > Accounts", "Settings Accounts"],
      ["dev / prod", "dev prod"],
      ["Chapter - 5", "Chapter 5"],
      ["3 - 5", "3 5"],
      ["orders.txt > copy.txt", "orders txt copy txt"],
      ["Order => OrderDto", "Order Order Dto"],
      ["!important", "important"],
      ["C++", "C"],
      ["Timeout = 30", "Timeout 30"],
      ["x === null", "x null"],
      ["package-lock != null", "package lock null"],
      ["**/*.cs", "cs"],
      ["--force", "force"],
      ["a >=", "a"]
    ];
    for (const [code, expected] of cases) {
      assert.equal(spoken(code), expected, code);
    }
  });

  it("don't stop a word of your own list", function () {
    assert.equal(spoken("a == b", {}, { "a == b": "same" }), "same");
  });

  it("never read a password", function () {
    assert.equal(spoken("password == \"x1y2\""), "password equals hidden");
    assert.ok(!spoken("apiKey != \"abc123\" && ready").includes("abc"));
  });

  it("follow the Async setting, and so do names", function () {
    const off = { readAsyncSuffix: false };
    assert.equal(spoken("SaveAsync()"), "Save Async");
    assert.equal(spoken("SaveAsync()", off), "Save");
    assert.equal(spoken("store.SaveAsync(order)", off), "store Save order");
    assert.equal(spoken("await store.CountAsync() > 5", off), "await store Count is greater than 5");
    assert.equal(spoken("Async", off), "Async");
    assert.equal(spoken("AsyncId", off), "Async I D");
  });
});
