# Changelog

All notable changes are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and versions follow [Semantic Versioning](https://semver.org/).

## Unreleased

### Added

- `@variance/core`: the variants tree (`createTree`, `addChild`, `pick`, `ancestors`) with zod schemas for the
  saved tree, the Keep check (`keepViolations`), and `resolveInside`, which keeps every write inside the project.
- `@variance/fingerprint`: compares facts about a screen (token uses, layout tree, strings, journey) to say which
  aspects a variant changed and why (`compare`, `changedAspects`, `checkKeep`), whether anything outside a
  selected part changed (`outsideSelectionChanged`), and whether two variants are near copies (`isNearCopy`,
  with an optional render hash, `differenceHash`). Spacing counts as part of layout; corner radii as part of colors
  and type.
- `@variance/render`: the `Renderer` interface (`start`, `render`, `stop`) with a zod-checked render job, and
  the React Native renderer (`createReactNativeRenderer`): Variance's own harness project with generated stubs,
  Expo Go on Variance's own iOS simulator, Fast Refresh per variant, and an explicit "rendered" signal before
  each screenshot. The `variance-render` command renders a folder of variants, and `variance-render clean` removes what the renderer keeps.
