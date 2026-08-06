// Headless smoke test for the pane-anchored Page Scroll build.
// Mimics Obsidian's workspace DOM + the slice of API the plugin touches.
import { JSDOM } from "jsdom";
import Module from "module";
import path from "path";
import { fileURLToPath } from "url";

// Resolve relative to this file so the test runs from any checkout location.
const REPO = path.dirname(fileURLToPath(import.meta.url));

const dom = new JSDOM(`<!DOCTYPE html><body>
  <div class="workspace">
    <div class="workspace-split mod-root" id="root-split"></div>
    <div class="workspace-split mod-right-split" id="right-split"></div>
  </div>
</body>`);
const { window } = dom;
global.window = window;
global.document = window.document;
global.HTMLElement = window.HTMLElement;
global.getComputedStyle = window.getComputedStyle.bind(window);

// --- Obsidian's DOM prototype extensions -----------------------------------
const P = window.HTMLElement.prototype;
P.addClass = function (c) { this.classList.add(c); };
P.removeClass = function (c) { this.classList.remove(c); };
P.setText = function (t) { this.textContent = t; };
P.createEl = function (tag, o = {}) {
  const el = window.document.createElement(tag);
  if (o.cls) el.classList.add(...[].concat(o.cls));
  if (o.text) el.textContent = o.text;
  this.appendChild(el);
  return el;
};

// --- Stub `obsidian` module ------------------------------------------------
class View { constructor() { this.containerEl = null; } }
class ItemView extends View {}
class MarkdownView extends ItemView {
  constructor(mode) { super(); this._mode = mode; }
  getMode() { return this._mode; }
}
const Platform = { isMobile: false };
class Plugin {
  constructor(app) { this.app = app; this._events = []; }
  addCommand() {}
  registerEvent(e) { this._events.push(e); }
}
const obsidianStub = { View, ItemView, MarkdownView, Platform, Plugin, WorkspaceLeaf: class {} };

const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "obsidian") return obsidianStub;
  return origLoad(request, parent, isMain);
};

// --- Build a fake leaf ----------------------------------------------------
let leafSeq = 0;
function makeLeaf(parentId, { kind = "markdown", mode = "source", positioned = false } = {}) {
  const host = window.document.getElementById(parentId);
  const leafEl = host.createEl("div", { cls: "workspace-leaf" });
  const content = leafEl.createEl("div", { cls: "workspace-leaf-content" });
  content.createEl("div", { cls: "view-header" });
  const viewContent = content.createEl("div", { cls: "view-content" });
  viewContent.id = `view-content-${++leafSeq}`;
  if (positioned) viewContent.style.position = "relative";

  let view;
  if (kind === "markdown") {
    view = new MarkdownView(mode);
    if (mode === "source") {
      const scroller = viewContent.createEl("div", { cls: "cm-editor" })
        .createEl("div", { cls: "cm-scroller" });
      view.editMode = { cm: { scrollDOM: scroller } };
    } else {
      const preview = viewContent.createEl("div", { cls: "markdown-preview-view" });
      view.previewMode = { renderer: { previewEl: preview } };
    }
  } else if (kind === "empty") {
    view = new ItemView();            // nothing scrollable inside
  } else {
    view = new ItemView();
    viewContent.createEl("div", { cls: "canvas-wrapper" });
  }
  view.containerEl = content;
  view.contentEl = viewContent;
  return { view, contentEl: viewContent, _leafEl: leafEl };
}

// --- Fake workspace -------------------------------------------------------
const rootSplit = { id: "rootSplit" };
const rightSplit = { id: "rightSplit" };
const handlers = {};
const workspace = {
  rootSplit,
  rightSplit,
  _mostRecentMain: null,
  onLayoutReady(cb) { this._layoutReady = cb; },
  on(name, cb) { (handlers[name] ||= []).push(cb); return { name }; },
  getMostRecentLeaf(root) { return root === rootSplit ? this._mostRecentMain : null; },
  getActiveViewOfType() { return null; },
};
const app = { workspace };
const fire = (name) => (handlers[name] || []).forEach((cb) => cb());

// --- Load the built plugin ------------------------------------------------
const PluginClass = origLoad(path.join(REPO, "main.js"), null, false);
const plugin = new (PluginClass.default || PluginClass)(app);

// --- Scenarios ------------------------------------------------------------
const OVERLAY = ".triski-pagescroll-overlay";
let pass = 0, fail = 0;
function check(label, cond, detail = "") {
  if (cond) { pass++; console.log(`  ok   ${label}`); }
  else { fail++; console.log(`  FAIL ${label} ${detail}`); }
}
const overlayHost = () => {
  const el = window.document.querySelector(OVERLAY);
  return el ? el.parentElement : null;
};
const overlayCount = () => window.document.querySelectorAll(OVERLAY).length;

const mainLeaf = makeLeaf("root-split", { kind: "markdown", mode: "source" });
const sidebarLeaf = makeLeaf("right-split", { kind: "empty" });

console.log("\n1. Initial mount into the main editor pane");
workspace._mostRecentMain = mainLeaf;
await plugin.onload();
workspace._layoutReady();
check("overlay mounted in main pane .view-content", overlayHost() === mainLeaf.contentEl,
  `got ${overlayHost()?.className}`);
check("exactly one overlay exists", overlayCount() === 1);
check("overlay is NOT a child of document.body", overlayHost() !== window.document.body);
check("4 buttons rendered", window.document.querySelectorAll(".triski-pagescroll-btn").length === 4);
check("static host got positioning class", mainLeaf.contentEl.classList.contains("triski-pagescroll-host"));
check("sidebar pane has no overlay", !sidebarLeaf.contentEl.querySelector(OVERLAY));
// Inline custom properties would outrank any user CSS snippet, making the
// documented offset overrides impossible. Positioning must stay in styles.css.
check(
  "no inline offset vars (keeps CSS snippets overridable)",
  [...window.document.querySelectorAll(".triski-pagescroll-btn")].every(
    (b) => !b.getAttribute("style")?.includes("--triski-pagescroll")
  )
);
check("desktop overlay is not tagged mod-mobile",
  !window.document.querySelector(OVERLAY).classList.contains("mod-mobile"));

console.log("\n2. Focus moves to the sidebar (the reported bug)");
fire("active-leaf-change");
check("overlay STAYS in the main pane", overlayHost() === mainLeaf.contentEl);
check("still exactly one overlay", overlayCount() === 1);

console.log("\n3. Split: a second main pane becomes most-recent");
const mainLeaf2 = makeLeaf("root-split", { kind: "markdown", mode: "preview", positioned: true });
workspace._mostRecentMain = mainLeaf2;
fire("active-leaf-change");
check("overlay followed to the new pane", overlayHost() === mainLeaf2.contentEl);
check("no duplicate overlay left behind", overlayCount() === 1);
check("old host's positioning class removed", !mainLeaf.contentEl.classList.contains("triski-pagescroll-host"));
check("already-positioned host NOT patched", !mainLeaf2.contentEl.classList.contains("triski-pagescroll-host"));

console.log("\n4. Scrolling targets the main pane, not the sidebar");
const preview = mainLeaf2.contentEl.querySelector(".markdown-preview-view");
let scrolled = null;
Object.defineProperty(preview, "clientHeight", { value: 500, configurable: true });
Object.defineProperty(preview, "scrollHeight", { value: 4000, configurable: true });
preview.scrollBy = (x, y) => { scrolled = ["by", y]; };
preview.scroll = (x, y) => { scrolled = ["to", y]; };
plugin.scroll("down");
check("page-down scrolls the preview by clientHeight-60", scrolled?.[0] === "by" && scrolled[1] === 440,
  JSON.stringify(scrolled));
plugin.scroll("up");
check("page-up scrolls backwards", scrolled?.[0] === "by" && scrolled[1] === -440);
plugin.scroll("bottom");
check("page-bottom jumps to scrollHeight", scrolled?.[0] === "to" && scrolled[1] === 4000);
plugin.scroll("top");
check("page-top jumps to 0", scrolled?.[0] === "to" && scrolled[1] === 0);

console.log("\n5. Clicking a button triggers a scroll");
scrolled = null;
window.document.getElementById("downTriskiPageBtn").dispatchEvent(
  new window.MouseEvent("click", { bubbles: true }));
check("click on ↓ scrolls down", scrolled?.[0] === "by" && scrolled[1] === 440, JSON.stringify(scrolled));

console.log("\n6. No scrollable main pane => buttons hidden");
workspace._mostRecentMain = makeLeaf("root-split", { kind: "empty" });
fire("layout-change");
check("overlay removed when nothing is scrollable", overlayCount() === 0);

console.log("\n7. Re-mounts when a real pane returns");
workspace._mostRecentMain = mainLeaf;
fire("layout-change");
check("overlay back in the main pane", overlayHost() === mainLeaf.contentEl);
check("still exactly one overlay", overlayCount() === 1);

console.log("\n8. No main-area leaf at all (all tabs closed)");
workspace._mostRecentMain = null;
fire("layout-change");
check("overlay removed, no crash", overlayCount() === 0);

console.log("\n9. Unload cleans up completely");
workspace._mostRecentMain = mainLeaf;
fire("layout-change");
plugin.onunload();
check("overlay gone after unload", overlayCount() === 0);
check("no leftover positioning class", !mainLeaf.contentEl.classList.contains("triski-pagescroll-host"));
check("no stray buttons in document", window.document.querySelectorAll(".triski-pagescroll-btn").length === 0);

console.log(`\n${fail === 0 ? "ALL PASS" : "FAILURES"} — ${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
