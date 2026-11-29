# Responsive layout

[← All docs](README.md) · See also: [theming.md](theming.md)

## Breakpoint contract

`hooks/useBreakpoint.ts` defines the only breakpoints the layout cares about,
each read through `useMediaQuery` (a `matchMedia`-backed `useSyncExternalStore`
hook, SSR-safe — it reports `false` until the window exists):

| Constant | Value | Meaning |
|---|---|---|
| `LEFT_SIDEBAR_INLINE_MIN` | 768px | Left sidebar (channel/DM list) renders inline, not as a drawer. |
| `MEMBER_LIST_INLINE_MIN` | 768px | Right member list renders inline, not as a drawer. |
| `MEMBER_LIST_DEFAULT_OPEN_MIN` | 1024px | Member list starts open by default. |

`useLayoutBreakpoints()` resolves all three into `leftSidebarInline`,
`memberListInline`, `memberListDefaultOpen` in one call — the hook every
layout consumer actually uses.

Below 768px, both sidebars are closed-by-default overlay drawers. Between
768px and 1024px, both render inline but the member list starts closed (a
user who opens it keeps it open until they navigate away or the viewport
crosses a breakpoint). At 1024px and above, both are inline and the member
list starts open.

## AppShell

`components/layout/AppShell.tsx` is the one component every authenticated
page wraps its room rail, sidebar, main content and optional right panel in.
It owns all of the inline-vs-drawer logic so pages never branch on
breakpoints themselves:

- Renders `sidebar` inline only when `leftSidebarInline`; renders `rightPanel`
  inline only when `memberListInline`.
- Below 768px, `leftSidebarOpen`/`memberListOpen` (from the `useUI` Zustand
  store) instead gate a `Drawer` — a fixed overlay anchored below the room
  rail (`top-room-rail`), with its own backdrop.
- Crossing from below 768px to inline closes the left drawer automatically
  (it would otherwise stay "open" invisibly in drawer state while rendering
  inline).
- Crossing the 1024px member-list threshold in either direction resets
  `memberListOpen` to match `memberListDefaultOpen` — including on first
  mount, so the initial render always matches the current viewport rather
  than the store's default.

## Closing a drawer

A drawer closes on any of:

- Clicking its backdrop.
- Pressing Escape (a `keydown` listener scoped to the open `Drawer`).
- Navigating to a new page (`AppShell` subscribes to Inertia's `router.on('navigate', …)`
  and closes whichever drawer is currently non-inline — the left sidebar
  because navigating is how a user picks a channel/DM from it, and the member
  list because a navigation elsewhere should never leave a stale drawer open
  over the new page).

Opening either drawer is a `useUI` store action (`setLeftSidebarOpen`,
`toggleLeftSidebar`, `setMemberListOpen`) — no component reads breakpoints
directly to decide whether it's allowed to open.

## Drawer animation and drag

`hooks/useDrawerDrag.ts` owns one drawer's actual transform/opacity. `AppShell`
creates one controller per side and hands it to both `Drawer` (which attaches
`controller.panelRef`/`controller.backdropRef` to the panel and backdrop
elements) and `useEdgeSwipe` (which drives it during a touch gesture) — the
single shared owner the two surfaces coordinate through.

- **Open/close via the explicit controls** (toggle button, backdrop, Escape,
  navigation) animate: the panel slides with `transform: translateX(...)`
  and the backdrop fades its opacity, both over ~200ms ease-out. The `Drawer`
  stays mounted for the duration of a close so the exit animation can play,
  then unmounts once it finishes — it does not pop out of the DOM instantly.
- **`prefers-reduced-motion: reduce`** collapses every transition to 0ms —
  the drawer still opens/closes immediately, it just never animates.
- **Dragging** (see "Swipe gestures" below) writes the panel's `transform`
  directly on every `touchmove` via `requestAnimationFrame`, bypassing React
  entirely so a drag never re-renders per frame. Progress is clamped to
  `[0, 1]` (closed to open) and the backdrop's opacity tracks it. The CSS
  transition is disabled for the duration of the drag so the panel tracks the
  finger with no lag.
- **On release**, `useDrawerDrag` computes a velocity from the touch samples
  in the trailing ~100ms. A fast flick (`FLICK_VELOCITY`, ~0.3px/ms) commits
  in the flick's direction regardless of how far the drag got; otherwise the
  drawer settles to whichever resting state its current progress is closer to
  (`OPEN_PROGRESS_THRESHOLD`, >50% open commits open, otherwise it returns to
  closed). The settle animates over a duration derived from the remaining
  distance (`settleDuration` — further to travel takes longer, within
  `MIN_SETTLE_DURATION`/`MAX_SETTLE_DURATION`), giving the release a momentum
  feel rather than a fixed-speed snap. `resolveSettleTarget`/`settleDuration`/
  `velocityFromSamples` are pure functions, unit-tested independently of the
  DOM/gesture plumbing.

## SidebarToggleButton

`components/layout/SidebarToggleButton.tsx` is the ☰ affordance that calls
`toggleLeftSidebar`. It's the only way to open the left drawer below 768px —
pages render it in their header/room-rail area when `leftSidebarInline` is
false. There's no equivalent toggle needed for the member list; it's opened
from the existing per-page "members" affordance already wired to
`setMemberListOpen`.

## Swipe gestures

`hooks/useEdgeSwipe.ts` adds a touch-driven drag on top of the explicit
controls above (toggle button, backdrop, Escape, navigation), attached by
`AppShell` whenever either drawer isn't inline. Listeners are passive and
attach nothing when disabled. Rather than firing a single open/close callback
at a threshold, it drives the relevant side's `useDrawerDrag` controller
(see "Drawer animation and drag" above) continuously for the life of the
touch — the panel follows the finger from the first qualifying movement, on
a drawer that's currently closed and not yet mounted too.

- **Open** is an anywhere-on-screen horizontal swipe: right-to-left opens
  the left sidebar, left-to-right opens the member list. An edge-anchored
  variant was tried first and does not work on real devices — iOS
  back/forward and Android gesture navigation own the outermost strip of
  the screen, so touches starting there rarely reach the page.
- Content that legitimately scrolls on x is protected instead by a guard:
  a gesture starting inside an element whose `overflow-x` is
  `auto`/`scroll` and whose content actually overflows (code blocks, the
  notification filter strip, tab bars) is ignored entirely.
- **Close** is the mirror direction while a drawer is open: left-to-right
  closes the left sidebar, right-to-left closes the member list.
- Axis lock: within the first `AXIS_LOCK` (10px) of movement, if vertical
  displacement exceeds horizontal the gesture is abandoned for the rest of
  that touch — it's a scroll, not a drawer swipe. The axis-lock moment is
  also when the active side is decided (`resolveActiveSide`, which drawer —
  if any — this gesture drags) and `beginDrag()` is called on it; every
  subsequent `touchmove` feeds it `dragBy(openingDelta, timestamp)`, and
  `touchend`/`touchcancel` calls `endDrag(timestamp)` to trigger the
  flick-or-settle decision described above.
- Multi-touch is ignored. If a drawer is open, the gesture is always
  interpreted as a close candidate first; opening is only considered when
  both drawers are closed. If neither direction applies (e.g. a drawer is
  open but the swipe runs the wrong way), no side becomes active and the
  gesture is a no-op.
- The open-direction mapping is centralized in one small function
  (`resolveOpenTarget`) so it can be flipped later without touching the
  gesture state machine. `openingDelta` converts a raw horizontal delta into
  "how much this side's drawer should open by" — negative for the left
  drawer's own `dx`, positive for the right's — so the same drag naturally
  reverses mid-gesture if the finger changes direction, rather than locking
  in a target at the start.
