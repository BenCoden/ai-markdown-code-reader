import * as assert from "node:assert/strict";
import { planBlock } from "../../src/speech/SpeechPlanner";
import { speakXmlFull } from "../../src/speech/xml/XmlFull";
import { parseMarkdown } from "../../src/markdown/MarkdownPipeline";
import { DEFAULT_XML_SETTINGS } from "../../src/speech/xml/XmlOptions";

/** Each row is XML and how it is read, after "XML code block. " */
function check(rows: Array<[string, string]>): void {
  for (const [xml, expected] of rows) {
    assert.equal(speakXmlFull(xml, { ...DEFAULT_XML_SETTINGS, words: { Id: "I D" } }), "XML code block. " + expected, xml);
  }
}

describe("XML full", function () {
  it("reads elements, attributes and text (section 11)", function () {
    check([
      ["<?xml version=\"1.0\"?><Order id=\"5\" status=\"open\"><Name>OwnerA</Name></Order>", "Order, with id 5 and status open: Name: Owner A."],
      ["<Order />", "Empty Order."],
      ["<Order></Order>", "Empty Order."],
      ["<Order>\n</Order>", "Empty Order."],
      ["<Name lang=\"en\">OwnerA.</Name>", "Name, with lang en: Owner A."],
      ["<PackageReference Include=\"Newtonsoft.Json\" Version=\"13.0.3\" />", "Package Reference, with Include Newtonsoft Json and Version 13.0.3."],
      ["<x:Grid xmlns:x=\"urn:x\" xmlns=\"urn:y\" x:Name=\"MainGrid\" Tag=\"\"/>", "Grid, with Name Main Grid and Tag empty."]
    ]);
  });

  it("announces three or more of the same in a row", function () {
    check([
      ["<L><Item>a</Item><Item>b</Item><!-- n --><Item>c</Item></L>", "L: Three Items: Item: a. Item: b. Note: n. Item: c."],
      ["<L><Item>a</Item><Item>b</Item><Other/><Item>c</Item></L>", "L: Item: a. Item: b. Empty Other. Item: c."],
      ["<Address/><Address/><Address/>", "Three Addresses: Empty Address. Empty Address. Empty Address."]
    ]);
  });

  it("says what nested elements belong to", function () {
    check([
      ["<A><B t=\"1\"><C><D/></C><E/></B><F/></A>", "A: Inside B, with t 1: Inside C: Empty D. After C. Empty E. After B. Empty F."],
      ["<A><B><C/></B><B><D/></B></A>", "A: Inside B: Empty C. Inside B: Empty D."]
    ]);
  });

  it("reads comments, CDATA, entities and mixed text", function () {
    check([
      ["<!-- Tea & cake --><A/>", "Note: Tea and cake. Empty A."],
      ["<A><!-- <B/> --><C/></A>", "A: Commented-out code. Empty C."],
      ["<A><![CDATA[x < 5 && y]]></A>", "A: Raw text: x less than 5 and y."],
      ["<A>1 &lt; 2 &amp; &quot;so&quot; on &gt; it</A>", "A: 1 less than 2 and so on greater than it."],
      ["<A>Hello <b>big</b> world</A>", "A: Hello. b: big. world."]
    ]);
  });

  it("reads values as names, numbers, links or code", function () {
    check([
      ["<T Text=\"{Binding Path=UserName}\"/>", "T, with Text Binding Path User Name."],
      ["<P Condition=\"'$(Configuration)' == 'Debug'\"/>", "P, with Condition Configuration equals Debug."],
      ["<P><F>net8.0</F><U>https://a.b/c?d=1</U><O>$(OutDir)\\bin</O><D>2027-01-05</D></P>", "P: F: net8.0. U: a link. O: Out Dir bin. D: 2027-01-05."],
      ["<xs:element name=\"OrderId\" type=\"xs:int\"/>", "element, with name Order I D and type int."],
      ["<P Id=\"uuid-6d5db273-540e-4614-b569-0b1f05410c90\"/>", "P, with I D a G U I D."],
      ["<K>\n  " + "QUJD".repeat(15) + "\n  " + "REVG".repeat(5) + "==\n</K>", "K: encoded data."],
      ["<K>...<A>...</A></K>", "K: A."],
      ["<N>\u65e5\u672c\u8a9e</N>", "N: \u65e5\u672c\u8a9e."]
    ]);
  });

  it("reads many comments and CDATA without an end in one go", function () {
    const started = Date.now();
    for (const piece of ["<!--", "<![CDATA["]) {
      speakXmlFull(piece.repeat(30000), { ...DEFAULT_XML_SETTINGS, words: {} });
    }
    assert.ok(Date.now() - started < 1500, String(Date.now() - started) + " ms");
  });

  it("reads broken XML with a best effort, and never throws", function () {
    check([
      ["<Order><Item>", "Order: Empty Item."],
      ["<Order a=\"b & c\"><Item/></Order></Order>", "Order, with a b and c: Empty Item."],
      ["< Order", "Order."]
    ]);
    assert.equal(speakXmlFull("", { ...DEFAULT_XML_SETTINGS, words: {} }), undefined);
    for (const text of ["<", "<>", "</A>", "<!--", "<![CDATA[", "<?xml", "&", "\u0000", "]]>", "<A></B></C>", "<!DOCTYPE", "<A>".repeat(20000)]) {
      speakXmlFull(text, { ...DEFAULT_XML_SETTINGS, words: {} });
    }
  });

  it("is what the Full button reads", function () {
    const block = parseMarkdown("```csproj\n<Project><Nullable>enable</Nullable></Project>\n```").blocks[0];
    const unit = planBlock(block, { pronunciation: {}, codeDefaultLevel: "summary", codeOtherLanguages: "announce" }, "full");
    assert.equal(unit?.spokenText, "XML code block. Project: Nullable: enable.");
    assert.equal(unit?.level, "full");
  });
});
