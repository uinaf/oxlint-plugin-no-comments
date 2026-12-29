import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, onTestFinished, test } from "vite-plus/test";

interface Diagnostic {
  code: string;
  filename: string;
  labels: Array<{ span: { line: number } }>;
}

const root = fileURLToPath(new URL("..", import.meta.url));
const oxlint = fileURLToPath(new URL("../node_modules/.bin/oxlint", import.meta.url));

function lint(target = "test/fixtures/consumer"): Array<Diagnostic> {
  const result = spawnSync(
    oxlint,
    ["-c", "test/fixtures/consumer/.oxlintrc.json", "-f", "json", target],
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

test("the bundle includes the license for the Oxlint compatibility layer", () => {
  expect(readFileSync(join(root, "dist/licenses/oxlint-plugins/LICENSE"), "utf8")).toBe(
    readFileSync(join(root, "node_modules/@oxlint/plugins/LICENSE"), "utf8"),
  );
});

test("package.json declares no runtime dependencies", () => {
  const pkg: { dependencies?: Record<string, string> } = JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url), "utf8"),
  );

  expect(Object.keys(pkg.dependencies ?? {})).toStrictEqual([]);
});

test.each([
  {
    code: "export namespace Api { /** Hidden. */ interface Internal { /** Hidden. */ secret: string } }",
    output: "export namespace Api { interface Internal { secret: string } }",
    count: 2,
  },
  {
    code: "export declare namespace Api { /** Hidden. */ interface Options {} export {}; }",
    output: "export declare namespace Api { interface Options {} export {}; }",
    count: 1,
  },
])("private namespace declarations: $code", ({ code, output, count }) => {
  const dir = mkdtempSync(join(tmpdir(), "namespace-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "api.ts");
  writeFileSync(file, code);
  expect(lint(file).map((d) => d.code)).toEqual(Array(count).fill("uinaf(no-comments)"));

  const fixed = spawnSync(oxlint, ["-c", "test/fixtures/consumer/.oxlintrc.json", "--fix", file], {
    cwd: root,
    encoding: "utf8",
  });

  expect(fixed.status, fixed.stderr).toBe(0);
  expect(readFileSync(file, "utf8")).toBe(output);
});
