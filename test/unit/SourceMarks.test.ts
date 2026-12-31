import * as assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import * as path from "node:path";
import { parseMarkdown } from "../../src/markdown/MarkdownPipeline";
import type { BlockModel } from "../../src/markdown/types";
import { mergePronunciation } from "../../src/speech/Pronunciation";
import { addSources, SourceMarks } from "../../src/speech/SourceMarks";
import { codeLevels, planBlock } from "../../src/speech/SpeechPlanner";
import type { PlannerOptions } from "../../src/speech/SpeechPlanner";
import type { ReadLevel, SpeechUnit, SpokenToken } from "../../src/speech/types";
import { CSharpParser } from "../../src/speech/csharp/CSharpParser";
import type { WordTiming } from "../../src/tts/TtsProvider";

let options: PlannerOptions;

function planCode(tag: string, code: string, level: ReadLevel = "full", extra: Partial<PlannerOptions> = {}): SpeechUnit {
  return planBlock(parseMarkdown("~~~~" + tag + "\n" + code + "\n~~~~").blocks[0], { ...options, ...extra }, level) as SpeechUnit;
}

function tokensOf(unit: SpeechUnit): SpokenToken[] {
  return unit.tokens?.() ?? [];
}

/** "Get Order < GetOrder" for each token. */
function show(unit: SpeechUnit): string[] {
  return tokensOf(unit).map(function showToken(token) { return unit.spokenText.slice(token.start, token.end) + " < " + token.source.text; });
}

function showInline(block: BlockModel): string[] {
  const unit = planBlock(block, options) as SpeechUnit;
  return tokensOf(unit).map(function showToken(token) {
    return unit.spokenText.slice(token.start, token.end) + " < " + token.source.code + ":" + token.source.start + " " + token.source.text;
  });
}

/** One timing for each word, as the voice gives them. */
function timeWords(text: string): WordTiming[] {
  return Array.from(text.matchAll(/[\p{L}\p{N}]+/gu), function toTiming(match, index) {
    return { spokenStart: match.index, spokenEnd: match.index + match[0].length, startMs: index * 100, endMs: index * 100 + 90 };
  });
}

describe("SourceMarks", function () {
  before(async function () {
    options = { pronunciation: mergePronunciation({}), codeDefaultLevel: "summary", codeOtherLanguages: "announce", csharpParser: await CSharpParser.load(path.join(process.cwd(), "dist")) };
  });

  for (const [folder, extension] of [["csharp", ".cs"], ["xml", ".xml"]]) {
    const samples = path.join(process.cwd(), "test", "golden", folder);
    for (const file of readdirSync(samples).filter(function isSample(name) { return name.endsWith(extension); })) {
      it("finds the tokens of " + file, function () {
        const code = readFileSync(path.join(samples, file), "utf8").replace(/\r\n/g, "\n");
        for (const level of codeLevels(folder)) {
          const tokens = tokensOf(planCode(folder, code, level));
          let end = 0;
          for (const token of tokens) {
            assert.equal(code.slice(token.source.start, token.source.end), token.source.text);
            assert.ok(token.start >= end && token.end > token.start);
            end = token.end;
          }
          // Summary never has any. Signatures of loose statements only counts them.
          assert.equal(tokens.length > 0, level === "full" || (level === "signatures" && !/^(expressions|linq|statements)\.cs$/.test(file)), level);
        }
      });
    }
  }

  it("maps names, operators and keywords to where they are", function () {
    assert.deepEqual(show(planCode("csharp", "if (order is not null)\n{\n    return GetOrderById(order.Id);\n}")), [
      "If < if", "order < order", "is < is", "not < not", "null < null", "Return < return", "Get Order By I D < GetOrderById", "order < order", "I D < Id"
    ]);
    assert.deepEqual(show(planCode("csharp", "found = x != null;")), ["found < found", "to < =", "x < x", "is not < !=", "null < null"]);
  });

  it("tells equal names apart", function () {
    const tokens = tokensOf(planCode("csharp", "total = total + total;"));
    assert.deepEqual(tokens.map(function startOf(token) { return token.source.start; }), [0, 6, 8, 14, 16]);
  });

  it("works with other settings and your own words", function () {
    const csharp = { readAccessModifiers: true, attributes: "full", blockEndMarkers: "always", readAsyncSuffix: false } as const;
    const unit = planCode("csharp", "class Shop\n{\n    [Route(\"orders\")]\n    public Task SaveAsync(Order order) { if (order.IsNew) return; }\n}", "full", { csharp, pronunciation: { Order: "purchase order", public: "open" } });
    assert.ok(show(unit).includes("Save < SaveAsync"));
    assert.ok(show(unit).includes("purchase order < Order"));
    assert.ok(show(unit).includes("Open < public"));
    assert.ok(show(unit).includes("orders < \"orders\""));
  });

  it("keeps the places right around hidden secrets", function () {
    const xml = "<settings>\n  <Password>k9f3-aa71</Password>\n  <Name>OwnerA</Name>\n  <add ApiKey=\"k9f3-aa72\" note='x &amp; y & z' id=\"5\"/>\n  <Total>12</Total>\n</settings>";
    assert.deepEqual(show(planCode("xml", xml)), [
      "settings < settings", "Password < Password", "hidden < k9f3-aa71", "Name < Name", "Owner A < OwnerA", "add < add", "Api Key < ApiKey", "hidden < k9f3-aa72",
      "note < note", "x and y and z < x &amp; y & z", "id < id", "5 < 5", "Total < Total", "12 < 12"
    ]);
    // The parser gets changed code here: the text has no end.
    assert.deepEqual(show(planCode("csharp", "total = 5;\nvar password = \"k9f3-aa71")), ["total < total", "to < =", "5 < 5", "Password < password", "equals < =", "hidden < \"k9f3-aa71"]);
  });

  it("finds inline code in a sentence, a list and a table", function () {
    const blocks = parseMarkdown("Call `OrderService.GetById()` or `if (x != null)`, not `x`.\n\n- [ ] Use `a`\n  - then `b`\n\n| `Key` | Value |\n|--|--|\n| one | `Count` |").blocks;
    assert.deepEqual(showInline(blocks[0]), ["Order Service < 0:0 OrderService", "Get By I D < 0:13 GetById", "if < 1:0 if", "x < 1:4 x", "is not < 1:6 !=", "null < 1:9 null", "x < 2:0 x"]);
    assert.deepEqual(showInline(blocks[1]), ["a < 0:0 a"]);
    assert.deepEqual(showInline(blocks[2]), ["b < 0:0 b"]);
    assert.deepEqual(showInline(blocks[3]), ["Key < 0:0 Key"]);
    // "Key: one. Value: Count." The name of the column is in another block.
    assert.deepEqual(showInline(blocks[4]), ["Count < 0:0 Count"]);
  });

  it("has no tokens when the text turns out different", function () {
    const marks = new SourceMarks();
    marks.begin("order");
    assert.deepEqual(marks.resolve(marks.add("order", 0, 5), "orders"), []);
  });

  describe("addSources", function () {
    it("gives every word of a token its place, in every part of a long text", function () {
      const unit = planCode("csharp", "orderTotal = orderTotal + 5;\n".repeat(60));
      assert.ok(unit.parts.length > 2);
      let count = 0;
      for (let part = 0; part < unit.parts.length; part++) {
        for (const timing of addSources(timeWords(unit.parts[part]), unit.spokenText, unit.parts, part, tokensOf(unit))) {
          const word = unit.parts[part].slice(timing.spokenStart, timing.spokenEnd);
          const expected: Record<string, string> = { order: "orderTotal", Total: "orderTotal", to: "=", plus: "+", 5: "5" };
          assert.equal(timing.source?.text, expected[word], word);
          count += word === "plus" ? 1 : 0;
        }
      }
      assert.equal(count, 60);
    });

    it("gives nothing for a word that isn't surely the one in the token", function () {
      const token = { start: 4, end: 9, source: { code: 0, start: 0, end: 5, text: "order" } };
      function sourceOf(start: number, end: number, before?: WordTiming): string | undefined {
        const timing = { spokenStart: start, spokenEnd: end, startMs: 0, endMs: 1 };
        return addSources(before === undefined ? [timing] : [before, timing], "Set order to 5.", ["Set order to 5."], 0, [token]).at(-1)?.source?.text;
      }
      const set = { spokenStart: 0, spokenEnd: 3, startMs: 0, endMs: 1 };
      assert.equal(sourceOf(4, 9, set), "order");
      assert.equal(sourceOf(4, 9), undefined, "a word was skipped");
      assert.equal(sourceOf(4, 7, set), undefined, "half a word");
      assert.equal(sourceOf(0, 9), undefined, "more than the token");
    });
  });
});
