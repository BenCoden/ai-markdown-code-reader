import { createHash } from "node:crypto";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import type { Root, RootContent, ListItem, List, Blockquote, Table, TableCell } from "mdast";
import type { BlockKind, BlockModel } from "./types";
import { detectLanguage } from "./LanguageDetector";

export interface ParsedDocument {
  tree: Root;
  blocks: BlockModel[];
}

/** Parses Markdown into an mdast tree plus a flat list of readable blocks. */
export function parseMarkdown(markdown: string): ParsedDocument {
  const tree = unified().use(remarkParse).use(remarkGfm).parse(markdown) as Root;
  const blocks: BlockModel[] = [];
  const seen = new Map<string, number>();

  for (const node of tree.children) {
    collectBlocks(node, markdown, blocks, seen);
  }

  return { tree, blocks };
}

function collectBlocks(
  node: RootContent,
  markdown: string,
  blocks: BlockModel[],
  seen: Map<string, number>
): void {
  switch (node.type) {
    case "heading":
      addBlock(node, "heading", markdown, blocks, seen, { depth: node.depth });
      return;
    case "paragraph":
      addBlock(node, "paragraph", markdown, blocks, seen, {});
      return;
    case "blockquote":
      if (containsTable(node)) {
        collectQuoteParts(node, markdown, blocks, seen);
        return;
      }
      addBlock(node, "blockquote", markdown, blocks, seen, {});
      return;
    case "table":
      collectTable(node, markdown, blocks, seen);
      return;
    case "list":
      collectListItems(node, markdown, blocks, seen);
      return;
    case "code": {
      const language = detectLanguage(node.lang ?? undefined, node.value);
      const fenceInfo = node.lang ?? undefined;
      addBlock(node, "code", markdown, blocks, seen, {
        language,
        fenceInfo,
        code: node.value,
        lineCount: node.value.length === 0 ? 0 : node.value.split("\n").length
      });
      return;
    }
    default:
      return;
  }
}

function containsTable(node: RootContent): boolean {
  return node.type === "table" || ("children" in node && node.children.some(containsTable));
}

/** A quote is one block. With a table in it, its parts are blocks, so that each row can be one. */
function collectQuoteParts(quote: Blockquote, markdown: string, blocks: BlockModel[], seen: Map<string, number>): void {
  const first = blocks.length;
  for (const child of quote.children) {
    collectBlocks(child, markdown, blocks, seen);
  }
  for (const block of blocks.slice(first)) {
    block.sourceText = block.sourceText.replace(/\n[ \t]*> ?/g, "\n");
  }
}

/**
 * The table's block is shown on its header, and each row with text in it is a block. The table's ID comes from its
 * header only, so a changed or new row doesn't lose your place in the table.
 */
function collectTable(table: Table, markdown: string, blocks: BlockModel[], seen: Map<string, number>): void {
  const [header, ...rows] = table.children;
  addBlock(table, "table", markdown, blocks, seen, { table }, header);
  for (const row of rows) {
    if (row.children.some(hasContent)) {
      addBlock(row, "tableRow", markdown, blocks, seen, { table, row });
    }
  }
}

function hasContent(cell: TableCell): boolean {
  return cell.children.length > 0;
}

function collectListItems(
  list: List,
  markdown: string,
  blocks: BlockModel[],
  seen: Map<string, number>
): void {
  for (const item of list.children) {
    addListItem(item, markdown, blocks, seen);
  }
}

/**
 * A list item is one block for its own text; nested lists and code inside it become their own blocks.
 * The ID goes on the <li> for the first paragraph, because tight lists drop the <p> wrapper when rendered.
 */
function addListItem(
  item: ListItem,
  markdown: string,
  blocks: BlockModel[],
  seen: Map<string, number>
): void {
  let first = true;
  for (const child of item.children) {
    if (child.type === "paragraph") {
      const target: RootContent = first ? item : child;
      addBlock(child, "listItem", markdown, blocks, seen, {}, target);
      first = false;
    } else {
      collectBlocks(child, markdown, blocks, seen);
    }
  }
}

function addBlock(
  node: RootContent,
  kind: BlockKind,
  markdown: string,
  blocks: BlockModel[],
  seen: Map<string, number>,
  extra: Partial<BlockModel>,
  idTarget?: RootContent
): void {
  const start = node.position?.start.offset ?? 0;
  const sourceText = textOf(node, markdown);
  const idText = kind === "table" ? textOf(idTarget ?? node, markdown) : sourceText;
  const baseId = blockHash(kind, idText);
  const occurrence = seen.get(baseId) ?? 0;
  seen.set(baseId, occurrence + 1);

  const block: BlockModel = {
    id: occurrence === 0 ? baseId : baseId + "-" + occurrence,
    kind,
    sourceText,
    sourceStart: start,
    ...extra
  };
  blocks.push(block);
  attachBlockId(idTarget ?? node, block.id);
}

function textOf(node: RootContent, markdown: string): string {
  return markdown.slice(node.position?.start.offset ?? 0, node.position?.end.offset ?? 0);
}

/** Stores the block ID on the mdast node so the HTML renderer can emit data-block-id. */
function attachBlockId(node: RootContent, id: string): void {
  const data = (node.data ?? {}) as Record<string, unknown>;
  const properties = (data.hProperties ?? {}) as Record<string, unknown>;
  properties["dataBlockId"] = id;
  data.hProperties = properties;
  node.data = data;
}

function blockHash(kind: BlockKind, sourceText: string): string {
  const normalized = sourceText.normalize("NFC").replace(/\s+/g, " ").trim();
  return "b" + createHash("sha256").update(kind + "|" + normalized).digest("hex").slice(0, 12);
}
