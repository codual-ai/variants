# Contributing

Thanks for helping with Codual Variants.

- **Bugs and ideas:** open an [issue](https://github.com/codual-ai/variants/issues).
- **Security:** follow [SECURITY.md](SECURITY.md), never a public issue.

By taking part, you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).

## Checks

CI runs these; run them before a pull request. You need Node 22.12 or later and pnpm.

```sh
pnpm install
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

`pnpm check` runs all four, and `pnpm format` fixes formatting.
