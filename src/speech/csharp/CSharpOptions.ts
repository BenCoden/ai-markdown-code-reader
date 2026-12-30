import { speakIdentifier } from "../Names";

/** The `readAloud.csharp.*` settings. */
export interface CSharpSettings {
  /** Read `public`, `private`, `protected` and `internal`. */
  readAccessModifiers: boolean;
  attributes: "name" | "full" | "skip";
  /** When "After the if." is said. "nested" leaves it out after an `if` that only leaves the method or loop. */
  blockEndMarkers: "none" | "nested" | "always";
  /** Read the "Async" at the end of names. */
  readAsyncSuffix: boolean;
}

/** What every C# speaker needs: the settings and the pronunciation list. */
export interface CSharpOptions extends CSharpSettings {
  words: Record<string, string>;
}

export const DEFAULT_CSHARP_SETTINGS: CSharpSettings = { readAccessModifiers: false, attributes: "name", blockEndMarkers: "nested", readAsyncSuffix: true };

/** Speaks a name from the code: `GetByIdAsync` -> "Get By I D Async". */
export function speakName(name: string, options: CSharpOptions): string {
  return speakIdentifier(options.readAsyncSuffix ? name : name.replace(/(?<=\w)Async$/, ""), options.words);
}
