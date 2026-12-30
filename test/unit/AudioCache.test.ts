import * as assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AudioCache } from "../../src/cache/AudioCache";
import { formatSize } from "../../src/cache/formatSize";

describe("AudioCache LRU eviction (E9-2)", function () {
  let folder: string;
  let clock: number;

  beforeEach(async function () {
    folder = await mkdtemp(join(tmpdir(), "mra-cache-"));
    clock = 1_000_000;
  });

  afterEach(async function () {
    await rm(folder, { recursive: true, force: true });
  });

  function now(): number {
    clock += 1000;
    return clock;
  }

  function bytes(count: number): Uint8Array {
    return new Uint8Array(count);
  }

  async function putEdge(cache: AudioCache, key: string): Promise<void> {
    await cache.put("edge", key, bytes(1000), "mp3", "audio/mpeg", [], 10);
  }

  it("evicts the least recently played Edge entries when over the cap", async function () {
    const cache = new AudioCache(folder, capOf(4000), now);
    await putEdge(cache, "aa1");
    await putEdge(cache, "bb2");
    await putEdge(cache, "cc3");
    assert.ok(await cache.get("edge", "aa1"), "aa1 played again, so it is now the newest");
    await putEdge(cache, "dd4");

    assert.equal(await cache.get("edge", "bb2"), undefined, "least recently used is evicted");
    assert.ok(await cache.get("edge", "aa1"));
    assert.ok(await cache.get("edge", "cc3"));
    assert.ok(await cache.get("edge", "dd4"));
  });

  it("never evicts ElevenLabs audio", async function () {
    const cache = new AudioCache(folder, capOf(1500), now);
    await cache.put("elevenlabs", "ee1", bytes(5000), "mp3", "audio/mpeg", [], 10);
    await putEdge(cache, "aa1");
    await putEdge(cache, "bb2");
    assert.ok(await cache.get("elevenlabs", "ee1"));
    assert.equal(await cache.get("edge", "aa1"), undefined);
    assert.ok(await cache.get("edge", "bb2"));
  });

  it("enforces the cap on entries already on disk after a restart", async function () {
    const first = new AudioCache(folder, capOf(1_000_000), now);
    await putEdge(first, "aa1");
    await putEdge(first, "bb2");
    await putEdge(first, "cc3");
    const restarted = new AudioCache(folder, capOf(2500), now);
    await restarted.enforceLimit();
    assert.equal(await restarted.get("edge", "aa1"), undefined);
    assert.ok(await restarted.get("edge", "cc3"));
    assert.ok((await restarted.sizeBytes("edge")) <= 2500);
  });

  it("clears one provider, keeps the others, and counts the size again (E3-8)", async function () {
    const cache = new AudioCache(folder, capOf(1_000_000), now);
    let changes = 0;
    cache.onChange = function count(): void {
      changes++;
    };
    await putEdge(cache, "aa1");
    await cache.put("windows", "bb2", bytes(500), "wav", "audio/wav", [], 10);
    await cache.put("elevenlabs", "ee1", bytes(500), "mp3", "audio/mpeg", [], 10);
    assert.equal(changes, 2);
    // Counting while it is cleared must not bring removed audio back.
    await Promise.all([cache.sizeBytes("edge"), cache.clear("edge"), cache.enforceLimit()]);
    assert.equal(changes, 3);
    assert.equal(await cache.sizeBytes("edge"), 0);
    assert.equal(await cache.get("edge", "aa1"), undefined);
    assert.ok((await cache.sizeBytes("windows")) > 500);
    assert.ok(await cache.get("elevenlabs", "ee1"));
    await putEdge(cache, "cc3");
    assert.ok((await cache.sizeBytes("edge")) > 1000);
  });

  it("counts audio that is added while the size is being counted", async function () {
    await putEdge(new AudioCache(folder, capOf(1_000_000), now), "aa1");
    const cache = new AudioCache(folder, capOf(1_000_000), now);
    await Promise.all([cache.sizeBytes("edge"), putEdge(cache, "bb2")]);
    assert.equal(await cache.sizeBytes("edge"), await new AudioCache(folder).sizeBytes("edge"));
  });

  it("shows sizes in MB", function () {
    assert.equal(formatSize(0), undefined);
    assert.equal(formatSize(2000), "less than 0.1 MB");
    assert.equal(formatSize(12.34 * 1024 * 1024), "12.3 MB");
  });
});

function capOf(total: number): () => number {
  return function cap(): number {
    return total;
  };
}
