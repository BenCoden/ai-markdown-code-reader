/**
 * Reads Claude Code chat transcripts (%USERPROFILE%/.claude/projects/<workspace>/<session>.jsonl).
 *
 * Each line is one JSON record. The ones used here:
 * - { type: "user", message: { content: string | Block[] } }: a prompt, or tool results sent back to Claude
 * - { type: "assistant", message: { id, content: Block[] } }: Claude's text, thinking and tool calls
 * - { type: "custom-title", customTitle } and { type: "ai-title", aiTitle }: the chat's title
 * Records with isSidechain (sub-agents) or isMeta (injected context) are not part of the visible chat.
 *
 * With newer models, the short progress updates Claude Code shows between tool calls ("· summary") are
 * stored as `thinking` blocks. Claude Code shows a thinking block as visible text only when its signature
 * marks it as narration (see isNarration); every other thinking block is the collapsed "Thought for 2s" row.
 */

export interface LatestReply {
  /** The prompt the reply answers, if one was found. */
  readonly prompt: string | undefined;
  /** Claude's visible text since that prompt, as Markdown, including progress updates when asked for. Tool calls and tool output are left out. */
  readonly markdown: string;
}

interface ContentBlock {
  readonly type?: unknown;
  readonly text?: unknown;
  readonly thinking?: unknown;
  readonly signature?: unknown;
}

interface TranscriptRecord {
  readonly type?: unknown;
  readonly isSidechain?: unknown;
  readonly isMeta?: unknown;
  readonly customTitle?: unknown;
  readonly aiTitle?: unknown;
  readonly message?: { readonly id?: unknown; readonly content?: unknown };
}

/**
 * Claude's latest reply in a transcript, or undefined when Claude hasn't written any text yet.
 * While Claude is still working on a new prompt with no text yet (only tool calls), the previous reply is returned.
 */
export function latestReply(jsonl: string, includeProgress = true): LatestReply | undefined {
  let prompt: string | undefined;
  let parts: string[] = [];
  let seen = new Set<string>();
  let previous: LatestReply | undefined;

  for (const record of parseRecords(jsonl)) {
    if (record.isSidechain === true || record.isMeta === true) {
      continue;
    }
    if (record.type === "user") {
      const text = promptText(record.message?.content);
      if (text !== undefined) {
        if (parts.length > 0) {
          previous = { prompt: prompt, markdown: parts.join("\n\n") };
        }
        prompt = text;
        parts = [];
        seen = new Set<string>();
      }
      continue;
    }
    if (record.type !== "assistant") {
      continue;
    }
    const messageId = typeof record.message?.id === "string" ? record.message.id : "";
    for (const text of assistantBlocks(record.message?.content, includeProgress)) {
      const key = messageId + "\u0000" + text;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      parts.push(text);
    }
  }

  if (parts.length === 0) {
    return previous;
  }
  return { prompt: prompt, markdown: parts.join("\n\n") };
}

/** The chat's title: a title the user set wins over Claude's generated one. Last one wins. */
export function transcriptTitle(jsonl: string): string | undefined {
  let custom: string | undefined;
  let generated: string | undefined;
  for (const record of parseRecords(jsonl)) {
    if (record.type === "custom-title" && typeof record.customTitle === "string") {
      custom = record.customTitle;
    } else if (record.type === "ai-title" && typeof record.aiTitle === "string") {
      generated = record.aiTitle;
    }
  }
  return custom ?? generated;
}

/** Claude Code's folder name for a workspace path: every character that isn't a letter or digit becomes "-". */
export function projectFolderName(workspacePath: string): string {
  return workspacePath.replace(/[^a-zA-Z0-9]/g, "-");
}

/** True when a webview tab is Claude Code's chat panel. */
export function isClaudeChatViewType(viewType: string): boolean {
  return viewType.endsWith("claudeVSCodePanel");
}

export interface TranscriptCandidate {
  readonly title: string | undefined;
  readonly modified: number;
  /** True when Claude has written text in it. Defaults to true. */
  readonly hasReply?: boolean;
}

/**
 * The newest transcript whose title matches the tab label; else the newest one with a reply from Claude;
 * else the newest transcript.
 */
export function pickTranscript<T extends TranscriptCandidate>(label: string, transcripts: readonly T[]): T | undefined {
  const wanted = collapse(label).replace(/…$/, "").trimEnd();
  let newestMatch: T | undefined;
  let newestWithReply: T | undefined;
  let newest: T | undefined;
  for (const transcript of transcripts) {
    if (newest === undefined || transcript.modified > newest.modified) {
      newest = transcript;
    }
    if (transcript.hasReply !== false && (newestWithReply === undefined || transcript.modified > newestWithReply.modified)) {
      newestWithReply = transcript;
    }
    if (transcript.title !== undefined && wanted.length > 0 && collapse(transcript.title).startsWith(wanted)) {
      if (newestMatch === undefined || transcript.modified > newestMatch.modified) {
        newestMatch = transcript;
      }
    }
  }
  return newestMatch ?? newestWithReply ?? newest;
}

function parseRecords(jsonl: string): TranscriptRecord[] {
  const records: TranscriptRecord[] = [];
  for (const line of jsonl.split(/\r?\n/)) {
    if (line.trim().length === 0) {
      continue;
    }
    try {
      const value: unknown = JSON.parse(line);
      if (value !== null && typeof value === "object") {
        records.push(value as TranscriptRecord);
      }
    } catch {
      // A line still being written, or not JSON: skip it.
    }
  }
  return records;
}

/** The text of a real prompt, or undefined for tool results and command echoes. */
function promptText(content: unknown): string | undefined {
  if (typeof content === "string") {
    return isPrompt(content) ? content.trim() : undefined;
  }
  const texts = textBlocks(content);
  if (texts.length === 0) {
    return undefined;
  }
  const joined = texts.join("\n").trim();
  return isPrompt(joined) ? joined : undefined;
}

/** Slash-command echoes and command output are stored as user records wrapped in tags. */
function isPrompt(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return false;
  }
  return !/^<(command-name|command-message|command-args|local-command-stdout|local-command-stderr|system-reminder)>/.test(trimmed);
}

/** Claude's text blocks in order, plus non-empty thinking (progress update) blocks when included. */
function assistantBlocks(content: unknown, includeProgress: boolean): string[] {
  const texts: string[] = [];
  if (!Array.isArray(content)) {
    return texts;
  }
  for (const item of content) {
    const block = item as ContentBlock;
    if (block === null || typeof block !== "object") {
      continue;
    }
    let value: unknown;
    if (block.type === "text") {
      value = block.text;
    } else if (block.type === "thinking" && includeProgress && isNarration(block)) {
      value = block.thinking;
    }
    if (typeof value === "string" && value.trim().length > 0) {
      texts.push(value.trim());
    }
  }
  return texts;
}

function textBlocks(content: unknown): string[] {
  const texts: string[] = [];
  if (!Array.isArray(content)) {
    return texts;
  }
  for (const item of content) {
    const block = item as ContentBlock;
    if (block !== null && typeof block === "object" && block.type === "text" && typeof block.text === "string") {
      const text = block.text.trim();
      if (text.length > 0) {
        texts.push(text);
      }
    }
  }
  return texts;
}

function collapse(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/**
 * True for a thinking block Claude Code shows in the chat as a progress update. Mirrors Claude Code's own
 * check (VS Code extension 2.1.358): the base64 signature is protobuf; field 2 -> field 1 -> field 8 holds
 * the kind, and "narration" is the visible kind. Anything unreadable counts as hidden reasoning.
 */
export function isNarration(block: { thinking?: unknown; signature?: unknown }): boolean {
  if (typeof block.thinking !== "string" || block.thinking.trim().length === 0) {
    return false;
  }
  if (typeof block.signature !== "string" || block.signature.length === 0) {
    return false;
  }
  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(Buffer.from(block.signature, "base64"));
  } catch {
    return false;
  }
  const outer = protobufField(bytes, 2);
  const inner = outer === undefined ? undefined : protobufField(outer, 1);
  const kind = inner === undefined ? undefined : protobufField(inner, 8);
  if (kind === undefined) {
    return false;
  }
  return new TextDecoder("utf-8").decode(kind) === "narration";
}

/** The bytes of the last length-delimited field with this number, or undefined when absent or malformed. */
function protobufField(bytes: Uint8Array, fieldNumber: number): Uint8Array | undefined {
  let position = 0;
  let found: Uint8Array | undefined;
  while (position < bytes.length) {
    const key = readVarint(bytes, position);
    if (key === undefined) {
      return undefined;
    }
    position = key.next;
    const wireType = key.value % 8;
    const number = Math.floor(key.value / 8);
    if (wireType === 0) {
      const value = readVarint(bytes, position);
      if (value === undefined) {
        return undefined;
      }
      position = value.next;
    } else if (wireType === 1) {
      position += 8;
    } else if (wireType === 2) {
      const length = readVarint(bytes, position);
      if (length === undefined || length.value > bytes.length - length.next) {
        return undefined;
      }
      const end = length.next + length.value;
      if (number === fieldNumber) {
        found = bytes.subarray(length.next, end);
      }
      position = end;
    } else if (wireType === 5) {
      position += 4;
    } else {
      return undefined;
    }
    if (position > bytes.length) {
      return undefined;
    }
  }
  return found;
}

function readVarint(bytes: Uint8Array, start: number): { value: number; next: number } | undefined {
  let value = 0;
  let multiplier = 1;
  let position = start;
  while (position < bytes.length && position - start < 10) {
    const byte = bytes[position];
    value += (byte & 0x7f) * multiplier;
    position += 1;
    if ((byte & 0x80) === 0) {
      return { value, next: position };
    }
    multiplier *= 128;
  }
  return undefined;
}
