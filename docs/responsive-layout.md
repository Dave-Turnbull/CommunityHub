# Responsive layout

[← All docs](README.md) · See also: [theming.md](theming.md)

## Breakpoint contract

`hooks/useBreakpoint.ts` defines the only breakpoints the layout cares about,
each read through `useMediaQuery` (a `matchMedia`-backed `useSyncExternalStore`
hook, SSR-safe — it reports `false` until the window exists):

| Constant | Value | Meaning |
|---|---|---|
| `LEFT_SIDEBAR_INLINE_MIN` | 1024px | Left sidebar (channel/DM list) renders inline, not as a drawer. |
| `MEMBER_LIST_INLINE_MIN` | 1024px | Right member list renders inline, not as a drawer. |
| `MEMBER_LIST_DEFAULT_OPEN_MIN` | 1280px | Member list starts open by default. |

`useLayoutBreakpoints()` resolves all three into `leftSidebarInline`,
`memberListInline`, `memberListDefaultOpen` in one call — the hook every
layout consumer actually uses.

Below 1024px, both sidebars are closed-by-default overlay drawers. Between
1024px and 1280px, both render inline but the member list starts closed (a
user who opens it keeps it open until they navigate away or the viewport
crosses a breakpoint). At 1280px and above, both are inline and the member
list starts open.

## AppShell

`components/layout/AppShell.tsx` is the one component every authenticated
page wraps its room rail, sidebar, main content and optional right panel in.
It owns all of the inline-vs-drawer logic so pages never branch on
breakpoints themselves:

- Renders `sidebar` inline only when `leftSidebarInline`; renders `rightPanel`
  inline only when `memberListInline`.
- Below 1024px, `leftSidebarOpen`/`memberListOpen` (from the `useUI` Zustand
  store) instead gate a `Drawer` — a fixed overlay anchored below the room
  rail (`top-room-rail`), with its own backdrop.
- Crossing from below 1024px to inline closes the left drawer automatically
  (it would otherwise stay "open" invisibly in drawer state while rendering
  inline).
- Crossing the 1280px member-list threshold in either direction resets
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

## SidebarToggleButton

`components/layout/SidebarToggleButton.tsx` is the hamburger-menu affordance that calls
`toggleLeftSidebar`. It's the only way to open the left drawer below 1024px —
pages render it in their header/room-rail area when `leftSidebarInline` is
false. There's no equivalent toggle needed for the member list; it's opened
from the existing per-page "members" affordance already wired to
`setMemberListOpen`.

## Swipe gestures

`hooks/useEdgeSwipe.ts` adds touch gestures on top of the explicit controls
above (toggle button, backdrop, Escape, navigation), attached by `AppShell`
whenever either drawer isn't inline. Listeners are passive and attach
nothing when disabled.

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
- A gesture commits at `COMMIT` (60px) of horizontal travel, triggered at
  threshold-crossing during `touchmove` rather than waiting for
  `touchend`, and fires at most once per touch. Axis lock: within the
  first `AXIS_LOCK` (10px) of movement, if vertical displacement exceeds
  horizontal the gesture is abandoned for the rest of that touch — it's a
  scroll, not a drawer swipe.
- Multi-touch is ignored. If a drawer is open, the gesture is always
  interpreted as a close candidate first; opening is only considered when
  both drawers are closed.
- The open-direction mapping is centralized in one small function
  (`resolveOpenTarget`) so it can be flipped later without touching the
  gesture state machine.
