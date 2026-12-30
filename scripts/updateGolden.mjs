// Writes down how every sample in test/golden is read now. Review the changed .txt files before you commit them.
import { spawnSync } from "node:child_process";

process.env.UPDATE_GOLDEN = "1";
const result = spawnSync("npm", ["run", "test:unit", "--", "--grep", "Golden files"], { stdio: "inherit", shell: true });
process.exit(result.status ?? 1);
