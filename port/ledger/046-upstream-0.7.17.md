---
seq: 046
title: Batch 46 — upstream 0.7.17, Swipe, themePalette, mobile keyboard riding, and cluster port
upstream: 0.7.17
date: 2026-12-04
units:
  [
    Swipe,
    Item,
    List,
    palette,
    keyboard,
    AlertDialog,
    AppShell,
    Banner,
    Button,
    Card,
    Chat,
    CodeBlock,
    Dialog,
    DropdownMenu,
    Markdown,
    Outline,
    OverflowList,
    Pagination,
    Popover,
    Resizable,
    Selector,
    Stepper,
    TabList,
    Table,
    Text,
    Timer,
    Timestamp,
    Toast,
    Tokenizer,
    Toolbar,
    TopNav
  ]
upstream-prs: []
---

## Scope

The pin moves from `0.7.16` to `0.7.17`. The release delivers three major subsystems alongside a
repo-wide style, motion, accessibility, and documentation refresh:

1. **The `Swipe` subsystem (`@astryx-sv/core/Swipe`)**: ports `createSwipe`, `SwipeActionsLayer`,
   `swipeHost`, `useSwipeAction`, UIKit swipe-action motion primitives (`motion/uikit/swipe-actions`),
   and `travelling` attributes, wired into `Item` and `List` (keeping `swipeActions` /
   `swipeBehavior` compatibility).
2. **`themePalette` (`@astryx-sv/core/palette`) and theme/token updates**: seeds generated color
   tokens through `defineTheme({ palette })`, aligns `--radius-chat` to inherit from
   `--radius-container`, sets explicit `--text-*-leading` line-height tokens across `Theme` and
   typography/control styles, and updates all eight workspace theme packages.
3. **Mobile soft-keyboard riding (`keyboard/`)**: ports `keyboardModel`, `keyboardLayoutGuide`,
   `revealBand`, `rideKeyboard`, and `useMobileKeyboard`, wired onto `TextInput`, `TextArea`, and
   `NumberInput`, plus `useResolvedOptionality`.

## Component & cluster updates

- **Overlays & Nav**: `AlertDialog` gains iOS-style touch scale/fade entrance (`useAlertMotion`) and
  narrower phone width under coarse pointers; `Layer` adds `layer-slide-rules`, `outside-press`,
  and `use-layer-keyboard-clearance`; `Popover` adds live `anchorRef` repositioning and anchor
  resolution (`popover-anchor`); `Tooltip` adds internal `UndescribedTooltip` for cut-text keyboard
  focus; `DropdownMenu` / `ContextMenu` / `MoreMenu` / `Dialog` / `BottomSheet` / `Lightbox` /
  `MobileNav` / `NavMenu` / `SideNav` sync `0.7.17` styles and contexts; `Toast` inherits caller
  theme attributes into fallback viewports; `TopNav` adds `TopNavUnreadRegionContext` /
  `<TopNavUnreadRegionScope>` and `TopNavMegaMenuCloseContext`.
- **Buttons, Selection & Inputs**: synced `locales/en.json` and rebuilt `pseudo.json`; updated
  `Button`, `ToggleButton`, `ToggleButtonGroup`, `ProgressBar`, `Spinner`, `CheckboxInput`,
  `RadioList`, `SegmentedControl`, `Slider`, `Switch`, `TextInput`, `TextArea`, `NumberInput`,
  `ComplexSelector`, `TreeList`, `Token`, `Selector`, `MultiSelector`, `Typeahead`, `Tokenizer`, and
  `PowerSearch`.
- **Display, Layout & Dates**: `AppShell` adds `unreadWidthPoint` / `UNREAD_STYLES` SSR responsive
  guards and `<TopNavUnreadRegionScope>`; `Banner` simplifies default icon placement and adds
  `banner-message` / `banner-title`; `Card` resets card radius variables, publishes per-corner
  container radii, and enters `<LayoutContainerScope container="card">`; `CodeBlock` moves syntax CSS
  into `@layer astryx-base`, adopts `useScrollableArea`, and localizes diff labels; `Text` adds
  internal `useCutTextOnKeyboardFocus`; `Markdown` adds `devPropError`, `listDepth`, and
  `<ListStaticScope>`; `OverflowList` adds `inlineSizes`, `gapTokens`, and `onOverflowChange`;
  `Pagination` adds `getPageHref` links, `PaginationButton` focus-across-swap, and
  `pagination-list`/`pagination-item`/`pagination-ellipsis` targets; `Resizable` moves channel
  WeakMaps into `resizable-model.ts` and ignores modifier chords; `Stepper` marks active targets as
  `selected` and announces compact unavailable steps; `Timer` uses `formatElapsedDuration`;
  `Timestamp` pauses relative updates while naming a focused control; `Toolbar` supports wrapping
  two-lane overflow lists.
- **Table & Chat**: `Table` adds row-placement/parity targets, header truncation tooltips,
  `useScrollableArea` scroll wrapper, disclosure-based tree expansion, and `hasTableContextActions`;
  `Chat` updates composer/drawer `--radius-chat` inheritance, `pasted-text-label`, `useIsHydrating`
  in speech recognition, and tool-call/trigger styling.

## Exports, oracles & docs

- `packages/core/package.json` adds `./Swipe` and `./internal/clipboard-copy` (joining
  `./palette`); `packages/core/src/lib/index.ts` re-exports `createSwipe`, `CreateSwipeOptions`,
  `Swipe`, and `SwipeAction`.
- Both `test:parity` and `test:css` pass with zero mismatches against `@astryxdesign/core@0.7.17`
  after updating `compare-upstream-classes.mjs` inline manifests for `0.7.17`.
- `docs` updates `CATEGORIES` and the components gallery for `Form Controls` (renamed from `Data Input`),
  declares `corners` on `ComponentThemingDerivedVar` / `DerivedVar`, retires the stale
  `useTableSortable.allowUnsortedState` `DOC_CORRECTIONS` entry, adds the new Table/hook entries to
  `UPSTREAM_EXAMPLES_NOT_PORTED`, and regenerates all core `.doc.mjs` modules cleanly.
