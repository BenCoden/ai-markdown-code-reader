import * as vscode from "vscode";
import type { BudgetLimits } from "../tts/BudgetGuard";
import { mergePronunciation } from "../speech/Pronunciation";
import { DEFAULT_CSHARP_SETTINGS } from "../speech/csharp/CSharpOptions";
import type { TableReading } from "../speech/TableSpeaker";
import type { CSharpSettings } from "../speech/csharp/CSharpOptions";
import { DEFAULT_XML_SETTINGS } from "../speech/xml/XmlOptions";
import type { XmlSettings } from "../speech/xml/XmlOptions";

const SECTION = "readAloud";
const ELEVENLABS_KEY = "readAloud.elevenLabsKey";

export interface ReadAloudSettings {
  edgeVoice: string;
  elevenLabsVoiceId: string;
  elevenLabsModelId: string;
  elevenLabsAfterBlock: "stop" | "continueFree";
  elevenLabsReadAhead: number;
  elevenLabsReadCode: boolean;
  budget: BudgetLimits;
  speed: number;
  autoOpenReader: boolean;
  collapseToolbar: boolean;
  claudeReadProgressUpdates: boolean;
  codeDefaultLevel: "skip" | "summary" | "signatures" | "full";
  codeOtherLanguages: "announce" | "silent";
  tables: TableReading;
  csharp: CSharpSettings;
  xml: XmlSettings;
  pronunciation: Record<string, string>;
  cacheMaxSizeMB: number;
}

/** Typed access to configuration plus the ElevenLabs key in SecretStorage. The key is never put in settings.json. */
export class SettingsStore {
  private pronunciationSource = "";
  private pronunciationMerged: Record<string, string> = {};

  constructor(private readonly secrets: vscode.SecretStorage) {}

  /** The user's `readAloud.pronunciation` value exactly as configured, without the built-in list. */
  readUserPronunciation(): Record<string, string> {
    return vscode.workspace.getConfiguration(SECTION).get("pronunciation", {});
  }

  /** Built-in list plus the user's entries. The merged object is reused until the setting changes. */
  private pronunciation(user: Record<string, string>): Record<string, string> {
    const source = JSON.stringify(user);
    if (source !== this.pronunciationSource || Object.keys(this.pronunciationMerged).length === 0) {
      this.pronunciationSource = source;
      this.pronunciationMerged = mergePronunciation(user);
    }
    return this.pronunciationMerged;
  }

  read(): ReadAloudSettings {
    const c = vscode.workspace.getConfiguration(SECTION);
    return {
      edgeVoice: c.get("edge.voice", "en-US-AndrewNeural"),
      elevenLabsVoiceId: c.get("elevenLabs.voiceId", ""),
      elevenLabsModelId: c.get("elevenLabs.modelId", ""),
      elevenLabsAfterBlock: c.get("elevenLabs.afterBlock", "continueFree"),
      elevenLabsReadAhead: c.get("elevenLabs.readAhead", 0),
      elevenLabsReadCode: c.get("elevenLabs.readCode", false),
      budget: {
        confirmThreshold: c.get("elevenLabs.confirmThreshold", 1500),
        perRequestCap: c.get("elevenLabs.perRequestCap", 5000),
        dailyBudget: c.get("elevenLabs.dailyBudget", 10000),
        monthlyBudget: c.get("elevenLabs.monthlyBudget", 30000)
      },
      speed: c.get("speed", 1),
      autoOpenReader: c.get("autoOpenReader", false),
      collapseToolbar: c.get("collapseToolbar", true),
      claudeReadProgressUpdates: c.get("claude.readProgressUpdates", true),
      codeDefaultLevel: c.get("code.defaultLevel", "summary"),
      codeOtherLanguages: c.get("code.otherLanguages", "announce"),
      tables: c.get("tables", "labels"),
      csharp: {
        readAccessModifiers: c.get("csharp.readAccessModifiers", DEFAULT_CSHARP_SETTINGS.readAccessModifiers),
        attributes: c.get("csharp.attributes", DEFAULT_CSHARP_SETTINGS.attributes),
        blockEndMarkers: c.get("csharp.blockEndMarkers", DEFAULT_CSHARP_SETTINGS.blockEndMarkers),
        readAsyncSuffix: c.get("csharp.readAsyncSuffix", DEFAULT_CSHARP_SETTINGS.readAsyncSuffix)
      },
      xml: {
        namespacePrefixes: c.get("xml.namespacePrefixes", DEFAULT_XML_SETTINGS.namespacePrefixes),
        groupSiblings: c.get("xml.groupSiblings", DEFAULT_XML_SETTINGS.groupSiblings)
      },
      pronunciation: this.pronunciation(c.get("pronunciation", {})),
      cacheMaxSizeMB: c.get("cache.maxSizeMB", 500)
    };
  }

  /** Writes one setting at user (global) scope. `key` is relative to "readAloud", e.g. "edge.voice". */
  async update(key: string, value: unknown): Promise<void> {
    await vscode.workspace.getConfiguration(SECTION).update(key, value, vscode.ConfigurationTarget.Global);
  }

  async hasElevenLabsKey(): Promise<boolean> {
    const key = await this.secrets.get(ELEVENLABS_KEY);
    return key !== undefined && key.length > 0;
  }

  async getElevenLabsKey(): Promise<string | undefined> {
    return this.secrets.get(ELEVENLABS_KEY);
  }

  async setElevenLabsKey(value: string): Promise<void> {
    if (value.trim().length === 0) {
      await this.secrets.delete(ELEVENLABS_KEY);
      return;
    }
    await this.secrets.store(ELEVENLABS_KEY, value.trim());
  }
}
