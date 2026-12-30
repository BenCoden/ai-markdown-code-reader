import { mkdir, readFile, writeFile, stat, rm, readdir, utimes } from "node:fs/promises";
import { join } from "node:path";
import type { ProviderId } from "./CacheKey";
import type { WordTiming } from "../tts/TtsProvider";

export interface CachedAudio {
  key: string;
  audioPath: string;
  mimeType: string;
  timings: WordTiming[];
}

interface Sidecar {
  extension: string;
  mimeType: string;
  timings: WordTiming[];
  chars: number;
  createdAt: string;
}

/** One free-voice entry in the in-memory size index. */
interface IndexEntry {
  provider: ProviderId;
  key: string;
  extension: string;
  bytes: number;
  lastUsed: number;
}

/** Providers whose audio is free to regenerate and may be evicted. ElevenLabs is never evicted (E9-3). */
const EVICTABLE: readonly ProviderId[] = ["edge", "windows"];

/** After eviction the cache is trimmed to this share of the cap, so it doesn't evict on every new block. */
const TRIM_TO = 0.9;

function unlimited(): number {
  return Number.POSITIVE_INFINITY;
}

function systemNow(): number {
  return Date.now();
}

/**
 * Disk cache: <root>/<provider>/<key[0..2]>/<key>.<ext> plus <key>.json (requirements section 12.2).
 *
 * Edge and Windows audio is capped (E9-2): when the total goes over `maxFreeBytes()`, the least recently
 * played entries are deleted until it is back under 90% of the cap. Last use is the audio file's modified
 * time, updated on every cache hit, so the order survives restarts without a separate index file.
 * The size index is built from disk the first time it is needed and kept in memory after that.
 */
export class AudioCache {
  /** Called when audio was added or removed, so a shown size can follow. */
  onChange: (() => void) | undefined;

  private index: Map<string, IndexEntry> | undefined;
  private indexing: Promise<Map<string, IndexEntry>> | undefined;
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly root: string,
    private readonly maxFreeBytes: () => number = unlimited,
    private readonly now: () => number = systemNow
  ) {}

  async get(provider: ProviderId, key: string): Promise<CachedAudio | undefined> {
    const folder = this.folder(provider, key);
    let sidecar: Sidecar;
    try {
      sidecar = JSON.parse(await readFile(join(folder, key + ".json"), "utf8")) as Sidecar;
    } catch {
      return undefined;
    }
    const audioPath = join(folder, key + "." + sidecar.extension);
    try {
      await stat(audioPath);
    } catch {
      return undefined;
    }
    if (EVICTABLE.includes(provider)) {
      await this.markUsed(provider, key, audioPath);
    }
    return { key, audioPath, mimeType: sidecar.mimeType, timings: sidecar.timings };
  }

  async put(
    provider: ProviderId,
    key: string,
    audio: Uint8Array,
    extension: string,
    mimeType: string,
    timings: WordTiming[],
    chars: number
  ): Promise<CachedAudio> {
    const folder = this.folder(provider, key);
    await mkdir(folder, { recursive: true });
    const audioPath = join(folder, key + "." + extension);
    await writeFile(audioPath, audio);
    const sidecar: Sidecar = { extension, mimeType, timings, chars, createdAt: new Date(this.now()).toISOString() };
    const sidecarText = JSON.stringify(sidecar);
    // Sidecar last: an entry only counts as cached once both files exist.
    await writeFile(join(folder, key + ".json"), sidecarText);

    if (EVICTABLE.includes(provider)) {
      const used = this.now();
      await setModified(audioPath, used);
      const index = this.index ?? (await this.indexing);
      if (index !== undefined) {
        index.set(indexKey(provider, key), {
          provider,
          key,
          extension,
          bytes: audio.byteLength + Buffer.byteLength(sidecarText),
          lastUsed: used
        });
      }
      await this.enforceLimit();
      this.onChange?.();
    }
    return { key, audioPath, mimeType, timings };
  }

  /** Deletes least recently used Edge/Windows entries while the total is over the cap. Safe to call any time. */
  enforceLimit(): Promise<void> {
    const run = this.queue.then(this.evict.bind(this));
    this.queue = run.catch(ignore);
    return run;
  }

  /** Total bytes of one provider's cached audio and sidecars. */
  async sizeBytes(provider: ProviderId): Promise<number> {
    const index = await this.ensureIndex();
    let total = 0;
    for (const entry of index.values()) {
      if (entry.provider === provider) {
        total += entry.bytes;
      }
    }
    return total;
  }

  /** Removes one provider's cache. ElevenLabs is only cleared by explicit user action. */
  clear(provider: ProviderId): Promise<void> {
    const run = this.queue.then(this.removeProvider.bind(this, provider));
    this.queue = run.catch(ignore);
    return run;
  }

  private async removeProvider(provider: ProviderId): Promise<void> {
    // A size count that is under way would bring removed entries back.
    await this.ensureIndex();
    try {
      // Windows can hold a file for a moment.
      await rm(join(this.root, provider), { recursive: true, force: true, maxRetries: 5 });
    } finally {
      // Counted again from disk, which is also right when only some files could be removed.
      this.index = undefined;
      this.indexing = undefined;
      this.onChange?.();
    }
  }

  private async evict(): Promise<void> {
    const cap = this.maxFreeBytes();
    if (!Number.isFinite(cap) || cap <= 0) {
      return;
    }
    const index = await this.ensureIndex();
    let total = 0;
    for (const entry of index.values()) {
      total += entry.bytes;
    }
    if (total <= cap) {
      return;
    }
    const target = cap * TRIM_TO;
    const oldestFirst = Array.from(index.values()).sort(byLastUsed);
    for (const entry of oldestFirst) {
      if (total <= target) {
        break;
      }
      await this.remove(entry);
      index.delete(indexKey(entry.provider, entry.key));
      total -= entry.bytes;
    }
  }

  private async remove(entry: IndexEntry): Promise<void> {
    const folder = this.folder(entry.provider, entry.key);
    // Sidecar first, so a half-removed entry is a cache miss rather than a broken hit.
    await rm(join(folder, entry.key + ".json"), { force: true });
    await rm(join(folder, entry.key + "." + entry.extension), { force: true });
  }

  private async markUsed(provider: ProviderId, key: string, audioPath: string): Promise<void> {
    const used = this.now();
    await setModified(audioPath, used);
    const entry = this.index?.get(indexKey(provider, key));
    if (entry !== undefined) {
      entry.lastUsed = used;
    }
  }

  private ensureIndex(): Promise<Map<string, IndexEntry>> {
    if (this.index !== undefined) {
      return Promise.resolve(this.index);
    }
    if (this.indexing === undefined) {
      this.indexing = this.buildIndex();
    }
    return this.indexing;
  }

  private async buildIndex(): Promise<Map<string, IndexEntry>> {
    const index = new Map<string, IndexEntry>();
    for (const provider of EVICTABLE) {
      const providerFolder = join(this.root, provider);
      for (const shard of await listNames(providerFolder)) {
        const shardFolder = join(providerFolder, shard);
        for (const name of await listNames(shardFolder)) {
          if (!name.endsWith(".json")) {
            continue;
          }
          const entry = await readEntry(provider, shardFolder, name);
          if (entry !== undefined) {
            index.set(indexKey(provider, entry.key), entry);
          }
        }
      }
    }
    this.index = index;
    return index;
  }

  private folder(provider: ProviderId, key: string): string {
    return join(this.root, provider, key.slice(0, 2));
  }
}

async function readEntry(provider: ProviderId, folder: string, sidecarName: string): Promise<IndexEntry | undefined> {
  const key = sidecarName.slice(0, -".json".length);
  try {
    const sidecarPath = join(folder, sidecarName);
    const sidecarText = await readFile(sidecarPath, "utf8");
    const sidecar = JSON.parse(sidecarText) as Sidecar;
    const audio = await stat(join(folder, key + "." + sidecar.extension));
    return {
      provider,
      key,
      extension: sidecar.extension,
      bytes: audio.size + Buffer.byteLength(sidecarText),
      lastUsed: audio.mtimeMs
    };
  } catch {
    return undefined;
  }
}

async function listNames(folder: string): Promise<string[]> {
  try {
    return await readdir(folder);
  } catch {
    return [];
  }
}

async function setModified(path: string, millis: number): Promise<void> {
  const time = new Date(millis);
  try {
    await utimes(path, time, time);
  } catch {
    // Best effort: a failed touch only makes the entry look older.
  }
}

function indexKey(provider: ProviderId, key: string): string {
  return provider + "/" + key;
}

function byLastUsed(a: IndexEntry, b: IndexEntry): number {
  return a.lastUsed - b.lastUsed;
}

function ignore(): void {
  // Keeps the eviction queue usable after a failed run.
}
