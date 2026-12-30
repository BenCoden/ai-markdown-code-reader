import { defineConfig } from "@vscode/test-cli";
import { cpSync, mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Its own folder, so there is no audio or setting from an earlier run.
const folder = realpathSync.native(mkdtempSync(join(tmpdir(), "mra-vscode-")));
const workspace = join(folder, "workspace");
const userData = join(folder, "user");
cpSync("test/fixture", workspace, { recursive: true });

export default defineConfig({
  files: "out/test/integration/**/*.test.js",
  workspaceFolder: workspace,
  launchArgs: ["--disable-extensions", "--user-data-dir=" + userData],
  env: { READ_ALOUD_TEST_USER_DATA: userData },
  mocha: { ui: "bdd", timeout: 60000 }
});
