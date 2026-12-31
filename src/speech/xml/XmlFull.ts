import { speakCount } from "../Names";
import { HIDDEN, isPlainSetting } from "../Secrets";
import { hideInMarkup, hidesAttribute, hidesContent, hidesElements, isNamingElement } from "./XmlSecrets";
import { speakXmlText, speakXmlValue } from "./XmlText";
import { findElementNames, parseXmlContent } from "./XmlParser";
import type { XmlContent, XmlElement } from "./XmlParser";
import { pluralName, speakXmlName } from "./XmlSummary";
import type { XmlOptions } from "./XmlOptions";
import type { SourceSpan } from "../types";

/** This many elements with the same name in a row are announced first: "Three Items:". */
const MIN_GROUP = 3;

/**
 * Full level (requirements section 11): every element, attribute, text and comment in order.
 * Undefined when there is nothing to read.
 */
export function speakXmlFull(xml: string, options: XmlOptions): string | undefined {
  const sentences: string[] = [];
  const content = parseXmlContent(hideInMarkup(xml, options.marks), options.marks);
  const names = content.some(isElement) ? [] : findElementNames(xml);
  if (names.length > 0) {
    // Too broken for the parser, so what it took for text is really markup.
    return "XML code block. " + names.map(function speak(name) { return speakXmlName(name, options) + "."; }).join(" ");
  }
  try {
    speakContent(content, 1, SHOW_ALL, options, sentences);
  } catch (error) {
    if (error instanceof RangeError) {
      // Thousands of levels deep. The summary doesn't go that far down.
      return undefined;
    }
    throw error;
  }
  return sentences.length === 0 ? undefined : "XML code block. " + sentences.join(" ");
}

function isElement(item: XmlContent): boolean {
  return item.kind === "element";
}

/** What isn't read in an element such as `<Password>`: its own text, and the text of the elements in it. */
interface Hiding {
  text: boolean;
  elements: boolean;
}

const SHOW_ALL: Hiding = { text: false, elements: false };

function speakContent(content: XmlContent[], depth: number, hiding: Hiding, options: XmlOptions, sentences: string[]): void {
  let groupLeft = 0;
  for (let index = 0; index < content.length; index++) {
    const item = content[index];
    if (item.kind !== "element") {
      speakLoose(item, hiding.text, options, sentences);
      continue;
    }
    if (groupLeft === 0) {
      groupLeft = countSame(content, index);
      if (groupLeft >= MIN_GROUP && options.groupSiblings) {
        sentences.push(speakCount(groupLeft) + " " + pluralName(speakXmlName(item.element.name, options)) + ":");
      }
    }
    groupLeft--;
    speakElement(item.element, depth, hiding.elements, options, sentences);
    if (hasInside(item.element) && depth > 1 && index < content.length - 1 && groupLeft === 0) {
      sentences.push("After " + speakXmlName(item.element.name, options) + ".");
    }
  }
}

/** Elements with the same name from `start` on. Comments between them don't end the row, but text does. */
function countSame(content: XmlContent[], start: number): number {
  let name: string | undefined;
  let count = 0;
  for (let index = start; index < content.length; index++) {
    const item = content[index];
    if (item.kind === "comment") {
      continue;
    }
    if (item.kind !== "element" || (name !== undefined && item.element.name !== name)) {
      break;
    }
    name = item.element.name;
    count++;
  }
  return count;
}

/**
 * "Order, with id 5:" then what is in it, "Name: Owner A.", or "Empty Order." An element inside another one that has
 * elements of its own starts with "Inside", so it is clear what the next ones belong to.
 */
function speakElement(element: XmlElement, depth: number, isParentSecret: boolean, options: XmlOptions, sentences: string[]): void {
  const name = mark(speakXmlName(element.name, options), element.nameSpan, options);
  const isInherited = isParentSecret && !isNamingElement(element);
  const isSecret = isInherited || hidesContent(element);
  const attributes = speakAttributes(element, isSecret, options);
  const head = name + (attributes.length === 0 ? "" : ", with " + joinAnd(attributes));
  if (element.content.length === 0) {
    sentences.push(attributes.length === 0 ? "Empty " + name + "." : endSentence(head));
    return;
  }
  const only = element.content[0];
  if (element.content.length === 1 && only.kind === "text") {
    sentences.push(endSentence(head + ": " + mark(speakValue(only.text, isSecret, options), only.span, options)));
    return;
  }
  sentences.push((depth > 1 && hasInside(element) ? "Inside " : "") + head + ":");
  speakContent(element.content, depth + 1, { text: isSecret, elements: isInherited || hidesElements(element) }, options, sentences);
}

function hasInside(element: XmlElement): boolean {
  return element.children.length > 0;
}

/** "id 5", "Include Newtonsoft Json". Namespaces only say where names come from. */
function speakAttributes(element: XmlElement, isSecret: boolean, options: XmlOptions): string[] {
  const spoken: string[] = [];
  for (const [name, value] of element.attributes) {
    if (name !== "xmlns" && !name.startsWith("xmlns:")) {
      const spans = element.attributeSpans?.get(name);
      const spokenValue = speakValue(value, hidesAttribute(element, name, isSecret), options) || "empty";
      spoken.push(mark(speakXmlName(name, options), spans?.name, options) + " " + mark(spokenValue, spans?.value, options));
    }
  }
  return spoken;
}

function speakLoose({ kind, text, span }: Exclude<XmlContent, { kind: "element" }>, isSecret: boolean, options: XmlOptions, sentences: string[]): void {
  if (kind === "comment" && /<\/?[A-Za-z][^<>]*>/.test(text)) {
    sentences.push("Commented-out code.");
    return;
  }
  const spoken = kind === "comment" ? speakXmlText(text, options.words) : speakValue(text, isSecret, options);
  if (spoken.length > 0) {
    sentences.push((kind === "comment" ? "Note: " : kind === "cdata" ? "Raw text: " : "") + endSentence(mark(spoken, span, options)));
  }
}

function speakValue(text: string, isSecret: boolean, options: XmlOptions): string {
  return isSecret && !isPlainSetting(text) ? HIDDEN : speakXmlValue(text, options.words);
}

function mark(spoken: string, span: SourceSpan | undefined, options: XmlOptions): string {
  return options.marks === undefined || span === undefined ? spoken : options.marks.add(spoken, span.start, span.end);
}

function joinAnd(parts: string[]): string {
  return parts.length < 2 ? parts.join("") : parts.slice(0, -1).join(", ") + " and " + parts[parts.length - 1];
}

function endSentence(text: string): string {
  const trimmed = text.replace(/[\s:;,]+$/, "");
  return /[.!?]$/.test(trimmed) ? trimmed : trimmed + ".";
}
