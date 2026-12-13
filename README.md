![oxlint-plugin-no-comments — Oxlint rule that bans code comments.](https://uinaf.dev/og/banner/oxlint-plugin-no-comments.png)

# uinaf/oxlint-plugin-no-comments

An Oxlint rule that bans code comments. Names, types, and tests carry intent;
the commit message carries the why.

```ts
// Parse the id before saving.         ✗ uinaf/no-comments
const id = parse(raw);

// SAFETY: parse() checked the brand.  ✓ anti-slop requires it
const user = id as UserId;

/** Load a user by id. */              ✓ exported API docs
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

| Kind            | Allowed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tool directives | `eslint-disable*`, `eslint-enable*`, `oxlint-disable*`, `oxlint-enable*`, `@ts-expect-error`, `@ts-ignore`, `@ts-nocheck`, `@ts-check`, `/// <reference …>`, `/// <amd-module …>`, `/// <amd-dependency …>`, `/* global … */`, `/* globals … */`, `/* eslint-env … */`, `prettier-ignore`, `oxfmt-ignore`, `dprint-ignore`, `dprint-ignore-file`, `biome-ignore`, `biome-ignore-all`, `biome-ignore-start`, `biome-ignore-end`, `istanbul`/`c8`/`v8 ignore`, `node:coverage`, `@__PURE__`, `#__PURE__`, `@__NO_SIDE_EFFECTS__`, `#__NO_SIDE_EFFECTS__`, `@vite-ignore`, `@vitest-environment`, `@jsx`, `@jsxFrag`, `@jsxImportSource`, `@jsxRuntime`, `webpack*:` and `turbopack*:` magic comments, `gitleaks:allow`, `trufflehog:ignore`, `pragma: allowlist secret`, `pragma: allowlist nextline secret` |
| License headers | `/*! … */`, `@license`, `@preserve`, or `SPDX-*` before the first statement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| API docs        | The last JSDoc block before a declaration TypeScript exports, or before a public member of an exported class, interface, type, enum, or object literal. This counts implicit exports in `.d.ts` files, `declare module`, and `declare global`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| SAFETY          | A comment that starts with `SAFETY:` and text, plus the `//` lines right below it: an invariant no code or test enforces. Also any comment anti-slop's `require-safety-comment-for-type-assertion` accepts for a non-`const` type assertion                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

Everything else is reported, including `TODO`, JSX comments, and JSDoc on
internal code.

`oxlint --fix` deletes reported comments. The fix keeps tokens apart and keeps
line breaks that automatic semicolon insertion depends on. It removes a JSX
`{/* … */}` container as a whole, and it does nothing when the container sits
between two runs of JSX text.

## Options

```json
["error", { "allow": ["^nosemgrep(?::|$)"], "safetyMarkers": ["SAFETY"] }]
```

- `allow`: regular expressions for extra directives. Each one is tested
  against the comment text with leading `*` and spaces removed.
- `safetyMarkers`: markers that start a kept SAFETY comment. Keep equal to
  anti-slop's `markers` option.

## Docs

- [Rule options](#options)
- [Shared Oxlint configuration](https://github.com/uinaf/oxlint-config)
- [Report a security issue](https://github.com/uinaf/.github/blob/main/SECURITY.md)

## License

[MIT](./LICENSE)
