# Page Scroll (pane-anchored fork)

Four floating buttons — jump to top / page up / page down / jump to bottom — plus
matching commands you can bind to hotkeys.

> **This is a fork** of [chenshutian9610/obsidian-pagescroll-plugin](https://github.com/chenshutian9610/obsidian-pagescroll-plugin)
> by triski. All credit for the original plugin goes to them. This fork exists to
> fix one thing: **the buttons now stay inside the note pane instead of floating
> over the sidebars.** See [What's different](#whats-different).

### Introduce

原意是给墨水屏设备使用，因为正常地翻页会有残影，四个按钮分别是跳到顶部/向上翻页/向下翻页/跳到底部

The original intention is to use the ink screen device, because there will be
residual shadows because of normal pages, the four buttons are jump to the
top/pages up/down pages/jump to the bottom

## What's different

Upstream appended the buttons to `document.body`, so `right: 1%` was measured
against the **whole Obsidian window**. If you had a right sidebar open, that put
the buttons on top of it — overlapping whatever panel lived there, far away from
the note they actually scroll.

This fork puts the buttons in an overlay that is re-parented into the active
pane's content area, so they are positioned relative to the **note**, not the
window.

| | Upstream | This fork |
|---|---|---|
| Anchored to | `document.body` (whole window) | The active pane's `.view-content` |
| Right sidebar open | Buttons overlap the sidebar | Buttons stay in the note |
| Split panes | One fixed spot | Follow the pane you're working in |
| Focus a sidebar panel | — | Buttons don't move or retarget |
| Nothing to scroll | Buttons sit there dead | Buttons hide |
| Source ↔ Preview | — | Scroll target re-resolved per click |
| Clicking a button | Steals editor focus | Caret stays where it was |

The pane is resolved with `getMostRecentLeaf(workspace.rootSplit)`. `rootSplit`
is the main editor area only, so activating a sidebar panel is deliberately a
no-op — the buttons neither move into the sidebar nor change what they scroll.

Also in this fork:

- Fixed 5 pre-existing type errors; `npm run build` now succeeds on a fresh clone
  (upstream only ever ran esbuild, which strips types without checking them).
- Styling moved into `styles.css`, with the button offsets exposed as CSS
  variables so they can be retuned without rebuilding (see [Customising](#customising)).
- Added a headless regression test (`npm test`).

## Install

Not in the community plugin list. Two options:

**BRAT** (recommended — gets updates automatically)

1. Install the [BRAT](https://github.com/TfTHacker/obsidian42-brat) plugin.
2. Command palette → *BRAT: Add a beta plugin for testing*.
3. Enter `nowell-morris/obsidian-pagescroll-plugin`.

**Manual**

1. Download `main.js`, `manifest.json` and `styles.css` from the
   [latest release](https://github.com/nowell-morris/obsidian-pagescroll-plugin/releases/latest).
2. Drop all three into `<vault>/.obsidian/plugins/page-scroll/`.
3. Reload Obsidian, then enable **Page Scroll** in *Community plugins*.

> `styles.css` is required in this fork — the button positioning lives there.
> Copying only `main.js` will leave the buttons unstyled.

## Commands

All four are bindable under *Settings → Hotkeys*. Upstream's defaults for page
up/down (`AudioVolumeUp` / `AudioVolumeDown`, handy on e-readers with physical
page keys) are unchanged.

| Command | Default hotkey |
|---|---|
| `page-up` | <kbd>AudioVolumeUp</kbd> |
| `page-down` | <kbd>AudioVolumeDown</kbd> |
| `page-top` | none |
| `page-bottom` | none |

## Customising

Button offsets are CSS variables, so a snippet is enough — no rebuild. In
*Settings → Appearance → CSS snippets*:

```css
/* Nudge the buttons further from the right edge and closer together. */
.triski-pagescroll-overlay {
  --triski-pagescroll-right: 32px;
  --triski-pagescroll-bottom-top: 13%;
  --triski-pagescroll-bottom-up: 10%;
  --triski-pagescroll-bottom-down: 7%;
  --triski-pagescroll-bottom-bottom: 4%;
}
```

Mobile has its own set, overridable the same way via
`.triski-pagescroll-overlay.mod-mobile`.

To hide the buttons entirely and drive it from hotkeys alone:

```css
.triski-pagescroll-overlay { display: none; }
```

Note `right` is in pixels rather than a percentage on purpose: a percentage of a
narrow split pane collapses to a few pixels and parks the buttons on top of the
editor's scrollbar.

## Example

### desktop

![desktop](_files/desktop_example.png)

### mobile

![mobile](_files/mobile_example.png)

## Development

```bash
npm install
npm run dev     # watch build
npm run build   # type-check + production bundle
npm test        # build, then run the headless regression suite
```

`npm test` drives the built bundle against a jsdom mock of Obsidian's workspace
DOM. It covers the sidebar bug this fork fixes, split-pane switching, hiding when
there's nothing to scroll, and leak-free unload. It builds first, so it can't pass
against a stale bundle.

## License

MIT — see [LICENSE](LICENSE). Original copyright © 2024 chenshutian9610,
fork changes © 2026 nowell-morris.
