# AGENTS.md

`@uinaf/oxlint-plugin-no-comments`: one Oxlint rule, `uinaf/no-comments`,
published to npm and loaded by consumers through `jsPlugins`. The
[README](README.md) is the rule's contract.

## Invariants

- The allowed comments match the comment rule in
  [the FFSS principles](https://github.com/altaywtf/ffss/blob/main/rules/principles.md#make-changes-reproducible).
  Change both together.
- `SAFETY:` ownership mirrors anti-slop's
  `require-safety-comment-for-type-assertion`: a comment this rule rejects
  must be one that rule would not accept.

## Commands

```bash
pnpm install --frozen-lockfile
pnpm exec vp config --no-agent   # git hooks
pnpm exec vp run verify
```

Oxlint's `RuleTester` reports 0-based columns.
