// Writes the license texts of the libraries that ship inside the package. Their licenses ask for this.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import * as path from "node:path";

/** Licenses that fit an MIT extension. A library with another one stops the build, also in CI. */
const ALLOWED_LICENSES = new Set(["MIT", "ISC", "BSD-2-Clause", "BSD-3-Clause", "Apache-2.0"]);

/**
 * `bundledFiles` are the source files esbuild put in the bundles; `extraPackages` ship as separate files.
 * Stops the build when a package has no license text, so none is left out unnoticed.
 */
export function writeNotices(outputFile, bundledFiles, extraPackages) {
  const folders = new Set();
  for (const file of bundledFiles) {
    const folder = packageFolder(file);
    if (folder !== undefined) {
      folders.add(folder);
    }
  }
  for (const name of extraPackages) {
    folders.add("node_modules/" + name);
  }

  const sections = new Map();
  for (const folder of folders) {
    const manifest = JSON.parse(readFileSync(path.join(folder, "package.json"), "utf8"));
    const title = manifest.name + " " + manifest.version + " (" + manifest.license + ")";
    if (!ALLOWED_LICENSES.has(manifest.license)) {
      throw new Error(title + " can't be included: its license isn't on the allowed list in notices.mjs.");
    }
    sections.set(title, title + "\n\n" + licenseText(folder, manifest.name, title));
  }
  const intro = "AI Markdown & Code Reader includes these libraries. Each one is used under its own license, shown below.\n";
  const titles = Array.from(sections.keys()).sort();
  let text = intro;
  for (const title of titles) {
    text += "\n" + "-".repeat(80) + "\n\n" + sections.get(title) + "\n";
  }
  writeFileSync(outputFile, text);
}

/** "node_modules/a/node_modules/@b/c/index.js" -> "node_modules/a/node_modules/@b/c" */
function packageFolder(file) {
  const match = /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(file.replaceAll("\\", "/"));
  return match === null ? undefined : match[1];
}

/** From the package, or from the licenses folder for a package that leaves its license out. */
function licenseText(folder, name, title) {
  for (const file of readdirSync(folder)) {
    if (/^(licen[sc]e|copying)(\.|-|$)/i.test(file)) {
      return readLicense(path.join(folder, file));
    }
  }
  const copy = path.join("licenses", name.replace("/", "-") + ".txt");
  if (existsSync(copy)) {
    return readLicense(copy);
  }
  throw new Error("No license text found for " + title + ". Add it as " + copy + ".");
}

function readLicense(file) {
  return readFileSync(file, "utf8").replaceAll("\r\n", "\n").trim();
}
