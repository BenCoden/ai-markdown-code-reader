import { speakDottedName, speakIdentifier } from "../Names";
import { findElementNames, parseXml } from "./XmlParser";
import type { XmlElement } from "./XmlParser";
import type { XmlOptions } from "./XmlOptions";
import { hideInMarkup } from "./XmlSecrets";

/** Up to this many names are all read; longer lists are cut to two and "2 more". */
const MAX_NAMES = 3;

interface NameCount {
  name: string;
  count: number;
}

/**
 * Summary level (requirements section 11): "Root Configuration, with 4 children: App Settings, Connection
 * Strings, and 2 more." Undefined when there is no element at all.
 */
export function speakXmlSummary(xml: string, options: XmlOptions): string | undefined {
  // In broken XML, a value can end up as a name.
  const roots = parseXml(hideInMarkup(xml));
  if (roots.length === 1) {
    return "XML code block. Root " + speakElement(roots[0], options) + ".";
  }
  const names = roots.length > 0 ? roots.map(nameOf) : findElementNames(xml);
  if (names.length === 0) {
    return undefined;
  }
  return "XML code block. " + countNames(names, "element", "elements", options) + ".";
}

/** `x:Name` -> "Name", or "x Name" with `xml.namespacePrefixes`. */
export function speakXmlName(name: string, options: XmlOptions): string {
  const colon = name.indexOf(":");
  const spoken = speakDottedName(name.slice(colon + 1), options.words);
  return options.namespacePrefixes === "read" && colon > 0 ? speakIdentifier(name.slice(0, colon), options.words) + " " + spoken : spoken;
}

function speakElement(element: XmlElement, options: XmlOptions): string {
  const name = speakXmlName(element.name, options);
  if (element.children.length > 0) {
    return name + ", with " + countNames(element.children.map(nameOf), "child", "children", options);
  }
  const attributes: string[] = [];
  for (const [attribute] of element.attributes) {
    if (attribute !== "xmlns" && !attribute.startsWith("xmlns:")) {
      attributes.push(attribute);
    }
  }
  if (attributes.length > 0) {
    return name + ", with " + countNames(attributes, "attribute", "attributes", options);
  }
  return name + ", with no children";
}

/** "3 children: Property Group, 2 Item Groups", or only "3 Item Groups" when all have the same name. */
function countNames(names: string[], one: string, many: string, options: XmlOptions): string {
  const list = listNames(names, options);
  if (names.length > 1 && new Set(names).size === 1) {
    return list;
  }
  return names.length + " " + (names.length === 1 ? one : many) + ": " + list;
}

/** Repeated names are read once with their count: "Property Group, 2 Item Groups". */
function listNames(names: string[], options: XmlOptions): string {
  const groups: NameCount[] = [];
  for (const name of names) {
    const known = groups.find(function hasName(group) {
      return group.name === name;
    });
    if (known === undefined) {
      groups.push({ name, count: 1 });
    } else {
      known.count++;
    }
  }
  const shown = groups.length > MAX_NAMES ? groups.slice(0, 2) : groups;
  const spoken: string[] = [];
  let rest = names.length;
  for (const group of shown) {
    const name = speakXmlName(group.name, options);
    spoken.push(group.count === 1 ? name : group.count + " " + pluralName(name));
    rest -= group.count;
  }
  return spoken.join(", ") + (rest > 0 ? ", and " + rest + " more" : "");
}

/** "Item Groups", "Addresses". Names that already are a plural stay: "Settings". */
export function pluralName(name: string): string {
  if (/(ss|x|sh|ch)$/i.test(name)) {
    return name + "es";
  }
  return name.endsWith("s") ? name : name + "s";
}

function nameOf(element: XmlElement): string {
  return element.name;
}
