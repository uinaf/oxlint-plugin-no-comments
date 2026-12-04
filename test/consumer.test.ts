import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { expect, test } from "vite-plus/test";

interface Diagnostic {
  code: string;
  filename: string;
  labels: Array<{ span: { line: number } }>;
}

const root = fileURLToPath(new URL("..", import.meta.url));
const oxlint = fileURLToPath(new URL("../node_modules/.bin/oxlint", import.meta.url));

function lint(): Array<Diagnostic> {
  const result = spawnSync(
    oxlint,
    ["-c", "test/fixtures/consumer/.oxlintrc.json", "-f", "json", "test/fixtures/consumer"],
    { cwd: root, encoding: "utf8" },
  );

  expect(result.stderr).toBe("");
  const report: { diagnostics: Array<Diagnostic> } = JSON.parse(result.stdout);

  return report.diagnostics;
}

test("oxlint loads the published entry through jsPlugins and reports only banned comments", () => {
  const found = lint().map((diagnostic) => [
    diagnostic.filename,
    diagnostic.labels[0]?.span.line,
    diagnostic.code,
  ]);

  const banned = [1, 4, 6, 11, 12, 16, 18].map((line) => [
    "test/fixtures/consumer/banned.ts",
    line,
    "uinaf(no-comments)",
  ]);

  expect(found).toEqual(banned);
});

test("package.json declares no runtime dependencies", () => {
  const pkg: { dependencies?: Record<string, string> } = JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url), "utf8"),
  );

  expect(Object.keys(pkg.dependencies ?? {})).toStrictEqual([]);
});
