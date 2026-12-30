import type { RawSynthesis, SynthesisRequest, TtsProvider, VoiceInfo } from "./TtsProvider";
import { EdgeConnection, EdgeUnreachableError } from "./EdgeConnection";
import { mapEdgeBoundaries } from "./edgeTimings";

/**
 * MP3, not WebM/Opus: VS Code's webview player failed to load WebM in 1.134, while VS Code itself plays MP3
 * for its accessibility sound cues.
 */
export const EDGE_OUTPUT_FORMAT = "audio-24khz-48kbitrate-mono-mp3";
const MAX_ATTEMPTS = 3;
const RETRY_DELAYS_MS = [300, 900];
const TIMEOUT_MS = 15000;

/**
 * Microsoft Edge neural voices. Failed attempts are retried (Edge is free).
 */
export class EdgeProvider implements TtsProvider {
  readonly id = "edge" as const;

  private chain: Promise<unknown> = Promise.resolve();

  constructor(private readonly connection: Pick<EdgeConnection, "listVoices" | "synthesize"> = new EdgeConnection()) {}

  /** Kept for the composition root; the new endpoint has no long-lived connection to open. */
  async warmUp(_voiceId: string): Promise<void> {
    // Nothing to do.
  }

  async listVoices(): Promise<VoiceInfo[]> {
    const voices = await this.connection.listVoices(TIMEOUT_MS);
    const result: VoiceInfo[] = [];
    for (const voice of voices) {
      result.push({
        id: voice.ShortName,
        name: voice.DisplayName ?? voice.LocalName ?? voice.ShortName,
        locale: voice.Locale,
        localeName: voice.LocaleName ?? voice.Locale,
        gender: voice.Gender
      });
    }
    return result;
  }

  /** Requests are serialized so read-ahead never competes with the block being played. */
  synthesize(request: SynthesisRequest, cancel: AbortSignal): Promise<RawSynthesis> {
    const self = this;
    function run(): Promise<RawSynthesis> {
      return self.synthesizeWithRetry(request, cancel);
    }
    const next = this.chain.then(run, run);
    this.chain = next.catch(ignore);
    return next;
  }

  dispose(): void {
    // No open connections.
  }

  private async synthesizeWithRetry(request: SynthesisRequest, cancel: AbortSignal): Promise<RawSynthesis> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      if (cancel.aborted) {
        throw new Error("Cancelled");
      }
      try {
        return await this.synthesizeOnce(request, cancel);
      } catch (error) {
        lastError = error;
        // Waiting that long once is enough.
        if (cancel.aborted || (error instanceof EdgeUnreachableError && error.isTimeout)) {
          break;
        }
        if (attempt < MAX_ATTEMPTS) {
          await delay(RETRY_DELAYS_MS[attempt - 1] ?? 1000);
        }
      }
    }
    if (lastError instanceof EdgeUnreachableError) {
      throw new Error("Can't reach the Edge voice service. Check your internet connection. (" + lastError.message.replace(/\.$/, "") + ")");
    }
    throw new Error("Edge voice failed after " + MAX_ATTEMPTS + " attempts: " + describe(lastError));
  }

  private async synthesizeOnce(request: SynthesisRequest, cancel: AbortSignal): Promise<RawSynthesis> {
    const result = await this.connection.synthesize(
      { text: request.spokenText, voiceId: request.voiceId, outputFormat: EDGE_OUTPUT_FORMAT, timeoutMs: TIMEOUT_MS },
      cancel
    );
    if (result.audio.length === 0) {
      throw new Error("Edge returned no audio.");
    }
    return {
      audio: result.audio,
      extension: "mp3",
      mimeType: "audio/mpeg",
      timings: mapEdgeBoundaries(request.spokenText, result.boundaries),
      outputFormat: EDGE_OUTPUT_FORMAT
    };
  }
}

function delay(ms: number): Promise<void> {
  return new Promise(function wait(resolve) {
    setTimeout(resolve, ms);
  });
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function ignore(): void {
  // Keeps the request chain alive after a failure.
}
