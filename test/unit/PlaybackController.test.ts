import * as assert from "node:assert/strict";
import { PlaybackController } from "../../src/playback/PlaybackController";
import type { BlockSynthesizer, PlaybackSink, PlaybackStatus } from "../../src/playback/PlaybackController";
import type { BlockModel } from "../../src/markdown/types";
import type { ReadLevel, SpeechUnit } from "../../src/speech/types";
import type { SynthesisResult } from "../../src/tts/SynthesisService";
import type { WordTiming } from "../../src/tts/TtsProvider";

function block(id: string, skipped = false): BlockModel {
  return { id, kind: "paragraph", sourceText: skipped ? "" : "text " + id, sourceStart: 0 };
}

class FakeSynthesizer implements BlockSynthesizer {
  synthesized: string[] = [];
  failFor = new Set<string>();

  plan(target: BlockModel, level?: ReadLevel): SpeechUnit | undefined {
    if (target.sourceText.length === 0) {
      return undefined;
    }
    return { blockId: target.id, level: level ?? "full", spokenText: target.sourceText, parts: target.sourceText.split("|"), segments: [] };
  }

  async synthesize(unit: SpeechUnit, part: number): Promise<SynthesisResult> {
    const name = unit.parts.length > 1 ? unit.blockId + part : unit.blockId;
    this.synthesized.push(name);
    if (this.failFor.has(name)) {
      throw new Error("network down");
    }
    return { key: name, audioPath: "/cache/" + name + ".webm", mimeType: "audio/webm", timings: [], fromCache: false };
  }
}

class FakeSink implements PlaybackSink {
  log: string[] = [];
  statuses: PlaybackStatus[] = [];
  errors: string[] = [];
  /** The audio files played, which name the part. */
  files: string[] = [];
  levels: Array<ReadLevel | undefined> = [];
  play(blockId: string, path: string, _mime: string, _timings: WordTiming[], rate: number): void {
    this.files.push(path.slice(7, -5));
    this.log.push("play " + blockId + " @" + rate);
  }
  preload(blockId: string): void {
    this.log.push("preload " + blockId);
  }
  pause(): void {
    this.log.push("pause");
  }
  resume(): void {
    this.log.push("resume");
  }
  stop(): void {
    this.log.push("stop");
  }
  setRate(rate: number): void {
    this.log.push("rate " + rate);
  }
  state(status: PlaybackStatus, _blockId: string | undefined, level?: ReadLevel): void {
    this.levels.push(level);
    this.statuses.push(status);
  }
  error(message: string): void {
    this.errors.push(message);
  }
  plays(): string[] {
    const result: string[] = [];
    for (const entry of this.log) {
      if (entry.startsWith("play ")) {
        result.push(entry);
      }
    }
    return result;
  }
}

async function settle(): Promise<void> {
  await new Promise(function wait(resolve) {
    setTimeout(resolve, 0);
  });
}

describe("PlaybackController", function () {
  it("reads the table when a row that isn't read is clicked", async function () {
    const sink = new FakeSink();
    const controller = new PlaybackController(new FakeSynthesizer(), sink);
    const table: BlockModel = { ...block("t"), kind: "table" };
    const row: BlockModel = { ...block("r", true), kind: "tableRow" };
    controller.setBlocks([block("a"), table, row, { ...row, id: "r2" }, block("b")]);
    await controller.playFrom("r2");
    await controller.onEnded("t");
    assert.deepEqual(sink.plays(), ["play t @1", "play b @1"]);
  });

  let synth: FakeSynthesizer;
  let sink: FakeSink;
  let controller: PlaybackController;

  beforeEach(function () {
    synth = new FakeSynthesizer();
    sink = new FakeSink();
    controller = new PlaybackController(synth, sink, 2);
    controller.setBlocks([block("a"), block("b"), block("skip", true), block("c"), block("d")]);
  });

  it("starts at the clicked block (E1-2)", async function () {
    await controller.playFrom("b");
    assert.deepEqual(sink.plays(), ["play b @1"]);
    assert.equal(controller.currentStatus, "playing");
  });

  it("prefetches the next 2 playable blocks, skipping silent ones", async function () {
    await controller.playFrom("b");
    await settle();
    assert.deepEqual(synth.synthesized, ["b", "c", "d"]);
    assert.ok(sink.log.includes("preload c"));
    assert.ok(sink.log.includes("preload d"));
  });

  it("continues to the next playable block when audio ends", async function () {
    await controller.playFrom("b");
    await controller.onEnded("b");
    assert.deepEqual(sink.plays(), ["play b @1", "play c @1"]);
  });

  it("Alt+click reads only the clicked block, then goes idle", async function () {
    await controller.playFrom("b", undefined, true);
    await controller.onEnded("b");
    assert.deepEqual(sink.plays(), ["play b @1"]);
    assert.equal(controller.currentStatus, "idle");
  });

  it("Alt+click does not read ahead", async function () {
    await controller.playFrom("b", undefined, true);
    await settle();
    assert.deepEqual(synth.synthesized, ["b"]);
  });

  it("Play after a single block continues with the next playable block", async function () {
    await controller.playFrom("b", undefined, true);
    await controller.onEnded("b");
    await controller.resume();
    assert.deepEqual(sink.plays(), ["play b @1", "play c @1"]);
    await controller.onEnded("c");
    assert.deepEqual(sink.plays(), ["play b @1", "play c @1", "play d @1"]);
  });

  it("Play after a single last block starts at the top", async function () {
    await controller.playFrom("d", undefined, true);
    await controller.onEnded("d");
    await controller.resume();
    assert.deepEqual(sink.plays(), ["play d @1", "play a @1"]);
  });

  it("a normal click after Alt+click reads continuously again", async function () {
    await controller.playFrom("a", undefined, true);
    await controller.onEnded("a");
    await controller.playFrom("b");
    await controller.onEnded("b");
    assert.deepEqual(sink.plays(), ["play a @1", "play b @1", "play c @1"]);
  });

  describe("live mode (Claude chat)", function () {
    beforeEach(function () {
      controller.setFollowLive(true);
      controller.setBlocks([block("a"), block("b")]);
    });

    it("waits at the end, then reads new text as it arrives", async function () {
      await controller.playFrom("b");
      await controller.onEnded("b");
      assert.equal(controller.currentStatus, "idle");
      assert.equal(controller.isWaitingForMore, true);
      controller.setBlocks([block("a"), block("b"), block("c")]);
      await settle();
      assert.deepEqual(sink.plays(), ["play b @1", "play c @1"]);
      assert.equal(controller.isWaitingForMore, false);
    });

    it("reads a new reply from the top when the text is replaced", async function () {
      await controller.playFrom("b");
      await controller.onEnded("b");
      controller.setBlocks([block("x"), block("y")]);
      await settle();
      assert.deepEqual(sink.plays(), ["play b @1", "play x @1"]);
    });

    it("keeps waiting when the new text adds nothing to read", async function () {
      await controller.playFrom("b");
      await controller.onEnded("b");
      controller.setBlocks([block("a"), block("b"), block("silent", true)]);
      await settle();
      assert.deepEqual(sink.plays(), ["play b @1"]);
      assert.equal(controller.isWaitingForMore, true);
    });

    it("does not continue after Stop", async function () {
      await controller.playFrom("b");
      await controller.onEnded("b");
      controller.stop();
      controller.setBlocks([block("a"), block("b"), block("c")]);
      await settle();
      assert.deepEqual(sink.plays(), ["play b @1"]);
    });

    it("does not continue while paused; Play then picks up new text in order", async function () {
      await controller.playFrom("a");
      controller.pause();
      controller.setBlocks([block("a"), block("b"), block("c")]);
      await settle();
      assert.deepEqual(sink.plays(), ["play a @1"]);
      await controller.resume();
      await controller.onEnded("a");
      await controller.onEnded("b");
      assert.deepEqual(sink.plays(), ["play a @1", "play b @1", "play c @1"]);
    });

    it("switches to a new reply that replaces the text mid-read", async function () {
      await controller.playFrom("a");
      controller.setBlocks([block("x"), block("y")]);
      await settle();
      assert.deepEqual(sink.plays(), ["play a @1", "play x @1"]);
    });

    it("finishes normally once live mode is off", async function () {
      controller.setFollowLive(false);
      await controller.playFrom("b");
      await controller.onEnded("b");
      assert.equal(controller.isWaitingForMore, false);
      controller.setBlocks([block("a"), block("b"), block("c")]);
      await settle();
      assert.deepEqual(sink.plays(), ["play b @1"]);
    });
  });

  describe("blocks in parts", function () {
    beforeEach(function () {
      controller.setBlocks([{ ...block("long"), sourceText: "one|two|three" }, block("b"), block("c")]);
    });

    it("plays the parts in order, then the next block", async function () {
      await controller.playFrom("long");
      for (const id of ["long", "long", "long", "b"]) {
        await controller.onEnded(id);
      }
      assert.deepEqual(sink.files, ["long0", "long1", "long2", "b", "c"]);
      assert.equal(sink.log.filter(function isStop(entry) { return entry === "stop"; }).length, 3);
    });

    it("reads ahead inside the block first, then the next block", async function () {
      await controller.playFrom("long");
      await settle();
      assert.deepEqual(synth.synthesized, ["long0", "long1", "long2"]);
      synth.synthesized = [];
      await controller.onEnded("long");
      await settle();
      assert.deepEqual(synth.synthesized, ["long1", "long2", "b"]);
    });

    it("says which part failed, and Play tries that part again at the same level", async function () {
      synth.failFor.add("long1");
      await controller.playFrom("long", "signatures");
      await controller.onEnded("long");
      assert.equal(controller.currentStatus, "idle");
      assert.match(sink.errors[0], /network down \(part 2 of 3 of this block; press play to try again\)/);
      synth.failFor.clear();
      await controller.resume();
      assert.deepEqual(sink.files, ["long0", "long1"]);
      assert.equal(sink.levels[sink.levels.length - 1], "signatures");
    });

    it("continues a stopped block with the part it stopped in", async function () {
      await controller.playFrom("long");
      await controller.onEnded("long");
      controller.stop();
      await controller.resume();
      assert.deepEqual(sink.files, ["long0", "long1", "long1"]);
    });

    it("starts at the first part after a click, Previous, and a finished document", async function () {
      await controller.playFrom("long");
      await controller.onEnded("long");
      controller.stop();
      await controller.playFrom("long");
      await controller.next();
      await controller.previous();
      await controller.next();
      await controller.onEnded("b");
      await controller.onEnded("c");
      await controller.resume();
      assert.deepEqual(sink.files, ["long0", "long1", "long0", "b", "long0", "b", "c", "long0"]);
    });

    it("reads all parts of a single block and nothing after it", async function () {
      await controller.playFrom("long", undefined, true);
      await controller.onEnded("long");
      await controller.onEnded("long");
      await settle();
      assert.deepEqual(synth.synthesized.includes("b"), false);
      await controller.onEnded("long");
      assert.deepEqual(sink.files, ["long0", "long1", "long2"]);
      assert.equal(controller.currentStatus, "idle");
    });
  });

  it("goes idle after the last block", async function () {
    await controller.playFrom("d");
    await controller.onEnded("d");
    assert.equal(controller.currentStatus, "idle");
  });

  it("ignores stale ended events", async function () {
    await controller.playFrom("a");
    await controller.playFrom("c");
    await controller.onEnded("a");
    assert.deepEqual(sink.plays(), ["play a @1", "play c @1"]);
  });

  it("pauses and resumes in place (E1-3)", async function () {
    await controller.playFrom("a");
    controller.pause();
    assert.equal(controller.currentStatus, "paused");
    await controller.resume();
    assert.equal(controller.currentStatus, "playing");
    assert.deepEqual(sink.plays(), ["play a @1"]);
    assert.ok(sink.log.includes("resume"));
  });

  it("Play after stop continues from the block you stopped on", async function () {
    await controller.playFrom("b");
    await controller.onEnded("b");
    controller.stop();
    assert.equal(controller.currentStatus, "idle");
    await controller.resume();
    assert.deepEqual(sink.plays(), ["play b @1", "play c @1", "play c @1"]);
  });

  it("Play before anything was clicked starts at the top", async function () {
    await controller.resume();
    assert.deepEqual(sink.plays(), ["play a @1"]);
  });

  it("Play after reading finished starts at the top", async function () {
    await controller.playFrom("d");
    await controller.onEnded("d");
    assert.equal(controller.currentStatus, "idle");
    await controller.resume();
    assert.deepEqual(sink.plays(), ["play d @1", "play a @1"]);
  });

  it("Play after a playback error retries the same block", async function () {
    await controller.playFrom("c");
    controller.onPlaybackError("c", "blocked");
    await controller.resume();
    assert.deepEqual(sink.plays(), ["play c @1", "play c @1"]);
  });

  it("next and previous skip silent blocks (E1-4)", async function () {
    await controller.playFrom("b");
    await controller.next();
    await controller.previous();
    assert.deepEqual(sink.plays(), ["play b @1", "play c @1", "play b @1"]);
  });

  it("applies speed to playback without re-synthesizing (E1-6)", async function () {
    await controller.playFrom("a");
    await settle();
    const before = synth.synthesized.length;
    controller.setRate(1.5);
    assert.ok(sink.log.includes("rate 1.5"));
    assert.equal(synth.synthesized.length, before);
    await controller.onEnded("a");
    assert.equal(sink.plays()[1], "play b @1.5");
  });

  it("drops a slow result when the user clicked another block meanwhile", async function () {
    let release: (() => void) | undefined;
    const slow = new FakeSynthesizer();
    const original = slow.synthesize.bind(slow);
    slow.synthesize = async function delayed(unit: SpeechUnit, part: number): Promise<SynthesisResult> {
      if (unit.blockId === "a") {
        await new Promise<void>(function wait(resolve) {
          release = resolve;
        });
      }
      return original(unit, part);
    };
    const slowSink = new FakeSink();
    const slowController = new PlaybackController(slow, slowSink, 0);
    slowController.setBlocks([block("a"), block("b")]);
    const first = slowController.playFrom("a");
    await slowController.playFrom("b");
    release?.();
    await first;
    assert.deepEqual(slowSink.plays(), ["play b @1"]);
  });

  it("reports synthesis errors and goes idle", async function () {
    synth.failFor.add("a");
    await controller.playFrom("a");
    assert.equal(controller.currentStatus, "idle");
    assert.match(sink.errors[0], /network down/);
  });

  it("keeps position when the document reloads with the same block", async function () {
    await controller.playFrom("c");
    controller.setBlocks([block("new"), block("a"), block("b"), block("c"), block("d")]);
    assert.equal(controller.currentBlockId, "c");
    assert.equal(controller.currentStatus, "playing");
  });

  it("stops when the current block disappears from the document", async function () {
    await controller.playFrom("c");
    controller.setBlocks([block("a"), block("b")]);
    assert.equal(controller.currentStatus, "idle");
  });
});
