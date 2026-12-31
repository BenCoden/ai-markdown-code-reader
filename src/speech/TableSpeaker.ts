import type { Table, TableCell, TableRow } from "mdast";
import type { CodeSpeaker } from "./ProseSpeaker";
import { endSentence, plural, speakInline, tidy, writtenText } from "./ProseSpeaker";
import { HIDDEN, isPlainSetting, isSecretName } from "./Secrets";

/** `announce` reads the size of the table only. */
export type TableReading = "labels" | "values" | "announce";

/** Columns about a setting. The cells in the other columns can be its value. */
const ABOUT_COLUMN = /\b(?:description|desc|type|kind|required|notes?|comments?|meaning|purpose|what|why|when|where|how|used|usage|status|owner|rules?)\b/i;

/** "Table, 4 rows, 3 columns. Columns: Setting, Default, Description." The header isn't counted as a row (E4-4). */
export function speakTable(table: Table, reading: TableReading, pronunciation: Record<string, string>, speakCode: CodeSpeaker): string {
  const header = table.children[0];
  const size = "Table, " + plural(table.children.length - 1, "row") + ", " + plural(header.children.length, "column") + ".";
  if (reading === "announce") {
    return size;
  }
  const names: string[] = [];
  for (let column = 0; column < header.children.length; column++) {
    const name = speakLabel(table, column, pronunciation, speakCode);
    if (name.length > 0) {
      names.push(name);
    }
  }
  return names.length === 0 ? size : size + " " + (names.length === 1 ? "Column: " : "Columns: ") + endSentence(names.join(", "));
}

/** "Setting: speed. Default: 1." Empty when there is nothing to read. Cells without a column aren't shown, so they aren't read. */
export function speakTableRow(table: Table, row: TableRow, reading: TableReading, pronunciation: Record<string, string>, speakCode: CodeSpeaker): string {
  const parts: string[] = [];
  for (let column = 0; reading !== "announce" && column < table.children[0].children.length; column++) {
    const text = speakCell(table, row, column, pronunciation, speakCode);
    if (text.length === 0) {
      continue;
    }
    const label = reading === "labels" ? speakLabel(table, column, pronunciation, speakCode) : "";
    parts.push((label.length === 0 ? "" : label + (/[!?]$/.test(label) ? " " : ": ")) + endSentence(text));
  }
  return parts.join(" ");
}

function speakLabel(table: Table, column: number, pronunciation: Record<string, string>, speakCode: CodeSpeaker): string {
  return speakCell(table, table.children[0], column, pronunciation, speakCode).replace(/[\s.,:;]+$/, "");
}

/** Empty for a cell that is missing, empty or only a dash. */
function speakCell(table: Table, row: TableRow, column: number, pronunciation: Record<string, string>, speakCode: CodeSpeaker): string {
  const cell = row.children.at(column);
  if (cell === undefined) {
    return "";
  }
  if (isSecretValue(table, row, column)) {
    return HIDDEN;
  }
  const text = tidy(speakInline(cell.children, pronunciation, speakCode));
  return /^[-–—]+$/.test(text) ? "" : text;
}

/** A value under the name of a secret, or in the same row after one. */
function isSecretValue(table: Table, row: TableRow, column: number): boolean {
  const value = textOf(row.children[column]);
  if (isPlainSetting(value) || /^(?:[-–—]+|yes|no|required|optional)$/i.test(value)) {
    return false;
  }
  const header = table.children[0];
  // Without a header, the first row can have the names.
  const names = header.children.some(hasText) ? header : table.children[1];
  if (row !== names && namesSecret(names.children.at(column), value)) {
    return true;
  }
  for (const cell of row.children.slice(0, column)) {
    if (namesSecret(cell, value)) {
      // A header after "Password" is most often the next column, and "string" under "Type" is no password.
      return row === header ? /[\d!@#$%^&*+=]/.test(value)
        : !ABOUT_COLUMN.test(textOf(header.children.at(column))) || /^(?=.*[\d!@#$%^&*+=])\S+$/.test(value);
    }
  }
  return false;
}

/** A short text with a secret name in it. "Tokens: 1200" is a count. */
function namesSecret(cell: TableCell | undefined, value: string): boolean {
  const name = textOf(cell);
  const isCount = /\btokens?$/i.test(name) && /^[~\d.,\s]+[km%]?$/i.test(value);
  return name.split(/\s+/).length <= 5 && isSecretName(name) && !isCount;
}

function hasText(cell: TableCell): boolean {
  return textOf(cell).length > 0;
}

function textOf(cell: TableCell | undefined): string {
  return cell === undefined ? "" : cell.children.map(writtenText).join("").trim();
}
