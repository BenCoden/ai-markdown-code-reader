import type { BlockModel } from "../markdown/types";
import { addSources } from "../speech/SourceMarks";
import type { ReadLevel, SpeechUnit } from "../speech/types";
import type { WordTiming } from "../tts/TtsProvider";
import type { SynthesisResult } from "../tts/SynthesisService";

export type PlaybackStatus = "idle" | "loading" | "playing" | "paused";

/** Where audio goes: the Reader webview. Kept as an interface so the controller is testable without VS Code. */
export interface PlaybackSink {
  play(blockId: string, audioPath: string, mimeType: string, timings: WordTiming[], rate: number): void;
  preload(blockId: string, audioPath: string, mimeType: string): void;
  pause(): void;
  resume(): void;
  stop(): void;
  setRate(rate: number): void;
  /** `level` is the read level of the block being played (code blocks: summary, signatures or full). */
  state(status: PlaybackStatus, blockId: string | undefined, level?: ReadLevel): void;
  error(message: string): void;
}

/** Plans a block, and synthesizes one part of it. `plan` returns undefined when the block is skipped silently. */
export interface BlockSynthesizer {
  plan(block: BlockModel, level?: ReadLevel): SpeechUnit | undefined;
  synthesize(unit: SpeechUnit, part: number): Promise<SynthesisResult>;
}

/** Where Play continues inside a block that was stopped or that failed. */
interface ResumePoint {
  blockId: string;
  level: ReadLevel;
  part: number;
}

/**
 * Click-to-read queue (requirements E1-2, E1-3, E1-4, E1-6).
 * Reading starts at the clicked block and continues forward. The next blocks are synthesized ahead
 * (default 2) so playback is close to gapless. Long blocks are read in parts, so they start as soon as the first
 * part is there. A generation counter drops results from superseded requests.
 */
export class PlaybackController {
  private unit: SpeechUnit | undefined;
  private part = 0;
  private resumePoint: ResumePoint | undefined;
  private blocks: BlockModel[] = [];
  private index = -1;
  private startIndex = -1;
  /** Where Play starts when nothing is playing: the block you stopped on, or -1 for the top. */
  private resumeIndex = -1;
  private generation = 0;
  private status: PlaybackStatus = "idle";
  private rate = 1;
  /** Alt+click: read only the clicked block, then stop. */
  private singleBlock = false;
  /** Live sources (the Claude chat): reaching the end waits for more text instead of finishing. */
  private followLive = false;
  /** Set when reading ran off the end of a live source; new text then continues from here. */
  private waitingAfterId: string | null | undefined;
  private readonly preloaded = new Set<string>();

  constructor(
    private readonly synthesizer: BlockSynthesizer,
    private readonly sink: PlaybackSink,
    private readonly readAhead: number = 2
  ) {}

  get currentStatus(): PlaybackStatus {
    return this.status;
  }

  get currentRate(): number {
    return this.rate;
  }

  get currentBlockId(): string | undefined {
    return blockIdAt(this.blocks, this.index);
  }

  /**
   * Live mode (the Claude chat). When reading reaches the end it waits; when more text arrives it continues
   * with the first new block, or from the top when the text was replaced by a new reply.
   * Pause and Stop end the wait, as does turning live mode off.
   */
  setFollowLive(followLive: boolean): void {
    this.followLive = followLive;
    if (!followLive) {
      this.waitingAfterId = undefined;
    }
  }

  /** True while finished reading a live source and waiting for more text. */
  get isWaitingForMore(): boolean {
    return this.waitingAfterId !== undefined;
  }

  /** New document content. Keeps the position if the current block still exists; otherwise stops. */
  setBlocks(blocks: BlockModel[]): void {
    const waitingAfterId = this.waitingAfterId;
    const currentId = this.currentBlockId;
    const startId = blockIdAt(this.blocks, this.startIndex);
    const resumeId = blockIdAt(this.blocks, this.resumeIndex);
    const wasActive = this.status !== "idle";
    this.blocks = blocks;
    this.preloaded.clear();
    this.index = findIndex(blocks, currentId);
    this.startIndex = findIndex(blocks, startId);
    this.resumeIndex = findIndex(blocks, resumeId);
    if (wasActive && this.index < 0) {
      const wasPlaying = this.status === "playing" || this.status === "loading";
      this.stop();
      if (this.followLive && wasPlaying) {
        // A live source replaced the text (a new reply): read the new text from the top.
        void this.continueAfter(null);
        return;
      }
    }
    if (waitingAfterId !== undefined && this.status === "idle") {
      void this.continueAfter(waitingAfterId);
    }
  }

  /** Continues a live source after `afterId`, or from the top when that block is gone. */
  private async continueAfter(afterId: string | null): Promise<void> {
    const afterIndex = afterId === null ? -1 : findIndex(this.blocks, afterId);
    const target = this.nextPlayable(afterIndex + 1, 1);
    if (target < 0) {
      return;
    }
    this.waitingAfterId = undefined;
    this.startIndex = target;
    await this.playIndex(target);
  }

  /**
   * Click on a block: start there and continue forward.
   * With `singleBlock` (Alt+click), only that block is read; Play then continues from the next block.
   */
  async playFrom(blockId: string, level?: ReadLevel, singleBlock = false): Promise<void> {
    let index = findIndex(this.blocks, blockId);
    if (index < 0) {
      return;
    }
    // When only the size of a table is read, a click on a row reads that. The table comes before its rows.
    while (this.blocks[index].kind === "tableRow" && this.synthesizer.plan(this.blocks[index]) === undefined) {
      index--;
    }
    this.startIndex = index;
    await this.playIndex(index, level, singleBlock);
  }

  pause(): void {
    this.waitingAfterId = undefined;
    if (this.status !== "playing") {
      return;
    }
    this.setStatus("paused");
    this.sink.pause();
  }

  /**
   * Play button: resumes a paused block; when nothing is playing, starts at the block you stopped on,
   * or at the top of the document after reading finished or before anything was played.
   */
  async resume(): Promise<void> {
    if (this.status === "paused") {
      this.setStatus("playing");
      this.sink.resume();
      return;
    }
    if (this.status !== "idle" || this.blocks.length === 0) {
      return;
    }
    const target = this.resumeIndex >= 0 ? this.resumeIndex : 0;
    const point = this.resumePoint?.blockId === this.blocks[target].id ? this.resumePoint : undefined;
    this.startIndex = target;
    await this.playIndex(target, point?.level, false, point?.part);
  }

  async toggle(): Promise<void> {
    if (this.status === "playing") {
      this.pause();
      return;
    }
    await this.resume();
  }

  /** Stops playback and remembers the current block, so Play continues from it. */
  stop(): void {
    this.waitingAfterId = undefined;
    this.generation++;
    this.sink.stop();
    if (this.index >= 0) {
      this.rememberPlace();
    }
    this.setStatus("idle");
  }

  async next(): Promise<void> {
    const target = this.nextPlayable(this.index + 1, 1);
    if (target >= 0) {
      await this.playIndex(target);
    }
  }

  async previous(): Promise<void> {
    const target = this.nextPlayable(this.index - 1, -1);
    if (target >= 0) {
      await this.playIndex(target);
    }
  }

  setRate(rate: number): void {
    this.rate = rate;
    this.sink.setRate(rate);
  }

  /** The Reader reports that a block's audio finished. Stale reports (from a superseded block) are ignored. */
  async onEnded(blockId: string): Promise<void> {
    if (blockId !== this.currentBlockId || this.status !== "playing") {
      return;
    }
    if (this.unit !== undefined && this.part + 1 < this.unit.parts.length) {
      await this.playPart(this.part + 1);
      return;
    }
    const target = this.nextPlayable(this.index + 1, 1);
    if (this.singleBlock) {
      // Single block finished: Play continues with the block after it, or the top if it was the last.
      this.generation++;
      this.singleBlock = false;
      this.resumeIndex = target;
      this.setStatus("idle");
      return;
    }
    if (target < 0) {
      // Finished the document: Play starts again at the top. A live source waits for more text instead.
      const lastId = this.currentBlockId;
      this.generation++;
      this.resumeIndex = -1;
      this.setStatus("idle");
      if (this.followLive) {
        this.waitingAfterId = lastId ?? null;
      }
      return;
    }
    await this.playIndex(target);
  }

  /** The Reader could not play the audio file. Play retries the same block. */
  onPlaybackError(blockId: string, message: string): void {
    if (blockId !== this.currentBlockId) {
      return;
    }
    this.generation++;
    this.rememberPlace();
    this.setStatus("idle");
    this.sink.error("Playback failed: " + message);
  }

  private async playIndex(index: number, level?: ReadLevel, singleBlock = false, part = 0): Promise<void> {
    this.singleBlock = singleBlock;
    this.resumePoint = undefined;
    this.waitingAfterId = undefined;
    const target = this.synthesizer.plan(this.blocks[index], level) === undefined ? this.nextPlayable(index + 1, 1) : index;
    this.generation++;
    this.sink.stop();
    if (target < 0) {
      this.resumeIndex = -1;
      this.setStatus("idle");
      return;
    }

    this.unit = this.synthesizer.plan(this.blocks[target], target === index ? level : undefined) as SpeechUnit;
    this.index = target;
    await this.playPart(target === index && part < this.unit.parts.length ? part : 0);
  }

  /** Plays one part of the current block. The Reader keeps showing the block as the one being read. */
  private async playPart(part: number): Promise<void> {
    const unit = this.unit as SpeechUnit;
    const generation = ++this.generation;
    this.part = part;
    this.setStatus("loading");

    let result: SynthesisResult;
    try {
      result = await this.synthesizer.synthesize(unit, part);
    } catch (error) {
      if (generation !== this.generation) {
        return;
      }
      this.rememberPlace();
      this.setStatus("idle");
      const place = unit.parts.length > 1 ? " (part " + (part + 1) + " of " + unit.parts.length + " of this block; press play to try again)" : "";
      this.sink.error("Could not synthesize speech: " + describe(error) + place);
      return;
    }
    if (generation !== this.generation) {
      return;
    }

    const timings = addSources(result.timings, unit.spokenText, unit.parts, part, unit.tokens?.() ?? []);
    this.sink.play(unit.blockId, result.audioPath, result.mimeType, timings, this.rate);
    this.setStatus("playing");
    void this.readAheadFrom(unit, part, generation);
  }

  private rememberPlace(): void {
    this.resumeIndex = this.index;
    this.resumePoint = this.unit === undefined ? undefined : { blockId: this.unit.blockId, level: this.unit.level, part: this.part };
  }

  /**
   * Synthesizes what comes next in the background: the other parts of this block, then the next blocks. One at a
   * time, so a click somewhere else waits for one request at most. Failures surface on play.
   */
  private async readAheadFrom(unit: SpeechUnit, part: number, generation: number): Promise<void> {
    let nextUnit: SpeechUnit | undefined = unit;
    let nextPart = part;
    let index = this.index;
    for (let count = 0; count < this.readAhead; count++) {
      nextPart++;
      if (nextUnit !== undefined && nextPart >= nextUnit.parts.length) {
        index = this.singleBlock ? -1 : this.nextPlayable(index + 1, 1);
        nextUnit = index < 0 ? undefined : this.synthesizer.plan(this.blocks[index]);
        nextPart = 0;
      }
      if (nextUnit === undefined) {
        return;
      }
      await this.prefetch(nextUnit, nextPart, generation);
      if (generation !== this.generation) {
        return;
      }
    }
  }

  private async prefetch(unit: SpeechUnit, part: number, generation: number): Promise<void> {
    try {
      const result = await this.synthesizer.synthesize(unit, part);
      if (generation === this.generation && part === 0 && !this.preloaded.has(unit.blockId)) {
        this.preloaded.add(unit.blockId);
        this.sink.preload(unit.blockId, result.audioPath, result.mimeType);
      }
    } catch {
      // Reported when it is actually played.
    }
  }

  /** Next index in `direction` whose block produces speech, or -1. */
  private nextPlayable(start: number, direction: 1 | -1): number {
    for (let index = start; index >= 0 && index < this.blocks.length; index += direction) {
      if (this.synthesizer.plan(this.blocks[index]) !== undefined) {
        return index;
      }
    }
    return -1;
  }

  private setStatus(status: PlaybackStatus): void {
    this.status = status;
    this.sink.state(status, this.currentBlockId, this.unit?.level);
  }
}

function blockIdAt(blocks: BlockModel[], index: number): string | undefined {
  return index >= 0 && index < blocks.length ? blocks[index].id : undefined;
}

function findIndex(blocks: BlockModel[], id: string | undefined): number {
  if (id === undefined) {
    return -1;
  }
  for (let index = 0; index < blocks.length; index++) {
    if (blocks[index].id === id) {
      return index;
    }
  }
  return -1;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
