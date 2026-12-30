// Build script: one bundle for the extension host, one per webview, and optional unit-test bundles.
import * as esbuild from "esbuild";
import { globSync } from "glob";
import { copyFileSync, mkdirSync, rmSync } from "node:fs";
import { writeNotices } from "./notices.mjs";

const args = new Set(process.argv.slice(2));
const production = args.has("--production");
const watch = args.has("--watch");
const tests = args.has("--tests");

const shared = {
  bundle: true,
  minify: production,
  sourcemap: !production,
  metafile: true,
  logLevel: "info"
};

// Its ES module build needs import.meta, which a CommonJS bundle doesn't have.
const nodeAlias = { "web-tree-sitter": "./node_modules/web-tree-sitter/web-tree-sitter.cjs" };

const builds = [
  {
    ...shared,
    entryPoints: ["src/extension.ts"],
    outfile: "dist/extension.js",
    platform: "node",
    format: "cjs",
    target: "node20",
    alias: nodeAlias,
    external: ["vscode"]
  },
  {
    ...shared,
    entryPoints: {
      "reader/main": "webview/reader/main.ts",
      "settings/main": "webview/settings/main.ts"
    },
    outdir: "dist/webview",
    platform: "browser",
    format: "iife",
    target: "chrome120",
    loader: { ".css": "css" }
  }
];

if (tests) {
  builds.push({
    ...shared,
    entryPoints: globSync("test/{unit,integration}/**/*.test.ts"),
    outdir: "out/test",
    outbase: "test",
    platform: "node",
    format: "cjs",
    target: "node20",
    alias: nodeAlias,
    external: ["vscode", "mocha"]
  });
}

/** The C# parser loads these at run time. */
function copyParserFiles() {
  mkdirSync("dist", { recursive: true });
  copyFileSync("node_modules/web-tree-sitter/web-tree-sitter.wasm", "dist/web-tree-sitter.wasm");
  copyFileSync("node_modules/tree-sitter-c-sharp/tree-sitter-c_sharp.wasm", "dist/tree-sitter-c_sharp.wasm");
}

async function run() {
  if (production) {
    rmSync("dist", { recursive: true, force: true });
  }
  copyParserFiles();
  if (watch) {
    for (const options of builds) {
      const context = await esbuild.context(options);
      await context.watch();
    }
    return;
  }
  const bundledFiles = [];
  for (const options of builds) {
    const result = await esbuild.build(options);
    bundledFiles.push(...Object.keys(result.metafile.inputs));
  }
  if (production) {
    writeNotices("THIRD-PARTY-NOTICES.txt", bundledFiles, ["tree-sitter-c-sharp"]);
  }
}

run().catch(function onError(error) {
  console.error(error);
  process.exit(1);
});
