import { ItemView, MarkdownView, Platform, Plugin, WorkspaceLeaf } from "obsidian";

type ScrollMode = "top" | "up" | "down" | "bottom";

/**
 * Bits of Obsidian's internals we rely on that are not declared in obsidian.d.ts.
 * Declared structurally so the plugin still type-checks (`npm run build`).
 */
interface MarkdownViewInternals {
  previewMode?: { renderer?: { previewEl?: HTMLElement } };
  editMode?: { cm?: { scrollDOM?: HTMLElement } };
}

const OVERLAY_CLASS = "triski-pagescroll-overlay";
const BUTTON_CLASS = "triski-pagescroll-btn";
/** Added to the host pane only when it lacks its own positioning context. */
const HOST_CLASS = "triski-pagescroll-host";

/**
 * Buttons, top-to-bottom. Positioning deliberately lives entirely in styles.css
 * rather than in inline styles here: inline custom properties would outrank any
 * user CSS snippet, making the offsets impossible to retune without a rebuild.
 */
const BUTTONS: { mode: ScrollMode; label: string }[] = [
  { mode: "top", label: "⇈" },
  { mode: "up", label: "↑" },
  { mode: "down", label: "↓" },
  { mode: "bottom", label: "⇊" },
];

/** Where to look for a scroll container, in priority order. */
const SCROLLER_SELECTORS = [
  ".cm-scroller",
  ".markdown-preview-view",
  ".canvas-wrapper",
  ".pdf-viewer-container",
];

export default class PageScrollPlugin extends Plugin {
  /** Single overlay element, re-parented into whichever pane is current. */
  private overlayEl: HTMLElement | null = null;
  /** The element the overlay currently lives in. */
  private hostEl: HTMLElement | null = null;

  async onload() {
    /* 命令 */

    this.addCommand({
      id: "page-scroll-down",
      name: "page-down",
      callback: () => this.scroll("down"),
      hotkeys: [{ key: "AudioVolumeDown", modifiers: [] }],
    });

    this.addCommand({
      id: "page-scroll-up",
      name: "page-up",
      callback: () => this.scroll("up"),
      hotkeys: [{ key: "AudioVolumeUp", modifiers: [] }],
    });

    this.addCommand({
      id: "page-scroll-top",
      name: "page-top",
      callback: () => this.scroll("top"),
    });

    this.addCommand({
      id: "page-scroll-bottom",
      name: "page-bottom",
      callback: () => this.scroll("bottom"),
    });

    /* 按钮跟随主编辑区的窗格，而不是整个窗口 */
    this.app.workspace.onLayoutReady(() => this.syncOverlay());
    this.registerEvent(
      this.app.workspace.on("active-leaf-change", () => this.syncOverlay())
    );
    this.registerEvent(
      this.app.workspace.on("layout-change", () => this.syncOverlay())
    );
  }

  onunload() {
    this.detachOverlay();
    this.overlayEl = null;
  }

  currentView() {
    return this.app.workspace.getActiveViewOfType(MarkdownView);
  }

  /**
   * The leaf the buttons act on: the most recently used leaf in the *main* editor
   * area (`rootSplit`). Deliberately ignores sidebar leaves, so focusing a panel
   * in the left/right sidebar neither moves the buttons nor changes their target.
   */
  private targetLeaf(): WorkspaceLeaf | null {
    return this.app.workspace.getMostRecentLeaf(this.app.workspace.rootSplit);
  }

  /** The scrollable element inside a leaf, or null if there is nothing to scroll. */
  private scrollElFor(leaf: WorkspaceLeaf | null): HTMLElement | null {
    const view = leaf?.view;
    if (!view) return null;

    if (view instanceof MarkdownView) {
      const internals = view as unknown as MarkdownViewInternals;
      const el =
        view.getMode() == "preview"
          ? internals.previewMode?.renderer?.previewEl
          : internals.editMode?.cm?.scrollDOM;
      if (el) return el;
    }

    // Generic fallback for canvas / pdf / other file views.
    const root = this.hostElFor(leaf);
    if (!root) return null;
    for (const selector of SCROLLER_SELECTORS) {
      const el = root.querySelector<HTMLElement>(selector);
      if (el) return el;
    }
    if (this.isScrollable(root)) return root;
    for (const child of Array.from(root.children)) {
      if (child instanceof HTMLElement && this.isScrollable(child)) return child;
    }
    return null;
  }

  /** True when the element's own overflow style permits vertical scrolling. */
  private isScrollable(el: HTMLElement): boolean {
    const overflowY = window.getComputedStyle(el).overflowY;
    return overflowY == "auto" || overflowY == "scroll" || overflowY == "overlay";
  }

  /**
   * The element the overlay is injected into: the leaf's content area. Chosen over
   * the scroll container itself so the buttons stay put instead of scrolling away,
   * and over `document.body` so they stay inside the pane instead of floating over
   * the sidebars.
   */
  private hostElFor(leaf: WorkspaceLeaf | null): HTMLElement | null {
    const view = leaf?.view;
    if (!view) return null;
    return view instanceof ItemView ? view.contentEl : view.containerEl ?? null;
  }

  /** Move the buttons into the current pane, or hide them if there is no pane. */
  private syncOverlay() {
    const leaf = this.targetLeaf();
    // Only show the buttons where they would actually do something.
    const host = this.scrollElFor(leaf) ? this.hostElFor(leaf) : null;
    if (!host) {
      this.detachOverlay();
      return;
    }
    if (this.hostEl == host && this.overlayEl?.parentElement == host) return;

    this.detachOverlay();

    const overlay = this.getOverlay();
    // Absolute offsets need a positioned ancestor; most Obsidian panes already
    // provide one, so only patch when the host is `static`.
    if (window.getComputedStyle(host).position == "static") {
      host.classList.add(HOST_CLASS);
    }
    host.appendChild(overlay);
    this.hostEl = host;
  }

  /** Detach the overlay and undo any styling applied to the previous host. */
  private detachOverlay() {
    this.overlayEl?.remove();
    this.hostEl?.classList.remove(HOST_CLASS);
    this.hostEl = null;
  }

  /** 创建按钮 */
  private getOverlay(): HTMLElement {
    if (this.overlayEl) return this.overlayEl;

    const overlay = document.createElement("div");
    overlay.addClass(OVERLAY_CLASS);
    // Mobile uses a different offset set; styles.css keys off this.
    if (Platform.isMobile) overlay.addClass("mod-mobile");

    for (const spec of BUTTONS) {
      const button = overlay.createEl("button", {
        cls: BUTTON_CLASS,
        text: spec.label,
      });
      button.id = spec.mode + "TriskiPageBtn";
      // Keep focus in the editor so scrolling does not steal the caret.
      button.addEventListener("mousedown", (evt) => evt.preventDefault());
      button.addEventListener("click", () => this.scroll(spec.mode));
    }

    this.overlayEl = overlay;
    return overlay;
  }

  /** mode = top|bottom|up|down */
  scroll(mode: ScrollMode | string) {
    // Resolved at click time so switching source/preview mode is picked up.
    const thisScrollObj = this.scrollElFor(this.targetLeaf());
    if (!thisScrollObj) {
      console.error("scroll failed ==> scrollObj is missing");
      return;
    }
    const range = thisScrollObj.clientHeight - 60;
    switch (mode) {
      case "up":
        thisScrollObj.scrollBy(0, -range);
        break;
      case "down":
        thisScrollObj.scrollBy(0, range);
        break;
      case "top":
        thisScrollObj.scroll(0, 0);
        break;
      case "bottom":
        thisScrollObj.scroll(0, thisScrollObj.scrollHeight);
        break;
    }
  }
}
