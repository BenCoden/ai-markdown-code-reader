import * as assert from "node:assert/strict";
import * as path from "node:path";
import { CSharpParser } from "../../src/speech/csharp/CSharpParser";
import { speakCSharpSignatures } from "../../src/speech/csharp/CSharpSignatures";
import { speakCSharpSummary } from "../../src/speech/csharp/CSharpSummary";
import { planBlock, resolveCodeLevel } from "../../src/speech/SpeechPlanner";
import { parseMarkdown } from "../../src/markdown/MarkdownPipeline";
import { DEFAULT_CSHARP_SETTINGS } from "../../src/speech/csharp/CSharpOptions";

const WORDS = { Id: "I D", Dto: "D T O" };
const OPTIONS = { ...DEFAULT_CSHARP_SETTINGS, words: WORDS };

let parser: CSharpParser;

function signatures(code: string): string | undefined {
  return speakCSharpSignatures(code, parser, OPTIONS);
}

function check(code: string, expected: string): void {
  assert.equal(signatures(code), "C# code block. " + expected);
}

before(async function loadParser() {
  parser = await CSharpParser.load(path.resolve("dist"));
});

describe("C# signatures: types", function () {
  it("reads the base class and interfaces", function () {
    check("using System;\nnamespace Shop;\npublic class OrderService : IOrderService { }", "Class Order Service, implements I Order Service.");
    check("public class Admin : User, IAuditable, Shop.IStore<Order> { }", "Class Admin, inherits from User, implements I Auditable and I Store of Order.");
    check("public class Entry : Item<int> { }", "Class Entry, inherits from Item of int.");
    check("interface IStore : IReader, IWriter { }", "Interface I Store, inherits from I Reader and I Writer.");
  });

  it("reads modifiers, type parameters and primary constructors", function () {
    check("public abstract class Store<T>(IRepo repo, int size) : Base(repo) where T : class { }", "Abstract class Store, generic in T, takes repo and size, inherits from Base.");
    check("public static class Helpers { }", "Static class Helpers.");
    check("public readonly struct Point { }", "Struct Point, read-only.");
  });

  it("reads records with their properties", function () {
    check("public record OrderDto(int Id, string Name);", "Record Order D T O, with int I D and string Name.");
    check("record A(int B, int C, int D, int E);", "Record A, with 4 parameters: B, C, D, E.");
  });

  it("reads enum values, with their documentation when there is any", function () {
    check("public enum Status : byte { Open, Closed = 5 }", "Enum Status: Open, Closed.");
    check("enum Status { /// <summary>Can still change</summary>\n Open, Closed }", "Enum Status. Open: Can still change. Closed.");
    check("enum Status { }", "Enum Status.");
  });

  it("reads nested types after the members of their parent", function () {
    check("class A { int x; class B { int y; } int z; } struct C { }", "Class A. Field x, an int. Field z, an int. Class B. Field y, an int. Struct C.");
  });
});

describe("C# signatures: members", function () {
  it("reads fields and constants", function () {
    check("private readonly IOrderRepository _repository;", "Field repository, an I Order Repository, read-only.");
    check("private const int MaxRetries = 3;", "Field Max Retries, an int, constant, equals 3.");
    check("class A { const int B = 0, C = -1_000; const string D = \"a b\"; const string E = \"\"; const decimal F = 0.5m; const int G = B + 1; }",
      "Class A. Field B, an int, constant, equals zero. Field C, an int, constant, equals minus 1000. Field D, a string, constant, equals 'a b'. Field E, a string, constant, equals empty text. Field F, a decimal, constant, equals 0.5. Field G, an int, constant.");
    check("static int count = 5;", "Static field count, an int.");
  });

  it("reads properties and how they can be used", function () {
    check("public string Name { get; set; }", "Property Name, a string.");
    check("public int Count { get; }", "Property Count, an int, read-only.");
    check("public int Count { get; private set; }", "Property Count, an int.");
    check("public User Owner { get; init; }", "Property Owner, a User.");
    check("public bool IsEmpty => _items.Count == 0;", "Property Is Empty, a bool, read-only.");
    check("public int Size { set { _size = value; } }", "Property Size, an int, write-only.");
    check("public (int Id, string Name) Key { get; set; }", "Property Key, a pair of int I D and string Name.");
  });

  it("reads constructors and methods without their bodies", function () {
    check("class A { public A(IOrderRepository repository) { var x = 1; } A() { } static A() { } ~A() { } public override void Go() { Stop(); } }",
      "Class A. Constructor, takes repository. Constructor. Static constructor. Finalizer. Override method Go.");
  });

  it("reads events, indexers, delegates and operators", function () {
    check("class A { event EventHandler<int> Changed; event Action Done { add { } remove { } } int this[int i] => i; delegate void Handler(int id); }",
      "Class A. Event Changed, an Event Handler of int. Event Done, an Action. Indexer. Takes int i. Returns an int. Delegate Handler. Takes int id.");
    check("class A { public static A operator +(A l, A r) => l; public static implicit operator int(A a) => 1; public static explicit operator A(int i) => null; }",
      "Class A. Operator plus. Takes A l and A r. Returns A. Implicit conversion to int. Takes A a. Explicit conversion to A. Takes int i.");
  });

  it("reads attributes before their member", function () {
    check("[TestClass, Priority(1)]\nclass A { [HttpGet(\"{id}\")] [return: NotNull] void Go() { } }", "Test Class attribute. Priority attribute. Class A. Http Get attribute. Not Null attribute. Method Go.");
  });

  it("ignores comments, regions and directives", function () {
    check("class A {\n#region Main\n// note\n#if DEBUG\nint x;\n#endif\n#endregion\n}", "Class A. Field x, an int.");
  });
});

describe("C# signatures: documentation comments", function () {
  it("reads the summary before the member, and parameters and the result after it", function () {
    check(
      "class A {\n  /// <summary>\n  /// Loads an order\n  /// from the store.\n  /// </summary>\n  /// <param name=\"orderId\">The number</param>\n  /// <returns>The order, or <see langword=\"null\"/>.</returns>\n  /// <remarks>Not read.</remarks>\n  [Obsolete]\n  public Order Load(int orderId) { }\n}",
      "Class A. Loads an order from the store. Obsolete attribute. Method Load. Takes int order I D. Returns Order. Parameter order I D: The number. Returns: The order, or null."
    );
  });

  it("works on a member without its class", function () {
    check("/// <summary>Saves it.</summary>\npublic void Save() { }", "Saves it. Method Save.");
    check("/// <summary>The name.</summary>\npublic string Name { get; set; }", "The name. Property Name, a string.");
  });

  it("speaks references and code as names", function () {
    check(
      "/// <summary>Uses <see cref=\"T:Shop.OrderService\"/>, <see cref=\"Load(int)\"/>, <see cref=\"List{T}\"/>, <c>_store</c> &amp; <paramref name=\"id\"/>. See <see href=\"https://a.b\">the docs</see>.<para>For .NET.</para></summary>\nclass A { }",
      "Uses Order Service, Load, List, store and id. See the docs. For .NET. Class A."
    );
  });

  it("reads other ways to write them", function () {
    check("/** <summary>\n * Two\n * lines\n */\nclass A { }", "Two lines. Class A.");
    check("/// <summary>Finds <c>id</c> & more, if a < b.</summary>\n/// <param name=\"id\">A & B</param>\n/// <returns>All &unknown</returns>\nvoid Go(int id) { }",
      "Finds id and more, if a < b. Method Go. Takes int id. Parameter id: A and B. Returns: All &unknown.");
    check("/// No tags here\nclass A { }", "No tags here. Class A.");
    check("/// <summary>Cut off\nclass A { }", "Cut off. Class A.");
  });

  it("does not give the documentation of one member to the next", function () {
    check("class A {\n/// <summary>One.</summary>\nint x;\nint y;\n/// <inheritdoc/>\nint z; }", "Class A. One. Field x, an int. Field y, an int. Field z, an int.");
  });
});

describe("C# signatures: statements and broken code", function () {
  it("counts loose statements, as the summary does", function () {
    check("var a = 1;\nGo();\nvoid Go() { }", "Method Go. Two statements, starting with: a equals 1.");
  });

  it("reads code that was cut off", function () {
    check("public class A\n{\n  public void Run()\n  {\n    ...\n", "Class A. Method Run.");
  });

  it("leaves out a missing name", function () {
    check("public class { int x; }", "Class. Field x, an int.");
    assert.equal(speakCSharpSummary("public class { int x; }", parser, OPTIONS), "C# code block. Class. One field.");
  });

  it("never throws", function () {
    assert.equal(signatures("using System;"), undefined);
    for (const text of ["", "}}}}", "((((", "\"open", "class", "public", "/// <", "///", "/**/", "/// <a", "[", "[A", "const int", "event", "enum {", "\u0000"]) {
      signatures(text);
    }
  });
});

describe("planBlock with the Signatures level", function () {
  const options = { pronunciation: WORDS, codeDefaultLevel: "signatures", codeOtherLanguages: "announce" } as const;

  it("is ready for C# only", function () {
    assert.equal(resolveCodeLevel("csharp", undefined, "signatures"), "signatures");
    assert.equal(resolveCodeLevel("xml", undefined, "signatures"), "summary");
  });

  it("reads signatures, or the summary when nothing is declared", function () {
    const blocks = parseMarkdown("```csharp\nclass A { int x; }\n```\n\n```csharp\nusing System;\n```").blocks;
    const units = blocks.map(function plan(block) { return planBlock(block, { ...options, csharpParser: parser }); });
    assert.equal(units[0]?.spokenText, "C# code block. Class A. Field x, an int.");
    assert.equal(units[0]?.level, "signatures");
    assert.equal(units[1]?.spokenText, "C# code block. Usings skipped.");
  });
});
