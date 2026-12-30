import { createHash, randomUUID } from "node:crypto";
import WebSocket from "ws";
import type { RawData } from "ws";
import type { EdgeWordBoundary } from "./edgeTimings";
import { escapeXml, parseEdgeMetadataChunk } from "./edgeTimings";

export interface EdgeAudio {
  audio: Uint8Array;
  boundaries: EdgeWordBoundary[];
}

/** One entry of the service's voice list. */
export interface EdgeVoice {
  ShortName: string;
  Locale: string;
  Gender: string;
  DisplayName?: string;
  LocalName?: string;
  LocaleName?: string;
}

export interface EdgeRequest {
  text: string;
  voiceId: string;
  outputFormat: string;
  /** How long the service may stay quiet. A long text takes longer than this in total. */
  timeoutMs: number;
}

const SERVICE_URL = "wss://api.msedgeservices.com/tts/cognitiveservices/websocket/v1";
const VOICES_URL = "https://api.msedgeservices.com/tts/cognitiveservices/voices/list";

/** The public key Edge itself sends. It isn't a secret and isn't tied to a user. */
const EDGE_KEY = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
const EDGE_VERSION = "143.0.3650.96";
const EDGE_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0",
  Origin: "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold"
};

const HEADER_END = "\r\n\r\n";
const SECONDS_FROM_1601_TO_1970 = 11644473600;
const TOKEN_SECONDS = 300;

/** The service can't be reached, or stays quiet. */
export class EdgeUnreachableError extends Error {
  constructor(readonly isTimeout: boolean, reason: string) {
    super(reason);
  }
}

/** Talks to the read-aloud service that Microsoft Edge uses. Each request opens its own connection. */
export class EdgeConnection {
  /** How far this computer's clock is behind the service. The access token depends on the time. */
  private clockOffsetMs = 0;

  constructor(private readonly serviceUrl: string = SERVICE_URL) {}

  async listVoices(timeoutMs: number): Promise<EdgeVoice[]> {
    const response = await fetch(VOICES_URL + "?" + this.accessQuery(), { headers: EDGE_HEADERS, signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) {
      this.adjustClock(response.headers.get("date"));
      throw new Error("Edge refused the voice list (" + response.status + ").");
    }
    return (await response.json()) as EdgeVoice[];
  }

  synthesize(request: EdgeRequest, cancel: AbortSignal): Promise<EdgeAudio> {
    const self = this;
    return new Promise(function start(resolve, reject) {
      const requestId = randomUUID().replaceAll("-", "");
      const socket = new WebSocket(self.serviceUrl + "?" + self.accessQuery() + "&ConnectionId=" + requestId, { headers: EDGE_HEADERS });
      const audio: Buffer[] = [];
      const boundaries: EdgeWordBoundary[] = [];
      const timer = setTimeout(onTimeout, request.timeoutMs);
      cancel.addEventListener("abort", onCancel);

      function stop(): void {
        clearTimeout(timer);
        cancel.removeEventListener("abort", onCancel);
        socket.terminate();
      }

      function fail(error: Error): void {
        stop();
        reject(error);
      }

      function onTimeout(): void {
        fail(new EdgeUnreachableError(true, "No answer within " + request.timeoutMs / 1000 + " seconds."));
      }

      function onCancel(): void {
        fail(new Error("Cancelled"));
      }

      socket.on("open", function sendRequest() {
        socket.send(configMessage(request.outputFormat));
        socket.send(textMessage(requestId, request.text, request.voiceId));
      });

      socket.on("message", function receive(data: RawData, isBinary: boolean) {
        timer.refresh();
        const message = data as Buffer;
        if (isBinary) {
          const part = audioOf(message);
          if (part === undefined) {
            fail(new Error("Edge sent audio that can't be read."));
          } else {
            audio.push(part);
          }
          return;
        }
        const text = message.toString("utf8");
        const headerEnd = text.indexOf(HEADER_END);
        const path = /^Path:\s*(\S+)/im.exec(text.slice(0, headerEnd))?.[1];
        if (path === "audio.metadata") {
          boundaries.push(...parseEdgeMetadataChunk(text.slice(headerEnd + HEADER_END.length)));
        } else if (path === "turn.end") {
          stop();
          resolve({ audio: new Uint8Array(Buffer.concat(audio)), boundaries });
        }
      });

      socket.on("unexpected-response", function onRefused(_request, response) {
        self.adjustClock(response.headers.date ?? null);
        fail(new Error("Edge refused the connection (" + response.statusCode + ")."));
      });
      socket.on("error", function onError(error) {
        fail(new EdgeUnreachableError(false, error.message));
      });
      // Without "turn.end" the audio is cut off. After `stop` this has no effect.
      socket.on("close", function onClose() {
        fail(new Error("Edge closed the connection early."));
      });
    });
  }

  private accessQuery(): string {
    return "Ocp-Apim-Subscription-Key=" + EDGE_KEY + "&Sec-MS-GEC=" + accessToken(Date.now() + this.clockOffsetMs) + "&Sec-MS-GEC-Version=1-" + EDGE_VERSION;
  }

  /** A wrong clock gives a token that is refused, so the next attempt uses the service's time. */
  private adjustClock(date: string | null): void {
    const serverTime = date === null ? NaN : Date.parse(date);
    if (Number.isFinite(serverTime)) {
      this.clockOffsetMs = serverTime - Date.now();
    }
  }
}

/** A hash of the key and the time, in 100-ns ticks since 1601 and rounded down to 5 minutes. */
export function accessToken(nowMs: number): string {
  const seconds = Math.floor(nowMs / 1000) + SECONDS_FROM_1601_TO_1970;
  const rounded = seconds - (seconds % TOKEN_SECONDS);
  return createHash("sha256").update(rounded + "0000000" + EDGE_KEY).digest("hex").toUpperCase();
}

function configMessage(outputFormat: string): string {
  const config = {
    context: { synthesis: { audio: { metadataoptions: { sentenceBoundaryEnabled: "false", wordBoundaryEnabled: "true" }, outputFormat } } }
  };
  return "Content-Type:application/json; charset=utf-8\r\nPath:speech.config" + HEADER_END + JSON.stringify(config);
}

function textMessage(requestId: string, text: string, voiceId: string): string {
  const locale = voiceId.split("-").slice(0, 2).join("-");
  const ssml =
    "<speak version=\"1.0\" xmlns=\"http://www.w3.org/2001/10/synthesis\" xml:lang=\"" + escapeXml(locale) + "\">" +
    "<voice name=\"" + escapeXml(voiceId) + "\">" + escapeXml(removeControlCharacters(text)) + "</voice></speak>";
  return "X-RequestId:" + requestId + "\r\nContent-Type:application/ssml+xml\r\nPath:ssml" + HEADER_END + ssml;
}

/** The service refuses text with characters that XML doesn't allow. */
function removeControlCharacters(text: string): string {
  return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, " ");
}

/** Audio messages start with the length of their header in two bytes, then the header, then the audio. */
function audioOf(message: Buffer): Buffer | undefined {
  const start = message.length < 2 ? Infinity : 2 + message.readUInt16BE(0);
  return start > message.length ? undefined : message.subarray(start);
}
