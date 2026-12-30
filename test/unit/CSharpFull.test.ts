import * as assert from "node:assert/strict";
import * as path from "node:path";
import { CSharpParser } from "../../src/speech/csharp/CSharpParser";
import { speakCSharpFull } from "../../src/speech/csharp/CSharpFull";
import { planBlock } from "../../src/speech/SpeechPlanner";
import { parseMarkdown } from "../../src/markdown/MarkdownPipeline";
import { DEFAULT_CSHARP_SETTINGS } from "../../src/speech/csharp/CSharpOptions";

const WORDS = { Id: "I D" };
const OPTIONS = { ...DEFAULT_CSHARP_SETTINGS, words: WORDS };

let parser: CSharpParser;

/** Each row is code and how it is read, after "C# code block. " */
function check(rows: Array<[string, string]>): void {
  for (const [code, expected] of rows) {
    assert.equal(speakCSharpFull(code, parser, OPTIONS), "C# code block. " + expected, code);
  }
}

before(async function loadParser() {
  parser = await CSharpParser.load(path.resolve("dist"));
});

describe("C# full: statements", function () {
  it("reads variables and assignments", function () {
    check([
      ["var total = a + b;", "Total equals a plus b."],
      ["int total = a + b;", "Total equals a plus b."],
      ["int x = 1, y;", "X equals 1. Declare y, an int."],
      ["const int A = 1;", "Constant A equals 1."],
      ["total = 0;", "Set total to zero."],
      ["total += 5;\ntotal -= 5;", "Add 5 to total. Subtract 5 from total."],
      ["count++;\n--count;", "Increment count. Decrement count."],
      ["a = b = c;", "Set a and b to c."],
      ["a ??= b;", "If a is null, set it to b."],
      ["var (a, b) = Foo();", "Set a and b to Foo."],
      ["this.total = 1;", "Set total to 1."]
    ]);
  });

  it("reads if and else", function () {
    check([
      ["if (cond) { Go(); }", "If cond: Go."],
      ["if (a) { Go(); } else if (b) { Stop(); } else { }", "If a: Go. Otherwise, if b: Stop. Otherwise: Do nothing."]
    ]);
  });

  it("says where a block ends when the code goes on, unless the block only leaves", function () {
    check([
      ["if (a) { Go(); }\nStop();", "If a: Go. After the if. Stop."],
      ["if (a) return;\nStop();", "If a: Return. Stop."],
      ["if (a) { return null; }\nreturn b;", "If a: Return null. Return b."],
      ["foreach (var x in y) { if (x) { Go(); } }\nStop();", "For each x in y: If x: Go. After the loop. Stop."],
      ["Task.Run(() => { Go(); });\nStop();", "Task Run, with a function: Go. After the function. Stop."]
    ]);
  });

  it("reads loops", function () {
    check([
      ["foreach (var order in orders) { Save(order); }", "For each order in orders: Save, with order."],
      ["foreach (var (k, v) in map) { Go(); }", "For each k and v in map: Go."],
      ["for (int i = 0; i < n; i++) { Go(); }", "Loop i from zero to n: Go."],
      ["for (int i = 1; i <= n; i++) { Go(); }", "Loop i from 1 through n: Go."],
      ["for (i = n; i >= 0; i--) { Go(); }", "Loop: set i to n, while i is at least zero, each time decrement i: Go."],
      ["for (;;) { break; }", "Loop forever: Stop the loop."],
      ["while (running) { continue; }", "While running: Skip to the next item."],
      ["do { Go(); } while (x);", "Repeat, while x: Go."]
    ]);
  });

  it("reads switch", function () {
    check([
      ["switch (status) { case Status.Open: case Status.New: Go(); break; default: Stop(); break; }", "Depending on status. When Open or New: Go. Otherwise: Stop."],
      ["switch (a) { case 1: if (b) break; Go(); break; case 2: break; }", "Depending on a. When 1: If b: Leave the switch. Go. When 2: Do nothing."],
      ["var z = x switch { A => 1, > 5 and < 10 => 2, _ => 0 };", "Z equals depending on x: A gives 1, greater than 5 and less than 10 gives 2, otherwise zero."]
    ]);
  });

  it("reads try, using, lock, return, yield and throw", function () {
    check([
      ["try { Go(); } catch (IOException ex) { } catch { Stop(); } finally { End(); }", "Try: Go. If an I O Exception happens: Do nothing. If anything fails: Stop. Finally: End."],
      ["using var conn = Open();", "Using conn, equals Open."],
      ["using (var conn = Open()) { Go(); }", "Using conn, equals Open: Go."],
      ["lock (_sync) { Go(); }", "Locked on sync: Go."],
      ["return order;", "Return order."],
      ["return this;", "Return this."],
      ["yield return item;\nyield break;", "Yield item. Stop yielding."],
      ["throw new ArgumentException(\"Invalid id\", nameof(id));", "Throw Argument Exception, 'Invalid id'."],
      ["throw;", "Rethrow."]
    ]);
  });
});

describe("C# full: expressions", function () {
  it("reads calls and new objects", function () {
    check([
      ["await _repository.FindAsync(id);", "Await repository Find Async, with id."],
      ["Save(order, name: \"x\", out var b);", "Save, with order, name 'x' and out b."],
      ["var o = new Order();", "O equals new Order."],
      ["Order o = new(1);", "O equals new Order, with 1."],
      ["var o = new Order { Id = 5, Name = \"A\" };", "O equals new Order, with I D 5 and Name 'A'."],
      ["var o = new List<int> { 1, 2, 3 };", "O equals a new list of int: 1, 2, 3."],
      ["int[] o = [1, 2, 3];", "O equals a list: 1, 2, 3."],
      ["var d = new Dictionary<string, int> { [\"a\"] = 1, };", "D equals new dictionary of string to int, with 'a' to 1."],
      ["var s = Find(id).Name;", "S equals Find, with id, then Name."]
    ]);
  });

  it("reads text and numbers", function () {
    check([
      ["var s = $\"Total: {total:N2}\";", "S equals 'Total: total'."],
      ["var s = \"\";", "S equals empty text."],
      ["var n = 1_000 + 0.5m;", "N equals 1000 plus 0.5."],
      ["var n = 0xFF;", "N equals hex F F."]
    ]);
  });

  it("reads types used as values", function () {
    check([
      ["var s = nameof(id);\nvar t = typeof(Order);", "S equals name of id. T equals type of Order."],
      ["var s = (int)value;\nvar t = value as Order;", "S equals value as int. T equals value as Order."],
      ["var d = default;\nvar e = default(T);", "D equals default. E equals default T."]
    ]);
  });

  it("reads operators", function () {
    check([
      ["var x = a > 1 && !b || c >= 2;", "X equals a is greater than 1 and not b or c is at least 2."],
      ["var x = (a + b) * c;", "X equals a plus b, times c."],
      ["var x = !(a || b);", "X equals not, a or b."],
      ["if (x == null) return;", "If x is null: Return."],
      ["if (x is not null) return;", "If x is not null: Return."],
      ["if (x is Order o) return;", "If x is an Order, called o: Return."],
      ["var s = x?.Name;", "S equals x's Name, if x exists."],
      ["var s = a ?? b;", "S equals a, or b if null."],
      ["var s = a ? b : c;", "S equals if a then b, otherwise c."],
      ["var s = x!;", "S equals x."]
    ]);
  });

  it("reads LINQ and lambdas", function () {
    check([
      ["var q = orders.Where(o => o.IsActive).Select(o => o.Id).ToList();", "Q equals orders, where o Is Active, then select o I D, then to list."],
      ["var q = orders.Where(o => o.A).OrderByDescending(o => o.Date).FirstOrDefault();", "Q equals orders, where o A, then sort by o Date, descending, then the first, or default."],
      ["if (orders.Any(o => o.IsLate)) return;", "If any orders where o Is Late: Return."],
      ["var m = Math.Max(a, b);", "M equals Math Max, with a and b."],
      ["builder.Foo().Bar(1);", "Builder Foo, then Bar, with 1."],
      ["var f = (x) => { return x; };", "F equals a function of x: Return x."],
      ["var q = from o in orders where o.A select o.B;", "Q equals for each o in orders, where o A, select o B."]
    ]);
  });
});

describe("C# full: declarations", function () {
  it("reads usings, the namespace, members and their bodies in source order", function () {
    check([[
      "using System;\nusing System.Linq;\nnamespace Contoso.Orders;\n/// <summary>Keeps orders.</summary>\npublic class Store : IStore\n{\n  private readonly List<Order> _orders = new();\n  public Store(int size) : base(size) { Size = size; }\n  public bool IsEmpty => _orders.Count == 0;\n  public int Size { get; set; } = 5;\n  public int Total { get { return 1; } }\n  public void Go() { Stop(); }\n  public int Count() => 3;\n  enum Kind { A = 1, B }\n  int x;\n}",
      "Usings skipped. Namespace Contoso Orders. Keeps orders. Class Store, implements I Store. Field orders, a list of Order, read-only, equals new list of Order. Constructor, takes size. Call the base constructor, with size. Set Size to size. Property Is Empty, a bool, returns orders Count equals zero. Property Size, an int, equals 5. Property Total, an int, read-only. Get: Return 1. Method Go. Stop. Method Count. Returns an int. Return 3. Enum Kind: A equals 1, B. Back in class Store. Field x, an int."
    ]]);
  });

  it("reads comments and regions, but not commented-out code", function () {
    check([
      ["// first\n// second\nGo(); // done", "Note: first second. Go. Note: done."],
      ["/* one\n * two */\nGo();\n// ------\n// Stop();", "Note: one two. Go. Commented-out code."],
      ["// var x = 5;\n// real note\nGo();", "Commented-out code. Note: real note. Go."],
      ["// first;\n// second\n// x = 1;\n// y = 2;", "Note: first; second. Commented-out code."],
      ["#region Setup\nGo();\n#endregion", "Region: Setup. Go."],
      ["Go(a /* first */, b);", "Go, with a and b."]
    ]);
  });

  it("never throws", function () {
    for (const text of ["", "}}}}", "((((", "\"open", "class", "if", "if (", "for (;;", "switch (a) {", "x => ", "new", "a?.", "a ? b", "$\"{", "try {", "catch", "\u0000", "x = " + "(".repeat(5000) + ")".repeat(5000)]) {
      speakCSharpFull(text, parser, OPTIONS);
    }
  });
});

describe("planBlock with the Full level", function () {
  it("splits a long block into parts", function () {
    const block = parseMarkdown("```csharp\n" + "Save(order, true);\n".repeat(60) + "```").blocks[0];
    const unit = planBlock(block, { pronunciation: WORDS, codeDefaultLevel: "summary", codeOtherLanguages: "announce", csharpParser: parser }, "full");
    assert.equal(unit?.level, "full");
    assert.ok((unit?.parts.length ?? 0) > 1);
    assert.equal(unit?.parts.join(" "), unit?.spokenText);
  });
});
