import * as assert from "node:assert/strict";
import { once } from "node:events";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import * as vscode from "vscode";
import { WebSocketServer } from "ws";
import type { WebSocket } from "ws";

const EXTENSION_ID = "bencoden.text-to-speech-for-markdown";
const CACHE = join(process.env.READ_ALOUD_TEST_USER_DATA ?? "", "User", "globalStorage", EXTENSION_ID, "cache");

const SILENCE = silence(40);

/** MP3 without sound: a header for 24 kHz, 48 kbit/s and one channel, and zeros. */
function silence(frames: number): Buffer {
  const frame = Buffer.alloc(144);
  frame.set([0xff, 0xf3, 0x64, 0xc4]);
  return Buffer.concat(new Array<Buffer>(frames).fill(frame));
}

/** Answers like the Edge voice service, so these tests need no internet. */
function answerLikeEdge(texts: string[], socket: WebSocket): void {
  socket.on("message", function onMessage(data: Buffer) {
    const message = data.toString("utf8");
    if (!message.includes("<speak")) {
      return;
    }
    texts.push(message);
    const header = Buffer.from("X-RequestId:1\r\nPath:audio\r\n");
    const length = Buffer.alloc(2);
    length.writeUInt16BE(header.length);
    socket.send(Buffer.concat([length, header, SILENCE]));
    socket.send("Path:turn.end\r\n\r\n{}");
  });
}

async function waitFor<T>(what: string, find: () => T | undefined): Promise<T> {
  const end = Date.now() + 40000;
  while (Date.now() < end) {
    const found = find();
    if (found !== undefined) {
      return found;
    }
    await new Promise(function wait(resolve) {
      setTimeout(resolve, 100);
    });
  }
  assert.fail("Timed out waiting for " + what);
}

function readerTab(title: string): vscode.Tab | undefined {
  for (const group of vscode.window.tabGroups.all) {
    for (const tab of group.tabs) {
      if (tab.label === "Read Aloud: " + title) {
        return tab;
      }
    }
  }
  return undefined;
}

function savedAudio(): string | undefined {
  const folder = join(CACHE, "edge");
  if (!existsSync(folder)) {
    return undefined;
  }
  // The .json file is written last.
  const names = readdirSync(folder, { recursive: true, encoding: "utf8" });
  return names.some(isInfo) ? names.filter(isAudio).map(fullPath)[0] : undefined;

  function isInfo(name: string): boolean {
    return name.endsWith(".json");
  }
  function isAudio(name: string): boolean {
    return name.endsWith(".mp3");
  }
  function fullPath(name: string): string {
    return join(folder, name);
  }
}

describe("The extension in VS Code", function () {
  let extension: vscode.Extension<unknown>;
  let voice: WebSocketServer;
  const texts: string[] = [];

  before(async function () {
    const found = vscode.extensions.getExtension(EXTENSION_ID);
    assert.ok(found !== undefined);
    extension = found;
    voice = new WebSocketServer({ port: 0, host: "127.0.0.1" });
    voice.on("connection", answerLikeEdge.bind(undefined, texts));
    await once(voice, "listening");
    process.env.READ_ALOUD_TEST_VOICE_URL = "ws://127.0.0.1:" + (voice.address() as AddressInfo).port;
    assert.equal(extension.isActive, false, "the address is read when the extension starts");
    await extension.activate();
  });

  after(function () {
    voice.close();
  });

  async function openOrder(): Promise<vscode.TextEditor> {
    const folder = vscode.workspace.workspaceFolders?.[0];
    assert.ok(folder !== undefined);
    return vscode.window.showTextDocument(vscode.Uri.joinPath(folder.uri, "order.md"), { viewColumn: vscode.ViewColumn.One });
  }

  /**
   * Waits until the voice is asked for a text. Without a click in the Reader, VS Code refuses to play sound, and then
   * reading stops. So a test has to ask for each block with Next, and can't count on the ones read ahead.
   */
  async function waitForText(pattern: RegExp): Promise<void> {
    await waitFor(String(pattern), function find() {
      return texts.some(matches) ? true : undefined;
    });

    function matches(text: string): boolean {
      return pattern.test(text);
    }
  }

  it("registers every command in its package.json", async function () {
    const manifest = extension.packageJSON as { contributes: { commands: Array<{ command: string }> } };
    const registered = await vscode.commands.getCommands(true);
    for (const { command } of manifest.contributes.commands) {
      assert.ok(registered.includes(command), command);
    }
  });

  it("shows every sidebar section", async function () {
    const manifest = extension.packageJSON as { contributes: { views: Record<string, Array<{ id: string }>> } };
    for (const views of Object.values(manifest.contributes.views)) {
      for (const view of views) {
        await vscode.commands.executeCommand(view.id + ".focus");
      }
    }
  });

  it("opens the Reader for the Markdown file in the editor", async function () {
    await openOrder();
    await vscode.commands.executeCommand("readAloud.openReader");
    await waitFor("the Reader", function find() {
      return readerTab("order.md");
    });
  });

  it("reads a selection, from the Reader page to the saved audio", async function () {
    const editor = await openOrder();
    editor.selection = new vscode.Selection(2, 0, 2, editor.document.lineAt(2).text.length);
    await vscode.commands.executeCommand("readAloud.readSelection");
    await waitFor("the Reader", function find() {
      return readerTab("Selection");
    });
    const audio = readFileSync(await waitFor("the audio", savedAudio));
    assert.ok(audio.equals(SILENCE));
    assert.equal(texts.length, 1);
    assert.match(texts[0], /The order was saved\./);
  });

  it("reads a table row by row, or only its size", async function () {
    const table = "| Setting | Default |\n|--|--|\n| speed | 1 |\n| Password | Zq7hunterX |";
    const configuration = vscode.workspace.getConfiguration("readAloud");
    await vscode.env.clipboard.writeText(table);
    texts.length = 0;
    await vscode.commands.executeCommand("readAloud.readClipboard");
    await waitForText(/Table, 2 rows, 2 columns\. Columns: Setting, Default\./);
    await vscode.commands.executeCommand("readAloud.next");
    await waitForText(/Setting: speed\. Default: 1\./);
    await vscode.commands.executeCommand("readAloud.next");
    await waitForText(/Setting: Password\. Default: hidden\./);

    await vscode.commands.executeCommand("readAloud.stop");
    await configuration.update("tables", "announce", vscode.ConfigurationTarget.Global);
    try {
      texts.length = 0;
      await vscode.env.clipboard.writeText(table + "\n\nThe table was read.");
      await vscode.commands.executeCommand("readAloud.readClipboard");
      await waitForText(/>\s*Table, 2 rows, 2 columns\.\s*</);
      await vscode.commands.executeCommand("readAloud.next");
      await waitForText(/The table was read\./);
      assert.doesNotMatch(texts.join(), /Setting/);
    } finally {
      await configuration.update("tables", undefined, vscode.ConfigurationTarget.Global);
    }
  });

  it("closes the Reader", async function () {
    const tab = readerTab("Clipboard") ?? readerTab("Selection") ?? readerTab("order.md");
    assert.ok(tab !== undefined);
    await vscode.window.tabGroups.close(tab);
    assert.equal(readerTab("Clipboard") ?? readerTab("Selection") ?? readerTab("order.md"), undefined);
  });
});
