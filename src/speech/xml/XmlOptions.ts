import type { SourceMarks } from "../SourceMarks";

/** The `readAloud.xml.*` settings. */
export interface XmlSettings {
  /** "drop" reads `x:Name` as "Name", "read" as "x Name". */
  namespacePrefixes: "drop" | "read";
  /** Announce three or more elements with the same name in a row: "Three Items:". */
  groupSiblings: boolean;
}

/** What every XML speaker needs: the settings and the pronunciation list. */
export interface XmlOptions extends XmlSettings {
  words: Record<string, string>;
  /** Set to find out which token each word comes from. */
  marks?: SourceMarks;
}

export const DEFAULT_XML_SETTINGS: XmlSettings = { namespacePrefixes: "drop", groupSiblings: true };
