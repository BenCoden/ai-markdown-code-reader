import * as assert from "node:assert/strict";
import { join } from "node:path";
import { parseMarkdown } from "../../src/markdown/MarkdownPipeline";
import { renderHtml } from "../../src/markdown/HtmlRenderer";
import type { BlockModel } from "../../src/markdown/types";
import { ReaderSynthesizer } from "../../src/playback/ReaderSynthesizer";
import { CSharpParser } from "../../src/speech/csharp/CSharpParser";
import { DEFAULT_CSHARP_SETTINGS } from "../../src/speech/csharp/CSharpOptions";
import { planBlock } from "../../src/speech/SpeechPlanner";
import type { PlannerOptions } from "../../src/speech/SpeechPlanner";
import type { SynthesisService, VoiceChoice } from "../../src/tts/SynthesisService";

const SETTINGS = "| Setting | Default | Description |\n|--|:-:|--:|\n| speed | 1 | Playback speed. |\n| voice | | The voice |";

/** Stands for every password and key below. It must never be read. */
const SECRET = "Zq7hunterX";

const options: PlannerOptions = { pronunciation: { Id: "I D", JSON: "jay-son" }, codeDefaultLevel: "summary", codeOtherLanguages: "announce" };

function speak(markdown: string, changed: Partial<PlannerOptions> = {}): Array<string | undefined> {
  return parseMarkdown(markdown).blocks.map(function plan(block) {
    return planBlock(block, { ...options, ...changed })?.spokenText;
  });
}

function ids(markdown: string): string[] {
  return parseMarkdown(markdown).blocks.map(function id(block: BlockModel) {
    return block.id;
  });
}

describe("Tables", function () {
  before(async function () {
    options.csharpParser = await CSharpParser.load(join(process.cwd(), "dist"));
  });

  it("are announced and read row by row", function () {
    const spoken = [
      "Table, 2 rows, 3 columns. Columns: Setting, Default, Description.",
      "Setting: speed. Default: 1. Description: Playback speed.",
      "Setting: voice. Description: The voice."
    ];
    assert.deepEqual(speak(SETTINGS), spoken);
    assert.deepEqual(speak(SETTINGS.replaceAll("\n", "\r\n")), spoken);
  });

  it("are read without labels, or only announced", function () {
    assert.deepEqual(speak(SETTINGS, { tables: "values" }).slice(1), ["speed. 1. Playback speed.", "voice. The voice."]);
    assert.deepEqual(speak(SETTINGS, { tables: "announce" }), ["Table, 2 rows, 3 columns.", undefined, undefined]);
  });

  it("work without rows, with one column, and without names in the header", function () {
    assert.deepEqual(speak("| a | b |\n|--|--|"), ["Table, 0 rows, 2 columns. Columns: a, b."]);
    assert.deepEqual(speak("| a |\n|--|\n| x"), ["Table, 1 row, 1 column. Column: a.", "a: x."]);
    assert.deepEqual(speak("| | |\n|--|--|\n| speed | 1 |"), ["Table, 1 row, 2 columns.", "speed. 1."]);
  });

  it("skip cells and rows without text, and cells that aren't on the screen", function () {
    assert.deepEqual(speak("| a | b |\n|--|--|\n| 1 |\n| 1 | 2 | 3 |\n| | |\n| - | — |\n| | 5 |").slice(1), ["a: 1.", "a: 1. b: 2.", undefined, "b: 5."]);
  });

  it("read the punctuation in names and cells once", function () {
    assert.deepEqual(speak("| Name: | Done? |\n|--|--|\n| Is it on? | Yes! |"), ["Table, 1 row, 2 columns. Columns: Name, Done?", "Name: Is it on? Done? Yes!"]);
  });

  it("read code, links, line breaks and your words as in other text", function () {
    const table = "| `OrderId` | JSON |\n|--|--|\n| `a \\| b` | [the docs][1] |\n| `x != null` | https://example.com/x |\n| `SaveAsync` | one<br>**two** |\n| `a \\|\\| b` | x \\| y |\n\n[1]: https://example.com";
    assert.deepEqual(speak(table, { csharp: { ...DEFAULT_CSHARP_SETTINGS, readAsyncSuffix: false } }), [
      "Table, 4 rows, 2 columns. Columns: Order I D, jay-son.",
      "Order I D: a b. jay-son: the docs.",
      "Order I D: x is not null. jay-son: link.",
      "Order I D: Save. jay-son: one two.",
      "Order I D: a or b. jay-son: x | y."
    ]);
  });

  it("are read in lists and block quotes", function () {
    const rows = ["Table, 1 row, 1 column. Column: a.", "a: 1."];
    assert.deepEqual(speak("10. Item\n\n    | a |\n    |--|\n    | 1 |\n\n11. Next"), ["Item.", ...rows, "Next."]);
    assert.deepEqual(speak("> Before\n> it\n>\n> | a |\n> |--|\n> | 1 |\n>\n> After"), ["Before it.", ...rows, "After."]);
    assert.deepEqual(speak("- > > Before\n  > > it\n  > >\n  > > | a |\n  > > |--|\n  > > | 1 |"), ["Before it.", ...rows]);
    assert.equal(parseMarkdown("> One\n>\n> - Two").blocks.length, 1);
  });

  it("can be copied from the header, and rows on their own", function () {
    const { blocks } = parseMarkdown("> " + SETTINGS.replaceAll("\n", "\n> "));
    assert.equal(blocks[0].sourceText, SETTINGS);
    assert.equal(blocks[1].sourceText, "| speed | 1 | Playback speed. |");
  });

  it("have every block on the page, and none around another", function () {
    const parsed = parseMarkdown(SETTINGS);
    const html = renderHtml(parsed.tree);
    for (const block of parsed.blocks) {
      assert.ok(html.includes('<tr data-block-id="' + block.id + '"'));
    }
    assert.ok(!html.includes("<table data-block-id"));
  });

  it("keep your place when another cell, a new row or the header changes", function () {
    const before = ids(SETTINGS);
    const cell = ids(SETTINGS.replace("| 1 |", "| 2 |"));
    assert.deepEqual([cell[0], cell[2]], [before[0], before[2]]);
    assert.notEqual(cell[1], before[1]);
    assert.deepEqual(ids(SETTINGS + "\n| new | 1 | x |").slice(0, 3), before);
    assert.deepEqual(ids(SETTINGS.replace("Default", "Value")).slice(1), before.slice(1));
    const twice = ids(SETTINGS + "\n\ntext\n\n" + SETTINGS);
    assert.equal(new Set(twice).size, twice.length);
  });

  it("are read with the new header after it changed", function () {
    const synthesizer = new ReaderSynthesizer({} as SynthesisService, function read() {
      return options;
    }, function voice() {
      return {} as VoiceChoice;
    });
    const before = parseMarkdown(SETTINGS).blocks[1];
    assert.equal(synthesizer.plan(before), synthesizer.plan(before));
    const after = parseMarkdown(SETTINGS.replace("Default", "Value")).blocks[1];
    assert.equal(synthesizer.plan(after)?.spokenText, "Setting: speed. Value: 1. Description: Playback speed.");
  });

  it("hide passwords and keys, under and next to their names", function () {
    const cases: Array<[string, string]> = [
      [`| User | Password |\n|--|--|\n| OwnerA | ${SECRET} |\n| OwnerB | \`${SECRET}\` |`, "User: OwnerB. Password: hidden."],
      [`| User | **API key** |\n|--|--|\n| OwnerA | [${SECRET} b](x) |`, "API key: hidden."],
      [`| Password | User |\n|--|--|\n| ${SECRET} | OwnerA |`, "User: OwnerA."],
      [`| Setting | Value |\n|--|--|\n| Server | db1 |\n| Password | ${SECRET} |`, "Setting: Password. Value: hidden."],
      [`| Setting | Value |\n|--|--|\n| \`DB_PASSWORD\` | correct ${SECRET} staple |`, "Value: hidden."],
      [`| Name | Type | Default | Description |\n|--|--|--|--|\n| ApiKey | string | ${SECRET} | Key for the A |`, "Type: string. Default: hidden. Description: Key for the A."],
      [`| Name | Notes |\n|--|--|\n| ApiKey | ${SECRET} |`, "Notes: hidden."],
      [`| Setting | Dev | Prod |\n|--|--|--|\n| Password | ${SECRET} | ${SECRET}2 |`, "Dev: hidden. Prod: hidden."],
      [`| Password | ${SECRET} |\n|--|--|\n| Server | db1 |`, "hidden: db1."],
      [`| | |\n|--|--|\n| Server | db1 |\n| Password | ${SECRET} |`, "Password. hidden."],
      [`| | |\n|--|--|\n| User | Password |\n| OwnerA | ${SECRET} |`, "OwnerA. hidden."],
      [`| Setting | Value |\n|--|--|\n| Db | Server=x;Password=${SECRET}; |`, "Password=hidden"],
      [`> | Token |\n> |--|\n> | ${SECRET} |`, "Token: hidden."]
    ];
    for (const [table, expected] of cases) {
      for (const tables of ["labels", "values", "announce"] as const) {
        assert.doesNotMatch(speak(table, { tables }).join(" "), /hunter|Zq/i, table);
      }
      assert.ok(speak(table).join(" ").includes(expected), speak(table).join(" ") + "\nexpected: " + expected);
    }
  });

  it("read what is no secret", function () {
    assert.deepEqual(speak("| Model | Tokens |\n|--|--|\n| A | 1,200 |").slice(1), ["Model: A. Tokens: 1,200."]);
    assert.deepEqual(speak("| Password | Required | Rule |\n|--|--|--|\n| | yes | Use 12 characters |").slice(1), ["Required: yes. Rule: Use 12 characters."]);
    assert.deepEqual(speak("| Setting | Value |\n|--|--|\n| PasswordLength | 12 |\n| RequirePassword | true |").slice(1), ["Setting: PasswordLength. Value: 12.", "Setting: RequirePassword. Value: true."]);
  });
});
