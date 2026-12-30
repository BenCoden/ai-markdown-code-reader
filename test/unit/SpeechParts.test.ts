import * as assert from "node:assert/strict";
import { splitSpeech } from "../../src/speech/SpeechParts";

describe("splitSpeech", function () {
  it("keeps short text whole", function () {
    assert.deepEqual(splitSpeech("One. Two."), ["One. Two."]);
    assert.equal(splitSpeech("Word. ".repeat(50).trim()).length, 1);
  });

  it("splits long text at the end of sentences, with a short first part, and loses nothing", function () {
    const text = "This is a sentence with some words. ".repeat(100).trim();
    const parts = splitSpeech(text);
    assert.equal(parts.join(" "), text);
    assert.ok(parts[0].length <= 250);
    for (const part of parts) {
      assert.ok(part.length <= 801);
      assert.ok(part.endsWith("words."));
    }
  });

  it("splits at commas or spaces without sentences, and anywhere without spaces", function () {
    const list = "item number one, ".repeat(100).trim();
    assert.equal(splitSpeech(list).join(" "), list);
    assert.ok(splitSpeech(list)[0].endsWith(","));
    const words = "word ".repeat(300).trim();
    assert.equal(splitSpeech(words).join(" "), words);
    assert.equal(splitSpeech("x".repeat(3000)).join(""), "x".repeat(3000));
  });

  it("does not cut an emoji in half", function () {
    for (const start of ["", "x"]) {
      const text = start + "\u{1F600}".repeat(1000);
      const parts = splitSpeech(text);
      assert.equal(parts.join(""), text);
      for (const part of parts) {
        assert.ok(!/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/.test(part));
      }
    }
  });

  it("does not split inside a number or a name", function () {
    const text = "Version 1.2.3 of .NET is here, ".repeat(40).trim();
    for (const part of splitSpeech(text)) {
      assert.ok(/^Version/.test(part) && /here,$/.test(part), part);
    }
  });
});
