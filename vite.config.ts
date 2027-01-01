import uinaf, { env, ignorePatterns } from "@uinaf/oxlint-config/vite-plus";
import { defineConfig } from "vite-plus";

export default defineConfig({
  run: {
    tasks: {
      build: "vp pack",
      check: "vp check",
      test: { command: "vp test run", dependsOn: ["build"] },
      ready: { command: [], dependsOn: ["check", "test"] },
    },
  },

  test: {
    include: ["test/**/*.test.ts"],
    exclude: ["node_modules/**", "dist/**", "test/fixtures/**"],
  },

  pack: {
    entry: ["src/index.ts"],
    platform: "node",
    format: ["esm"],
    fixedExtension: false,
    dts: false,
    sourcemap: false,
    deps: { onlyBundle: ["@oxlint/plugins"] },
    copy: [{ from: "node_modules/@oxlint/plugins/LICENSE", to: "dist/licenses/oxlint-plugins" }],
  },

  fmt: {
    ignorePatterns: ["dist/**", "test/fixtures/**", "pnpm-lock.yaml"],
  },

  lint: {
    extends: [uinaf],
    env,
    ignorePatterns: [...ignorePatterns, "dist/**", "test/fixtures/**"],
    jsPlugins: [{ name: "uinaf-self", specifier: "./src/index.ts" }],
    rules: {
      "uinaf/no-comments": "off",
      "uinaf-self/no-comments": "error",
    },
    overrides: [
      {
        files: ["src/**", "test/no-comments.test.ts"],
        rules: { "vite-plus/prefer-vite-plus-imports": "off" },
      },
      {
        files: ["src/rules/no-comments.ts"],
        rules: {
          "anti-slop/no-runtime-typeof": "off",
          "anti-slop/no-unknown-parameters": "off",
        },
      },
      {
        files: ["test/no-comments.test.ts"],
        rules: {
          "anti-slop/no-runtime-typeof": "off",
          "anti-slop/no-unknown-parameters": "off",
          "quality/no-unknown-returns": "off",
          "quality/no-unsafe-dictionary-type": "off",
        },
      },
    ],
  },

  staged: {
    "*": "vp check --fix",
  },
});
