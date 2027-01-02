![oxlint-plugin-no-comments — Oxlint rule that bans code comments.](https://uinaf.dev/og/banner/oxlint-plugin-no-comments.png)

# uinaf/oxlint-plugin-no-comments

An Oxlint rule that bans code comments. Names, types, and tests carry intent;
the commit message carries the why.

```ts
// Parse the id before saving.         ✗ uinaf/no-comments
const id = parse(raw);

// SAFETY: parse() checked the brand.  ✓ anti-slop requires it
const user = id as UserId;

/** Load a user by id.                 ✓ exported API docs */
export function load(id: UserId) {}
```

## Install

```bash
pnpm add -D @uinaf/oxlint-plugin-no-comments
```

`.oxlintrc.json`:

```json
{
  "jsPlugins": ["@uinaf/oxlint-plugin-no-comments"],
  "rules": { "uinaf/no-comments": "error" }
}
```

Vite+ (`vite.config.ts`):

```ts
lint: {
  jsPlugins: [{ name: "uinaf", specifier: "@uinaf/oxlint-plugin-no-comments" }],
  rules: { "uinaf/no-comments": "error" },
}
```

## What stays

- **Shebangs and tool directives.** [`directivePatterns` and `blockDirectivePatterns`](https://github.com/uinaf/oxlint-plugin-no-comments/blob/main/src/rules/no-comments.ts) cover linters, TypeScript, formatters, coverage, bundlers, Vitest, JSX pragmas and secret scanners.
- **License headers.** Before the first statement: `/*! … */`, `@license`, `@preserve`, `SPDX-License-Identifier:` or `SPDX-FileCopyrightText:`.
- **API docs.** The last JSDoc block before an exported declaration or a public or protected member of an exported class, interface, type, enum or object literal. Implicit exports count in `.d.ts`, `.d.mts`, `.d.cts`, `declare module` and `declare global`.
- **SAFETY.** Start with `SAFETY:` and describe an invariant no code or test enforces. A `//` comment can continue on consecutive `//` lines. The rule also keeps comments anti-slop's `require-safety-comment-for-type-assertion` accepts for non-`const` assertions.

Everything else is reported, including `TODO`, JSX comments, and JSDoc on
internal code.

`oxlint --fix` deletes reported comments while preserving token boundaries and
line breaks needed for automatic semicolon insertion. It removes a JSX
`{/* … */}` container unless it holds an allowed comment or removal would
change rendered text. In the latter case you get a report without a fix.

## Options

```json
["error", { "allow": ["^nosemgrep(?::|$)"], "safetyMarkers": ["SAFETY"] }]
```

- `allow`: regular expressions for extra directives. Each one is tested against
  the comment text, trimmed and with leading spaces and asterisks stripped
  from each block comment line.
- `safetyMarkers`: markers that start a kept SAFETY comment. Keep equal to
  anti-slop's `markers` option.

## Docs

- [Shared Oxlint configuration](https://github.com/uinaf/oxlint-config)
- [Report a security issue](https://github.com/uinaf/.github/blob/main/SECURITY.md)

## License

[MIT](https://github.com/uinaf/oxlint-plugin-no-comments/blob/main/LICENSE)
