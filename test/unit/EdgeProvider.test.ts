import * as assert from "node:assert/strict";
import { EdgeUnreachableError } from "../../src/tts/EdgeConnection";
import type { EdgeAudio } from "../../src/tts/EdgeConnection";
import { EdgeProvider } from "../../src/tts/EdgeProvider";

const REQUEST = { spokenText: "Hello.", voiceId: "e", modelId: "", voiceSettings: {} };

class FakeConnection {
  requests = 0;

  constructor(private readonly errors: Error[]) {}

  async listVoices(): Promise<never[]> {
    return [];
  }

  async synthesize(): Promise<EdgeAudio> {
    const error = this.errors[this.requests++];
    if (error !== undefined) {
      throw error;
    }
    return { audio: new Uint8Array([1]), boundaries: [] };
  }
}

describe("EdgeProvider", function () {
  const signal = new AbortController().signal;

  it("doesn't repeat a request that got no answer, and says that Edge can't be reached", async function () {
    const connection = new FakeConnection([new EdgeUnreachableError(true, "No answer within 15 seconds.")]);
    await assert.rejects(new EdgeProvider(connection).synthesize(REQUEST, signal), /Can't reach the Edge voice service\..*\(No answer within 15 seconds\)/);
    assert.equal(connection.requests, 1);
  });

  it("repeats a request that failed quickly", async function () {
    const connection = new FakeConnection([new EdgeUnreachableError(false, "read ECONNRESET")]);
    assert.equal((await new EdgeProvider(connection).synthesize(REQUEST, signal)).audio.length, 1);
    assert.equal(connection.requests, 2);
  });

  it("doesn't blame the connection when Edge refuses", async function () {
    this.timeout(5000);
    const refused = new Error("Edge refused the connection (403).");
    const connection = new FakeConnection([refused, refused, refused]);
    await assert.rejects(new EdgeProvider(connection).synthesize(REQUEST, signal), /failed after 3 attempts: Edge refused/);
  });
});
