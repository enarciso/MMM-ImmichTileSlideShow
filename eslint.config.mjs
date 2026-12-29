import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import globals from "globals";

export default defineConfig([
  js.configs.recommended,
  {
    files: ["**/*.js"],
    languageOptions: { sourceType: "commonjs", globals: globals.node },
    rules: {
      eqeqeq: ["error", "smart"],
      "no-empty": ["error", { allowEmptyCatch: true }],
      "no-unused-vars": ["error", { caughtErrors: "none", argsIgnorePattern: "^_" }],
      "no-var": "error",
      "prefer-const": "error"
    }
  },
  {
    files: ["MMM-ImmichTileSlideShow.js", "configSchema.js"],
    languageOptions: {
      sourceType: "script",
      globals: { ...globals.browser, Log: "readonly", Module: "readonly", config: "readonly", module: "writable" }
    }
  },
  // A list of separate config blocks to copy from, not a program.
  { ignores: ["examples/"] }
]);
