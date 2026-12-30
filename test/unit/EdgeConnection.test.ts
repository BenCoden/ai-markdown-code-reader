import * as assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { WebSocketServer } from "ws";
import type { WebSocket } from "ws";
import { accessToken, EdgeConnection } from "../../src/tts/EdgeConnection";

const REQUEST = { text: "Tea & cake\u0001", voiceId: "en-US-AndrewNeural", outputFormat: "mp3", timeoutMs: 2000 };

function audioMessage(audio: string): Buffer {
  const header = Buffer.from("X-RequestId:1\r\nPath:audio\r\n");
  const length = Buffer.alloc(2);
  length.writeUInt16BE(header.length);
  return Buffer.concat([length, header, Buffer.from(audio)]);
}

describe("EdgeConnection", function () {
  let server: WebSocketServer;
  let received: string[];
  let answer: (socket: WebSocket) => void;

  beforeEach(function startServer(done) {
    received = [];
    server = new WebSocketServer({ port: 0, host: "127.0.0.1" }, done);
    server.on("connection", function onConnection(socket) {
      socket.on("message", function onMessage(data) {
        received.push(data.toString());
        if (received.length === 2) {
          answer(socket);
        }
      });
    });
  });

  afterEach(function stopServer(done) {
    server.close(done);
  });

  function connect(): EdgeConnection {
    return new EdgeConnection("ws://127.0.0.1:" + (server.address() as AddressInfo).port);
  }

  it("joins the audio and reads the word times", async function () {
    answer = function sendAll(socket) {
      socket.send("Path:turn.start\r\n\r\n{}");
      socket.send(audioMessage("one"));
      socket.send("Path:audio.metadata\r\n\r\n{\"Metadata\":[{\"Type\":\"WordBoundary\",\"Data\":{\"Offset\":10000,\"Duration\":20000,\"text\":{\"Text\":\"Tea\",\"Length\":3}}}]}");
      socket.send(audioMessage("two"));
      socket.send("Path:turn.end\r\n\r\n{}");
    };
    const result = await connect().synthesize(REQUEST, new AbortController().signal);
    assert.equal(Buffer.from(result.audio).toString(), "onetwo");
    assert.equal(result.boundaries[0].text.Text, "Tea");
    assert.match(received[0], /"outputFormat":"mp3"/);
    assert.match(received[1], /<voice name="en-US-AndrewNeural">Tea &amp; cake <\/voice>/);
  });

  it("fails when the connection closes early, so cut-off audio is never played", async function () {
    answer = function closeEarly(socket) {
      socket.send(audioMessage("one"));
      socket.close();
    };
    await assert.rejects(connect().synthesize(REQUEST, new AbortController().signal), /closed the connection early/);
  });

  it("fails on audio that is too short to read", async function () {
    for (const bytes of [[1], [0, 9, 1]]) {
      received = [];
      answer = function sendBroken(socket) {
        socket.send(Buffer.from(bytes));
      };
      await assert.rejects(connect().synthesize(REQUEST, new AbortController().signal), /can't be read/);
    }
  });

  it("waits longer than the limit while audio keeps coming", async function () {
    answer = function sendSlowly(socket) {
      let sent = 0;
      const timer = setInterval(function sendOne() {
        sent++;
        socket.send(sent < 6 ? audioMessage("a") : "Path:turn.end\r\n\r\n{}");
        if (sent === 6) {
          clearInterval(timer);
        }
      }, 60);
    };
    const result = await connect().synthesize({ ...REQUEST, timeoutMs: 200 }, new AbortController().signal);
    assert.equal(result.audio.length, 5);
  });

  it("fails when there is no answer in time, or it is cancelled", async function () {
    answer = function stayQuiet() {};
    await assert.rejects(connect().synthesize({ ...REQUEST, timeoutMs: 100 }, new AbortController().signal), /No answer within 0\.1 seconds/);
    received = [];
    const cancel = new AbortController();
    const pending = connect().synthesize(REQUEST, cancel.signal);
    setTimeout(function cancelIt() { cancel.abort(); }, 50);
    await assert.rejects(pending, /Cancelled/);
  });

  it("keeps the access token for five minutes", function () {
    const start = Date.UTC(2026, 0, 1, 12, 0, 0);
    assert.equal(accessToken(start), accessToken(start + 299000));
    assert.notEqual(accessToken(start), accessToken(start + 300000));
    assert.match(accessToken(start), /^[0-9A-F]{64}$/);
  });
});
