import * as assert from "node:assert/strict";
import { speakXmlSummary } from "../../src/speech/xml/XmlSummary";
import { codeLevels, planBlock } from "../../src/speech/SpeechPlanner";
import { parseMarkdown } from "../../src/markdown/MarkdownPipeline";
import { DEFAULT_XML_SETTINGS } from "../../src/speech/xml/XmlOptions";

function check(xml: string, expected: string): void {
  assert.equal(speakXmlSummary(xml, { ...DEFAULT_XML_SETTINGS, words: { Id: "I D" } }), "XML code block. " + expected);
}

describe("XML summary", function () {
  it("names the root and its children", function () {
    check(
      "<?xml version=\"1.0\"?>\n<!-- note -->\n<configuration>\n<appSettings><add key=\"a\"/></appSettings><connectionStrings/><startup/><runtime/></configuration>",
      "Root configuration, with 4 children: app Settings, connection Strings, and 2 more."
    );
    check("<Order><Item>Tea</Item></Order>", "Root Order, with 1 child: Item.");
  });

  it("counts repeated names", function () {
    check(
      "<Project Sdk=\"Microsoft.NET.Sdk\"><PropertyGroup/><ItemGroup/><ItemGroup/></Project>",
      "Root Project, with 3 children: Property Group, 2 Item Groups."
    );
    check("<A><Settings/><Settings/></A>", "Root A, with 2 Settings.");
    check("<A><Address/><Address/><Box/><Box/></A>", "Root A, with 4 children: 2 Addresses, 2 Boxes.");
  });

  it("drops prefixes and namespaces, and reads attributes of an element without children", function () {
    check("<wpf:Grid xmlns:wpf=\"urn:x\"><Grid.RowDefinitions/></wpf:Grid>", "Root Grid, with 1 child: Grid Row Definitions.");
    check("<Button xmlns=\"urn:x\" x:Name=\"Go\" OrderId=\"1\" />", "Root Button, with 2 attributes: Name, Order I D.");
    check("<Name>OwnerA</Name>", "Root Name, with no children.");
  });

  it("reads several roots", function () {
    check("<PackageReference Include=\"A\" />\n<PackageReference Include=\"B\" />\n<Using Include=\"C\" />", "3 elements: 2 Package References, Using.");
    check("<PackageReference Include=\"A\" />\n<PackageReference Include=\"B\" />", "2 Package References.");
    check("...\n<PropertyGroup>\n  <Nullable>enable</Nullable>\n</PropertyGroup>\n...", "Root Property Group, with 1 child: Nullable.");
  });
});

describe("XAML and project file blocks", function () {
  const options = { pronunciation: {}, codeDefaultLevel: "summary", codeOtherLanguages: "announce" } as const;

  it("have Summary and Full buttons and read a summary", function () {
    const blocks = parseMarkdown("```xaml\n<Grid><Button/></Grid>\n```\n\n```csproj\n<Project><PropertyGroup/></Project>\n```").blocks;
    const spoken = blocks.map(function speak(block) {
      assert.deepEqual(codeLevels(block.language), ["summary", "full"]);
      return planBlock(block, options)?.spokenText;
    });
    assert.deepEqual(spoken, [
      "XML code block. Root Grid, with 1 child: Button.",
      "XML code block. Root Project, with 1 child: Property Group."
    ]);
  });
});

describe("malformed XML", function () {
  it("reads what is there", function () {
    check("<Order><Item>", "Root Order, with 1 child: Item.");
    check("<Order><Item></Order>", "Root Order, with 1 child: Item.");
    // A misspelled end tag closes everything that is open.
    check("<Order><Item></Itm><Note/></Order>", "2 elements: Order, Note.");
    check("<Order a=1 b><Item/></Order>", "Root Order, with 1 child: Item.");
    check("<Order>Tea & cake &nbsp; < 5<Item/></Order>", "Root Order, with 1 child: Item.");
    check("<Order>Tea & cake<Item note=\"a & b\"/><Note/>1 < 2</Order>", "Root Order, with 2 children: Item, Note.");
    check("<Order id=\"1\" id=\"2\"><Item/></Order></Order>", "Root Order, with 1 child: Item.");
    check("<Order><Item name=\"a", "Root Order, with no children.");
    check("<Order ", "1 element: Order.");
  });

  it("never throws", function () {
    for (const text of ["", "<", "<>", "</>", "</A>", "<!", "<!--", "<![CDATA[", "<?", "<?xml", "<A", "&", "\u0000", "]]>", "<A></B></C>", "<!DOCTYPE", "< A >", "<1>"]) {
      speakXmlSummary(text, { ...DEFAULT_XML_SETTINGS, words: {} });
    }
    assert.equal(speakXmlSummary("<!-- only a note -->", { ...DEFAULT_XML_SETTINGS, words: {} }), undefined);
    assert.equal(speakXmlSummary("<!-- <a/> only -->", { ...DEFAULT_XML_SETTINGS, words: {} }), undefined);
    assert.equal(speakXmlSummary("<!-- <a/> cut off", { ...DEFAULT_XML_SETTINGS, words: {} }), undefined);
  });

  it("falls back to the line count when there is no element", function () {
    const block = parseMarkdown("```xml\n<!-- a note -->\n```").blocks[0];
    const unit = planBlock(block, { pronunciation: {}, codeDefaultLevel: "summary", codeOtherLanguages: "announce" });
    assert.equal(unit?.spokenText, "XML code block, 1 line.");
  });
});
