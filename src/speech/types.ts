export type ReadLevel = "summary" | "signatures" | "full";

export interface SourceSpan {
  /** Offset in the block's source text. */
  start: number;
  end: number;
}

/** A piece of code that is spoken as one thing: a name, an operator, a text. */
export interface SourceToken {
  /** Which piece of inline code in the block it is in. 0 in a code block. */
  code: number;
  /** Offsets in that code. */
  start: number;
  end: number;
  text: string;
}

export interface SpokenToken {
  /** Offsets in `spokenText`. */
  start: number;
  end: number;
  source: SourceToken;
}

export interface SpeechSegment {
  /** Spoken words. */
  text: string;
  /** Span in BlockModel.sourceText this segment came from. */
  source: SourceSpan;
  /** 0, 150 (short) or 400 (block end). */
  pauseAfterMs: number;
}

export interface SpeechUnit {
  blockId: string;
  level: ReadLevel;
  segments: SpeechSegment[];
  /** Segments joined; the parts are what is synthesized and hashed. */
  spokenText: string;
  /** `spokenText` in the pieces that are fetched and played one after another. Short texts have one. */
  parts: string[];
  /** The words of `spokenText` that are tokens of the code, in order. Only worked out when the block is played. */
  tokens?(): SpokenToken[];
}
