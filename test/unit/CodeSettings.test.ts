import * as assert from "node:assert/strict";
import * as path from "node:path";
import { CSharpParser } from "../../src/speech/csharp/CSharpParser";
import { speakCSharpFull } from "../../src/speech/csharp/CSharpFull";
import { DEFAULT_CSHARP_SETTINGS } from "../../src/speech/csharp/CSharpOptions";
import type { CSharpSettings } from "../../src/speech/csharp/CSharpOptions";
import { speakXmlFull } from "../../src/speech/xml/XmlFull";
import { DEFAULT_XML_SETTINGS } from "../../src/speech/xml/XmlOptions";
import { BUILT_IN_PRONUNCIATION, mergePronunciation } from "../../src/speech/Pronunciation";
import { speakInlineCode } from "../../src/speech/ProseSpeaker";

let parser: CSharpParser;

function csharp(code: string, settings: Partial<CSharpSettings>): string | undefined {
  return speakCSharpFull(code, parser, { ...DEFAULT_CSHARP_SETTINGS, ...settings, words: { Id: "I D" } })?.replace("C# code block. ", "");
}

describe("Code settings", function () {
  before(async function () {
    parser = await CSharpParser.load(path.join(process.cwd(), "dist"));
  });

  it("csharp.readAccessModifiers reads who can use a member", function () {
    const code = "public class A { protected internal static int Get() { } private int x; }";
    assert.equal(csharp(code, {}), "Class A. Static method Get. Returns an int. Field x, an int.");
    assert.equal(csharp(code, { readAccessModifiers: true }), "Public class A. Protected internal static method Get. Returns an int. Private field x, an int.");
  });

  it("csharp.attributes reads the name, everything or nothing", function () {
    const code = "[Route(\"orders\", Order = 2)] [HttpGet] void Get() { }";
    assert.equal(csharp(code, {}), "Route attribute. Http Get attribute. Method Get.");
    assert.equal(csharp(code, { attributes: "full" }), "Route attribute, with 'orders' and Order 2. Http Get attribute. Method Get.");
    assert.equal(csharp(code, { attributes: "skip" }), "Method Get.");
  });

  it("csharp.blockEndMarkers says when a block has ended", function () {
    const code = "if (a) { return; } if (b) { Go(); } Stop();";
    assert.equal(csharp(code, { blockEndMarkers: "none" }), "If a: Return. If b: Go. Stop.");
    assert.equal(csharp(code, {}), "If a: Return. If b: Go. After the if. Stop.");
    assert.equal(csharp(code, { blockEndMarkers: "always" }), "If a: Return. After the if. If b: Go. After the if. Stop.");
  });

  it("csharp.readAsyncSuffix reads or drops Async at the end of names", function () {
    const code = "async Task SaveAsync() { await store.WriteAsync(asyncId); }";
    assert.equal(csharp(code, {}), "Async method Save Async. Await store Write Async, with async I D.");
    assert.equal(csharp(code, { readAsyncSuffix: false }), "Async method Save. Await store Write, with async I D.");
  });

  it("xml.namespacePrefixes and xml.groupSiblings change how XML is read", function () {
    const xml = "<x:L><x:A/><x:A/><x:A/></x:L>";
    const words = {};
    assert.equal(speakXmlFull(xml, { ...DEFAULT_XML_SETTINGS, words }), "XML code block. L: Three As: Empty A. Empty A. Empty A.");
    assert.equal(speakXmlFull(xml, { ...DEFAULT_XML_SETTINGS, namespacePrefixes: "read", words }), "XML code block. x L: Three x As: Empty x A. Empty x A. Empty x A.");
    assert.equal(speakXmlFull(xml, { ...DEFAULT_XML_SETTINGS, groupSiblings: false, words }), "XML code block. L: Empty A. Empty A. Empty A.");
  });
});

describe("Names with dots", function () {
  before(async function () {
    parser = await CSharpParser.load(path.join(process.cwd(), "dist"));
  });

  it("use the pronunciation list for .NET", function () {
    const words = mergePronunciation({});
    const spoken = "Microsoft " + BUILT_IN_PRONUNCIATION[".NET"] + " Test S D K";
    assert.equal(speakInlineCode("Microsoft.NET.Test.Sdk", words), spoken);
    assert.equal(speakXmlFull("<P Include=\"Microsoft.NET.Test.Sdk\"/>", { ...DEFAULT_XML_SETTINGS, words }), "XML code block. P, with Include " + spoken + ".");
    assert.equal(speakCSharpFull("namespace Microsoft.NET.Test.Sdk { }", parser, { ...DEFAULT_CSHARP_SETTINGS, words }), "C# code block. Namespace " + spoken + ".");
    assert.equal(speakInlineCode("Microsoft.NET.Sdk", mergePronunciation({ ".NET": "the net" })), "Microsoft the net S D K");
    assert.equal(speakInlineCode("Microsoft.NET.Sdk", mergePronunciation({ ".NET": "" })), "Microsoft N E T S D K");
    assert.equal(speakInlineCode("ASP.NET.Core", words), "A S P dot net Core");
    assert.equal(speakInlineCode("System.Net.Http", words), "System Net Http");
  });
});
