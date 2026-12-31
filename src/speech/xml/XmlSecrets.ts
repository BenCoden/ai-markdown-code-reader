import { HIDDEN, hidePairs, isPlainSetting, isSecretName } from "../Secrets";
import type { SourceMarks } from "../SourceMarks";
import type { XmlElement } from "./XmlParser";

/** Attributes that give an element its name: `<add key="ApiKey" value="x"/>`, `<Setter Property="Password" ...>`. */
const NAMING = /^(?:.*:)?(?:key|name|property|id|setting|variable)$/i;

const VALUE = /^(?:.*:)?(?:value|default|fixed|data|content|defaultvalue)$/i;

/** `<ApiKey>`-like elements of a schema and `<param>` in documentation have a description in them, not a value. */
const DESCRIBED = /^(?:(?:xs|xsd):.*|param|typeparam)$/;

const NAMING_ELEMENT = /^(?:.*[:_-])?(?:key|name)$/i;

/** The parser can lose track in broken XML, so the plain cases are hidden before it runs. */
export function hideInMarkup(xml: string, marks?: SourceMarks): string {
  const values = /(?<![\w:.-])([\w:.-]{1,80})(\s*=\s*)(?:"([^"<]*)"|'([^'<]*)')/g;
  const texts = /<([\w:.-]+)>([^<]+)/g;

  function hideValue(found: string, name: string, sign: string, double: string | undefined, single: string | undefined): string {
    return isSecretTag(name) && !isPlainSetting(double ?? single ?? "") ? name + sign + "\"" + HIDDEN + "\"" : found;
  }
  function hideText(found: string, name: string, text: string): string {
    return isSecretTag(name) && !DESCRIBED.test(name) && !isPlainSetting(text) ? "<" + name + ">" + HIDDEN : found;
  }

  if (marks === undefined) {
    return hidePairs(xml).replace(values, hideValue).replace(texts, hideText);
  }
  return marks.replace(marks.replace(hidePairs(xml, marks), values, hideValue), texts, hideText);
}

/** True when the text in an element is a secret: `<Password>x</Password>`, `<data name="ApiKey"><value>x</value></data>`. */
export function hidesContent(element: XmlElement): boolean {
  if (DESCRIBED.test(element.name)) {
    return false;
  }
  return isSecretTag(element.name) || isNamedSecret(element);
}

/** True when that is so for the elements in it too. `<SecurityToken>` only describes a token; `<Secrets>` is a list of them. */
export function hidesElements(element: XmlElement): boolean {
  return hidesContent(element) && (isNamedSecret(element) || /(?:secret|password|key|credential)s$/i.test(element.name) || element.children.some(isValueElement));
}

function isNamedSecret(element: XmlElement): boolean {
  return hasSecretName(element) || element.children.some(isNamingElement);
}

/** True when an attribute's value is a secret. `isSecret`: the element is one, or is inside one. */
export function hidesAttribute(element: XmlElement, name: string, isSecret: boolean): boolean {
  return isSecretTag(name) || (VALUE.test(name) && (isSecret || hasSecretName(element)));
}

/** Without the namespace prefix, which only says where a name comes from. */
function isSecretTag(name: string): boolean {
  return isSecretName(name.slice(name.indexOf(":") + 1));
}

/** `<key>ApiKey</key>` next to the `<value>`. */
export function isNamingElement(element: XmlElement): boolean {
  const only = element.content[0];
  return element.content.length === 1 && only.kind === "text" && NAMING_ELEMENT.test(element.name) && isSecretName(only.text);
}

function isValueElement(element: XmlElement): boolean {
  return VALUE.test(element.name);
}

function hasSecretName(element: XmlElement): boolean {
  for (const [name, value] of element.attributes) {
    if (NAMING.test(name) && isSecretName(value)) {
      return true;
    }
  }
  return false;
}
