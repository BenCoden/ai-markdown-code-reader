import * as assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import * as path from "node:path";
import { parseMarkdown } from "../../src/markdown/MarkdownPipeline";
import { mergePronunciation } from "../../src/speech/Pronunciation";
import { codeLevels, planBlock } from "../../src/speech/SpeechPlanner";
import { CSharpParser } from "../../src/speech/csharp/CSharpParser";
import type { ReadLevel } from "../../src/speech/types";

/**
 * Golden files (E10-1): every sample in test/golden is read at each level with the default settings, and must sound
 * exactly like the text next to it. After a rule changes, run `npm run test:golden` and review what changed in git.
 */
const FOLDER = path.join(process.cwd(), "test", "golden");
const LANGUAGES = [{ folder: "csharp", extension: ".cs", tag: "csharp" }, { folder: "xml", extension: ".xml", tag: "xml" }];
const isUpdate = process.env.UPDATE_GOLDEN === "1";

let parser: CSharpParser;

/** One sentence on each line, so a change is easy to see. */
function speak(code: string, tag: string, level: ReadLevel): string {
  const block = parseMarkdown("~~~~" + tag + "\n" + code + "\n~~~~").blocks[0];
  const unit = planBlock(block, { pronunciation: mergePronunciation({}), codeDefaultLevel: "summary", codeOtherLanguages: "announce", csharpParser: parser }, level);
  return (unit?.spokenText ?? "").replace(/([.!?]) (?=[A-Z])/g, "$1\n") + "\n";
}

/** Git can check files out with Windows line ends. */
function readText(file: string): string {
  return readFileSync(file, "utf8").replace(/\r\n/g, "\n");
}

describe("Golden files", function () {
  before(async function () {
    parser = await CSharpParser.load(path.join(process.cwd(), "dist"));
  });

  for (const { folder, extension, tag } of LANGUAGES) {
    const files = readdirSync(path.join(FOLDER, folder));
    for (const file of files.filter(function isSample(name) { return name.endsWith(extension); })) {
      const name = file.slice(0, -extension.length);
      for (const level of codeLevels(tag)) {
        it(folder + "/" + name + ", " + level, function () {
          const golden = path.join(FOLDER, folder, name + "." + level + ".txt");
          const spoken = speak(readText(path.join(FOLDER, folder, file)), tag, level);
          if (isUpdate) {
            writeFileSync(golden, spoken);
            return;
          }
          assert.ok(existsSync(golden), golden + " is missing. Run npm run test:golden.");
          assert.equal(spoken, readText(golden));
        });
      }
    }

    it(folder + " has no text without a sample", function () {
      for (const file of files.filter(function isText(name) { return name.endsWith(".txt"); })) {
        assert.ok(files.includes(file.replace(/\.\w+\.txt$/, extension)), file);
      }
    });
  }
});
