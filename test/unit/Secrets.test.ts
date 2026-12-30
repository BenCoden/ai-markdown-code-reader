import { strict as assert } from "node:assert";
import { join } from "node:path";
import { planBlock } from "../../src/speech/SpeechPlanner";
import type { ReadLevel } from "../../src/speech/types";
import { hideSecrets, isSecretName } from "../../src/speech/Secrets";
import { CSharpParser } from "../../src/speech/csharp/CSharpParser";
import { hideInBrokenCode } from "../../src/speech/csharp/CSharpSecrets";
import { hideInMarkup } from "../../src/speech/xml/XmlSecrets";
import type { BlockModel } from "../../src/markdown/types";

/** Stands for every password and key below. It must never be read, also not in parts. */
const SECRET = "Zq7hunterX";

let parser: CSharpParser;

before(async function () {
  parser = await CSharpParser.load(join(process.cwd(), "dist"));
});

function speak(language: "csharp" | "xml", code: string, level: ReadLevel): string {
  const block: BlockModel = { id: "b", kind: "code", language, code, lineCount: 1, sourceText: code } as BlockModel;
  const options = { pronunciation: {}, codeDefaultLevel: "summary", codeOtherLanguages: "announce", csharpParser: parser, csharp: { readAccessModifiers: true, attributes: "full", blockEndMarkers: "always", readAsyncSuffix: true } } as const;
  return planBlock(block, options, level)?.spokenText ?? "";
}

function assertHidden(spoken: string, code: string): void {
  assert.ok(!/hunter|Zq/i.test(spoken), "read out loud: " + spoken + "\nfrom: " + code);
}

/** Each is read at every level. The second value is what Full must still say. */
const CSHARP: Array<[string, string]> = [
  [`var password = "${SECRET}";`, "Password equals hidden."],
  [`string dbPwd = "${SECRET}";`, "db Pwd equals hidden"],
  [`const string ApiKey = "${SECRET}";`, "equals hidden"],
  [`public class A { private const string ClientSecret = "${SECRET}"; }`, "Client Secret, a string, constant, equals hidden."],
  [`public class A { public string Token { get; set; } = "${SECRET}"; }`, "equals hidden"],
  [`public class A { public string Password => "${SECRET}"; }`, "returns hidden"],
  [`public class A { public string Password { get { return "${SECRET}"; } } }`, "Return hidden."],
  [`string GetPassword() { if (a) { return "${SECRET}"; } return "${SECRET}"; }`, "Return hidden."],
  [`options.Password = "${SECRET}";`, "Set options Password to hidden."],
  [`options.ApiKey ??= "${SECRET}";`, "hidden"],
  [`config["Smtp:Password"] = "${SECRET}";`, "to hidden"],
  [`var password = config["Smtp:Password"] ?? "${SECRET}";`, "or hidden if null"],
  [`var token = isTest ? "${SECRET}" : "${SECRET}b";`, "then hidden, otherwise hidden"],
  [`var o = new SmtpOptions { User = "OwnerA", Password = "${SECRET}" };`, "User 'OwnerA' and Password hidden"],
  [`var o = new { User = "OwnerA", Password = "${SECRET}" };`, "Password hidden"],
  [`var d = new Dictionary<string, string> { ["ApiKey"] = "${SECRET}", ["Region"] = "us" };`, "'us'"],
  [`var d = new Dictionary<string, string> { { "ApiKey", "${SECRET}" }, { "Region", "us" } };`, "'us'"],
  [`var secrets = new Dictionary<string, string> { ["Db"] = "${SECRET}" };`, "hidden"],
  [`headers.Add("X-Api-Key", "${SECRET}");`, "hidden"],
  [`headers.Add("Authorization", "Bearer ${SECRET}");`, "hidden"],
  [`client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", "${SECRET}");`, "hidden"],
  [`Login(user: "OwnerA", password: "${SECRET}");`, "user 'OwnerA' and password hidden"],
  [`builder.WithPassword("${SECRET}");`, "hidden"],
  [`var c = new ApiKeyCredential("${SECRET}");`, "hidden"],
  [`var k = new SymmetricSecurityKey(Encoding.UTF8.GetBytes("${SECRET}"));`, "hidden"],
  [`var token = "${SECRET}".ToCharArray();`, "hidden"],
  [`if (password == "${SECRET}") { return; }`, "If password equals hidden:"],
  [`if ("${SECRET}" == user.Password) { return; }`, "hidden equals"],
  [`if (password.Equals("${SECRET}")) { return; }`, "hidden"],
  [`if (password is "${SECRET}" or "${SECRET}2") { return; }`, "hidden or hidden"],
  [`if (user is { Password: "${SECRET}" }) { return; }`, "hidden"],
  [`switch (password) { case "${SECRET}": Open(); break; }`, "When hidden:"],
  [`var ok = password switch { "${SECRET}" => 1, _ => 0 };`, "hidden gives 1"],
  [`Assert.AreEqual("${SECRET}", user.Password);`, "hidden"],
  [`void Login(string user, string password = "${SECRET}") { }`, "password"],
  [`[ApiKey("${SECRET}")] public void Get() { }`, "with hidden"],
  [`[InlineData("OwnerA", Password = "${SECRET}")] public void Get() { }`, "Password hidden"],
  [`public class A { [DefaultValue("${SECRET}")] public string Password { get; set; } }`, "with hidden"],
  [`var password = @"${SECRET}""x";`, "hidden"],
  [`var password = $"{prefix}${SECRET}";`, "hidden"],
  [`var password = """${SECRET}""";`, "hidden"],
  [`var s = "Server=db1;User Id=sa;Password=${SECRET} b&c;Timeout=5";`, "Timeout"],
  [`var s = "Server=db1;Pwd='${SECRET};x';Timeout=5";`, "Timeout"],
  [`var s = "Endpoint=sb://x/;SharedAccessKeyName=Root;SharedAccessKey=${SECRET}=";`, "Root"],
  [`var s = "AccountName=x;AccountKey=/${SECRET}/a+b==;EndpointSuffix=core";`, "Suffix"],
  [`var s = $"Server={server};Password=a{b}${SECRET};Timeout=5";`, "Timeout"],
  [`var s = "Password=a\\"${SECRET};Timeout=5";`, "Timeout"],
  [`var s = "Server=x;Password=" + "${SECRET};Timeout=5";`, "Timeout"],
  [`var s = "mongodb://OwnerA:${SECRET}@db1/shop";`, "hidden"],
  [`var s = "https://x.com/?api_key=${SECRET}&page=2";`, "page"],
  [`var s = "{ \\"user\\": \\"OwnerA\\", \\"password\\": \\"${SECRET}\\" }";`, "OwnerA"],
  [`var s = """{ "user": "OwnerA", "password": "${SECRET}" }""";`, "OwnerA"],
  [`Run("Bearer ${SECRET}");`, "Bearer hidden"],
  [`// password=${SECRET}\nRun();`, "Note: password=hidden"],
  [`// The password: ${SECRET}\nRun();`, "hidden"],
  [`// The password is ${SECRET}\nRun();`, "is hidden"],
  [`/// <summary>The password is <c>${SECRET}</c> here.</summary>\nvoid Run() { }`, "is hidden here"],
  [`/// <summary>Use <c>Password=${SECRET}</c> or token=${SECRET} here.</summary>\nvoid Run() { }`, "here"],
  [`#region password=${SECRET}\nRun();\n#endregion`, "hidden"],
  [`var password = "${SECRET}`, "hidden"],
  [`var s = "Server=x;Password=${SECRET}`, ""],
  [`public class A { void B() { Login("OwnerA"); SetPassword("${SECRET}`, "hidden"]
];

const XML: Array<[string, string]> = [
  [`<add key="ApiKey" value="${SECRET}"/>`, "Add, with key Api Key and value hidden."],
  [`<add value="${SECRET}" key="ApiKey"/>`, "value hidden"],
  [`<a><add key="Region" value="us"/><add key="Smtp:Password" value="${SECRET}"/></a>`, "value us"],
  [`<add name="Db" connectionString="Server=db1;User Id=sa;Password=${SECRET} b;Timeout=5" />`, "Timeout"],
  [`<add name="Db" connectionString="Server=db1;User Id=sa;Password=&quot;${SECRET};b&quot;;Timeout=5" />`, "Timeout"],
  [`<user name="OwnerA" password="${SECRET}"/>`, "User, with name Owner A and password hidden."],
  [`<Settings><User>OwnerA</User><Password>${SECRET}</Password></Settings>`, "Password: hidden."],
  [`<c:clientSecret xmlns:c="x">${SECRET}</c:clientSecret>`, "client Secret: hidden"],
  [`<Password><![CDATA[${SECRET}]]></Password>`, "Raw text: hidden."],
  [`<Password>\n<!-- old -->\n${SECRET}</Password>`, "hidden"],
  [`<setting name="Password" serializeAs="String"><value>${SECRET}</value></setting>`, "value: hidden"],
  [`<item><key>ApiKey</key><value>${SECRET}</value></item>`, "key: Api Key. value: hidden."],
  [`<ApiKey><value>${SECRET}</value></ApiKey>`, "value: hidden"],
  [`<Password>${SECRET}<br/>${SECRET}</Password>`, "hidden"],
  [`<Secrets><Db>${SECRET}</Db></Secrets>`, "Db: hidden"],
  [`<Setter Property="Password" Value="${SECRET}"/>`, "Value hidden"],
  [`<string name="api_key">${SECRET}</string>`, "hidden"],
  [`<xs:element name="Password" default="${SECRET}"/>`, "default hidden"],
  [`<a><!-- password=${SECRET} for tests --></a>`, "for tests"],
  [`<a><!-- The password is ${SECRET}. --></a>`, "is hidden."],
  [`<a><!-- <add key="ApiKey" value="${SECRET}"/> --></a>`, "Commented-out code."],
  [`<a><![CDATA[Server=x;Password=${SECRET};Timeout=5]]></a>`, "Timeout"],
  [`<a>key="ApiKey" value="${SECRET}"</a>`, "hidden"],
  [`<a url="mongodb://OwnerA:${SECRET}@db1/shop"/>`, "url"],
  [`<a b="c>\n<u token="${SECRET}"/>`, "hidden"],
  [`<add key="ApiKey" value="${SECRET}`, ""],
  [`<Password>${SECRET}`, "hidden"],
  [`<a><Password>${SECRET}</a>`, "hidden"]
];

describe("Secrets", function () {
  it("are never read in C#, at any level", function () {
    for (const [code, kept] of CSHARP) {
      for (const level of ["summary", "signatures", "full"] as const) {
        assertHidden(speak("csharp", code, level), code);
      }
      const spoken = speak("csharp", code, "full");
      assert.ok(spoken.toLowerCase().includes(kept.toLowerCase()), JSON.stringify(kept) + " is missing in: " + spoken + "\nfrom: " + code);
    }
  });

  it("are never read in XML", function () {
    for (const [code, kept] of XML) {
      assertHidden(speak("xml", code, "summary"), code);
      const spoken = speak("xml", code, "full");
      assertHidden(spoken, code);
      assert.ok(spoken.toLowerCase().includes(kept.toLowerCase()), JSON.stringify(kept) + " is missing in: " + spoken + "\nfrom: " + code);
    }
  });

  it("are not read when the code is cut off anywhere", function () {
    this.timeout(30000);
    for (const [language, samples] of [["csharp", CSHARP], ["xml", XML]] as const) {
      for (const [code] of samples) {
        if (/password is/.test(code)) {
          // "The password is Z" can be the start of any sentence.
          continue;
        }
        // Before the name of the secret, or the "@" after it, is there, nobody can tell.
        const name = /password|pwd|secret|token|key|authorization|bearer|@/i.exec(code);
        const known = name === null ? 0 : Math.max(name.index + name[0].length, code.startsWith("public class A { [DefaultValue") ? code.length : 0);
        for (let length = known + 1; length < code.length; length++) {
          const cut = code.slice(0, length);
          for (const level of ["summary", "full"] as const) {
            assertHidden(speak(language, cut, level), cut);
          }
        }
      }
    }
  });

  it("are not read in inline code and prose", function () {
    for (const text of ["Set `Password=" + SECRET + "` first.", "Use `<add key=\"ApiKey\" value=\"" + SECRET + "\"/>` first.", "It has token=" + SECRET + " first.", "Call `Login(password: \"" + SECRET + "\")` first.",
      "The password is `" + SECRET + "`, first.", "**Password:** `" + SECRET + "`, first.", "**Password:** " + SECRET + " first.", "The *token* is **" + SECRET + "** first.", "Set the `ApiKey` to `" + SECRET + "` first.", "The default password was \"" + SECRET + "\" first.", "The API key is " + SECRET + ". Do this first."]) {
      const block = { id: "b", kind: "paragraph", sourceText: text } as BlockModel;
      const spoken = planBlock(block, { pronunciation: {}, codeDefaultLevel: "summary", codeOtherLanguages: "announce" })?.spokenText ?? "";
      assertHidden(spoken, text);
      assert.match(spoken, /hidden.*first\.$/);
    }
  });

  it("don't hide what isn't one", function () {
    const samples: Array<["csharp" | "xml", string, string]> = [
      ["csharp", `var password = config["Smtp:Password"];`, "Smtp:Password"],
      ["csharp", `var password = Environment.GetEnvironmentVariable("DB_PASSWORD");`, "DB_PASSWORD"],
      ["csharp", `const string PasswordHint = "your pet";`, "your pet"],
      ["csharp", `throw new ArgumentException("Password is too short", nameof(password));`, "Password is too short"],
      ["csharp", `RuleFor(x => x.Password).NotEmpty().WithMessage("Enter a password");`, "Enter a password"],
      ["csharp", `log.LogInformation("Token refreshed");`, "Token refreshed"],
      ["csharp", `string ValidatePassword(string p) { return "Too short"; }`, "Too short"],
      ["csharp", `var password = "";`, "empty text"],
      ["csharp", `[JsonPropertyName("password")] public string Password { get; set; }`, "'password'"],
      ["xml", `<assemblyIdentity name="A" publicKeyToken="b77a5c561934e089"/>`, "b77a5c561934e089"],
      ["xml", `<RequirePassword>true</RequirePassword>`, "true"],
      ["xml", `<xs:element name="Password"><xs:annotation><xs:documentation>Eight letters.</xs:documentation></xs:annotation></xs:element>`, "Eight letters."],
      ["csharp", `throw new SecurityTokenException("It is too old");`, "It is too old"],
      ["xml", `<DerivedKeyToken><Offset>16</Offset></DerivedKeyToken>`, "Offset: 16"],
      ["xml", `<s:Policy IncludeToken="Always"/>`, "Always"],
      ["xml", `<PackageReference Include="Token.Tools" Version="1.2.3"/>`, "1.2.3"],
      ["xml", `<add name="Db" connectionString="Server=db1;Integrated Security=true"/>`, "Security true"]
    ];
    for (const [language, code, kept] of samples) {
      const spoken = speak(language, code, "full");
      assert.ok(spoken.includes(kept), kept + " is missing in: " + spoken);
    }
  });

  it("don't hide sentences about them", function () {
    for (const [text, expected] of [
      ["The password is required.", "The password is required."],
      ["The token is stored in `localStorage`.", "The token is stored in local Storage."],
      ["The password is `null`.", "The password is null."],
      ["Send the token to the server.", "Send the token to the server."],
      ["The value you pass to `Order1`.", "The value you pass to Order 1."],
      ["It has a key token. The default is `Order1`.", "It has a key token. The default is Order 1."],
      ["The name is `Order1`.", "The name is Order 1."],
      ["Password: enter it twice.", "Password: enter it twice."]
    ]) {
      const block = { id: "b", kind: "paragraph", sourceText: text } as BlockModel;
      assert.equal(planBlock(block, { pronunciation: {}, codeDefaultLevel: "summary", codeOtherLanguages: "announce" })?.spokenText, expected);
    }
  });

  it("knows names of secrets", function () {
    for (const name of ["password", "Password", "DB_PASSWORD", "dbpassword", "pwd", "SmtpPass", "secret", "client_secret", "ClientSecret", "token", "AccessToken", "apikey", "api-key", "APIKey", "X-Api-Key", "Smtp:Password", "AccountKey", "SharedAccessKey", "PasswordHash", "Authorization"]) {
      assert.ok(isSecretName(name), name);
    }
    for (const name of ["id", "key", "Name", "compass", "secretary", "tokenizer", "PasswordLength", "TokenEndpoint", "publicKeyToken", "cancellationToken", "MaxTokens", "keyboard", "SharedAccessKeyName", "author", "bypass"]) {
      assert.ok(!isSecretName(name), name);
    }
  });

  it("are hidden in long text without slowing down", function () {
    const started = Date.now();
    for (const piece of ["password=", "password=a ", "token: ", "a=b;", "://a:", "key=\"token\" ", "Bearer ", "password=\"", "password={"]) {
      hideSecrets(piece.repeat(20000));
      hideSecrets(piece.repeat(20000), true);
    }
    for (const piece of ["a", "a ", "a=", "a=\"b\" ", "password=\"b\" ", "\"a\", ", "\\\""]) {
      hideInMarkup("<a>" + piece.repeat(50000));
      hideInBrokenCode(piece.repeat(50000));
    }
    assert.ok(Date.now() - started < 3000, String(Date.now() - started) + " ms");
  });
});
