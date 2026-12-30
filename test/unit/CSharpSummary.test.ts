import * as assert from "node:assert/strict";
import * as path from "node:path";
import { CSharpParser } from "../../src/speech/csharp/CSharpParser";
import { speakCSharpSummary } from "../../src/speech/csharp/CSharpSummary";
import { planBlock } from "../../src/speech/SpeechPlanner";
import { parseMarkdown } from "../../src/markdown/MarkdownPipeline";
import { DEFAULT_CSHARP_SETTINGS } from "../../src/speech/csharp/CSharpOptions";

const WORDS = { Id: "I D", Dto: "D T O" };
const OPTIONS = { ...DEFAULT_CSHARP_SETTINGS, words: WORDS };

let parser: CSharpParser;

function summary(code: string): string | undefined {
  return speakCSharpSummary(code, parser, OPTIONS);
}

function check(code: string, expected: string): void {
  assert.equal(summary(code), "C# code block. " + expected);
}

before(async function loadParser() {
  parser = await CSharpParser.load(path.resolve("dist"));
});

describe("C# summary: types", function () {
  it("names the type and its methods, and counts the rest", function () {
    check(
      "using System;\nnamespace Shop;\npublic class OrderService : IOrderService\n{\n  public string Name { get; set; }\n  public void Load() { }\n  public void Save() { }\n  public bool Validate() => true;\n}",
      "Class Order Service. Three methods: Load, Save, Validate. One property."
    );
  });

  it("counts every variable of a field, constructors and events", function () {
    check(
      "class A { int a, b = 2; event Action Changed; A() { } A(int x) { } static A operator +(A l, A r) => l; int this[int i] => i; ~A() { } }",
      "Class A. Two constructors. Two fields. One event. One indexer. One operator. One finalizer."
    );
  });

  it("names overloads once but counts them all", function () {
    check("interface IStore { void Save(); void Save(int id); void Load(); }", "Interface I Store. Three methods: Save, Load.");
  });

  it("reads enum values, and record parameters as properties", function () {
    check("public enum Status { Open, Closed = 5 }", "Enum Status: Open, Closed.");
    check("public record OrderDto(int Id, string Name);", "Record Order D T O. Two properties.");
  });

  it("reads several types and nested types in order", function () {
    check(
      "namespace Shop { class A { void Run() { } class Inner { int x; } } struct B { } }",
      "Class A. One method: Run. Class Inner. One field. Struct B."
    );
  });

  it("shortens long lists", function () {
    let body = "";
    for (let index = 0; index < 12; index++) {
      body += "void M" + String.fromCharCode(97 + index) + "() { } ";
    }
    check("class A { " + body + "}", "Class A. 12 methods: Ma, Mb, Mc, Md, Me, Mf, Mg, Mh, Mi, Mj, and 2 more.");
  });

  it("ignores regions, directives, attributes and comments", function () {
    check("#region Main\n[Serializable]\n// note\npublic class A { }\n#endregion", "Class A.");
  });
});

describe("C# summary: partial snippets", function () {
  it("reads the signature of a lone method", function () {
    check("public async Task<Order?> GetByIdAsync(int id)\n{\n  return null;\n}", "Async method Get By I D Async. Takes int id. Returns a nullable Order.");
    check("public void Save(Order order, bool force);", "Method Save. Takes Order order and bool force.");
    check("[Fact]\npublic static T Find<T>(int id) where T : class { }", "Static method Find, generic in T. Takes int id. Returns T.");
    check("Task Run() { }", "Method Run.");
  });

  it("reads parameter and return types in words", function () {
    check("Dictionary<int, List<Order>> M(int[,] grid, Func<int, bool> test) { }", "Method M. Takes two-dimensional int array grid and function from int to bool test. Returns a dictionary of int to list of Order.");
    check("(int Id, string Name) M(out int x, params string[] names) { }", "Method M. Takes out int x and string array names. Returns a pair of int I D and string Name.");
    check("int M(int a, int b, int c, int d) { }", "Method M. Takes 4 parameters: a, b, c, d. Returns an int.");
    check("IEnumerable<Order> M(System.IO.Stream s, Action<string> log) { }", "Method M. Takes Stream s and action taking string log. Returns an I Enumerable of Order.");
  });

  it("reads members without their class", function () {
    check("public string Name { get; set; }", "One property: Name.");
    check("private readonly IRepo _repo;", "One field: repo.");
    check("private readonly IRepo _repo;\n\npublic OrderService(IRepo repo)\n{\n  _repo = repo;\n}\n\npublic void Save() { }", "One constructor. One method: Save. One field: repo.");
  });

  it("counts loose statements and reads the first", function () {
    check("return order;", "One statement: return order.");
    check("var total = a + b;\ntotal += 5;", "Two statements, starting with: total equals a plus b.");
    check("foreach (var order in orders)\n{\n  Save(order);\n}\nDone();", "Two statements, starting with: foreach order in orders.");
    check("orders.Where(o => o.IsActive)", "One statement: orders Where o returns o Is Active.");
    check("const int Max = 3;\nif (x < Max) { Go(); }", "Two statements, starting with: const int Max equals 3.");
  });

  it("does not take a cut-off if for a constructor", function () {
    check("if (ready)\n{\n  Save();", "One statement: if ready.");
  });

  it("reads code that was cut off or has ... for left-out parts", function () {
    check("public class A\n{\n  public void Run()\n  {\n    ...\n  }\n", "Class A. One method: Run.");
    check("public class A\n{\n  ...\n  public void Run() { ... }\n}", "Class A. One method: Run.");
  });

  it("says usings are skipped when there is nothing else", function () {
    check("using System;\nusing System.Linq;", "Usings skipped.");
  });

  it("gives up on text that is not C#, and never throws", function () {
    assert.equal(summary(""), undefined);
    assert.equal(summary("// only a comment"), undefined);
    for (const text of ["}}}}", "((((", "\"open", "class", "public", "{ ... ", "<a>b</a>", "\u0000", "if if if", "@@@ ###"]) {
      summary(text);
    }
  });
});

describe("planBlock with C#", function () {
  const block = parseMarkdown("```csharp\nclass A { }\n```").blocks[0];
  const options = { pronunciation: WORDS, codeDefaultLevel: "summary", codeOtherLanguages: "announce" } as const;

  it("reads the summary", function () {
    assert.equal(planBlock(block, { ...options, csharpParser: parser })?.spokenText, "C# code block. Class A.");
  });

  it("falls back to the line count without a parser", function () {
    assert.equal(planBlock(block, options)?.spokenText, "C# code block, 1 line.");
  });
});
