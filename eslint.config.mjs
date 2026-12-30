import eslint from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist/", "out/", ".vscode-test/", "**/*.mjs"] },
  eslint.configs.recommended,
  tseslint.configs.recommended,
  {
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      // A promise nobody waits for hides its error. Write `void` in front when that is on purpose.
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
      "eqeqeq": "error",
      // Named functions are preferred over arrow functions here, so `const self = this` is needed.
      "@typescript-eslint/no-this-alias": "off",
      // Characters that XML does not allow are removed on purpose.
      "no-control-regex": "off",
      // tsc reports these.
      "@typescript-eslint/no-unused-vars": "off"
    }
  }
);
