# AGENTS.md

## Invariants

- Follow the [rule contract](README.md#what-stays). Never reject a
  comment that anti-slop's `require-safety-comment-for-type-assertion` accepts.

## Commands

```bash
pnpm install --frozen-lockfile   # also sets up the git hook
pnpm exec vp run verify
```

Oxlint's `RuleTester` reports 0-based columns.
