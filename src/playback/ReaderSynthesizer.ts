import type { BlockModel } from "../markdown/types";
import type { PlannerOptions } from "../speech/SpeechPlanner";
import { planBlock } from "../speech/SpeechPlanner";
import type { ReadLevel, SpeechUnit } from "../speech/types";
import type { SynthesisResult, SynthesisService, VoiceChoice } from "../tts/SynthesisService";
import type { BlockSynthesizer } from "./PlaybackController";

/**
 * Connects the planner and synthesis service for the controller. Plans are memoized per block and level
 * because the controller asks repeatedly while scanning for the next playable block. Blocks and not IDs, because a
 * table row is read with its header, which can change while the row and its ID stay the same.
 */
export class ReaderSynthesizer implements BlockSynthesizer {
  private plans = new WeakMap<BlockModel, Map<ReadLevel | undefined, SpeechUnit | undefined>>();
  private readonly neverCancel = new AbortController().signal;

  constructor(
    private readonly synthesis: SynthesisService,
    private readonly readOptions: () => PlannerOptions,
    private readonly readVoice: () => VoiceChoice
  ) {}

  /** Call when settings change so plans are rebuilt with the new options. */
  invalidate(): void {
    this.plans = new WeakMap();
  }

  plan(block: BlockModel, level?: ReadLevel): SpeechUnit | undefined {
    const levels = this.plans.get(block) ?? new Map<ReadLevel | undefined, SpeechUnit | undefined>();
    this.plans.set(block, levels);
    if (!levels.has(level)) {
      levels.set(level, planBlock(block, this.readOptions(), level));
    }
    return levels.get(level);
  }

  /**
   * Requests are never aborted: a superseded Edge request still finishes into the cache, so going back
   * to that block later is instant, and a shared in-flight request is never cancelled for another caller.
   */
  synthesize(unit: SpeechUnit, part: number): Promise<SynthesisResult> {
    return this.synthesis.synthesize(unit.parts[part], this.readVoice(), this.neverCancel);
  }
}
