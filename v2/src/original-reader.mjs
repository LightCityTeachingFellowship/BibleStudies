import {
  categoryKey,
  categoryLabel,
} from "./publication-categories.mjs?v=yahweh-1";
// Run the actual legacy reading page in its own document: its global scripts,
// inline handlers, popups and styles must not overwrite the persistent app shell.
export function mountOriginalReader({
  document,
  target,
  container,
  services,
  catalogue,
  validate,
  onReady,
  onError,
  onBibleReady,
}) {
  const frame = document.createElement("iframe");
  frame.className = "lc-original-reader";
  frame.title = "Article and summary reader";
  frame.style.visibility = "hidden";
  frame.src = target.href;
  let disposed = false,
    frameDocument = null,
    clickHandler = null,
    themeObserver = null,
    categoryObserver = null,
    observedDocument = null,
    poll = null,
    stopDurations = null;
  const timeout = setTimeout(() => {
    if (!disposed && !frameDocument) onError?.();
  }, 20000);
  const stop = () => {
    categoryObserver?.disconnect();
    categoryObserver = null;
    stopDurations?.();
    stopDurations = null;
    themeObserver?.disconnect();
    themeObserver = null;
    if (frameDocument && clickHandler)
      frameDocument.removeEventListener("click", clickHandler);
    frameDocument = null;
    clickHandler = null;
  };
  const prepare = () => {
    if (disposed || frameDocument === frame.contentDocument) return;
    stop();
    try {
      const child = frame.contentDocument,
        location = frame.contentWindow.location;
      if (
        !child ||
        location.origin !== document.location.origin ||
        !child.querySelector("[data-study-body]")
      )
        throw Error("The original reader could not be opened.");
      frameDocument = child;
      clearTimeout(timeout);
      stopDurations = services.durations?.addDocument(child) || null;
      const appFont = child.createElement("link");
      appFont.rel = "stylesheet";
      appFont.href =
        "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap";
      child.head.append(appFont);
      clearInterval(poll);
      poll = null;
      const readingTools = child.getElementById("reading-tools");
      if (readingTools) readingTools.open = false;
      const style = child.createElement("style");
      style.textContent = `html,body{padding-top:0!important;padding-left:0!important;margin-left:0!important}.lc-reading-first-header,.header-container.reading-chrome,.browse-search,.theme-control,.lc-shell-header,.lc-shell-rail,.lc-nav-overlay,.lc-nav-desktop,body>nav{display:none!important}body{min-height:100vh!important} `;
      child.head.append(style);
      const chromeStyle = child.createElement("link");
      chromeStyle.rel = "stylesheet";
      chromeStyle.href = "/style/app-reader-chrome.css?v=related-layout-1";
      const chromeReady = new Promise((resolve) => {
        chromeStyle.addEventListener("load", resolve, { once: true });
        chromeStyle.addEventListener("error", resolve, { once: true });
      });
      child.head.append(chromeStyle);
      // Older built publications may still contain the original category labels.
      const cleanCategories = () => {
        for (const item of child.querySelectorAll(
          ".categoryNavigation .cat-link, #summary-categories .cat-link",
        )) {
          const name = (item.textContent || "")
            .trim()
            .replace(/[-_\s]+/g, " ")
            .toLowerCase();
          if (name === "posts summaries") {
            item.remove();
            continue;
          }
          if (categoryKey(name) === "the-angel-of-yahweh") {
            if (item.textContent !== categoryLabel(name))
              item.textContent = categoryLabel(name);
            continue;
          }
          const walker = child.createTreeWalker(item, 4);
          let text;
          while ((text = walker.nextNode()))
            if (text.nodeValue.includes("-"))
              text.nodeValue = text.nodeValue.replace(/-/g, " ");
        }
      };
      cleanCategories();
      categoryObserver = new MutationObserver(cleanCategories);
      categoryObserver.observe(child.body, { childList: true, subtree: true });
      // The app controls appearance; keep the original reader's theme assets in sync.
      const syncTheme = () => {
        const dark = document.body.classList.contains("darkmode");
        child.body.classList.toggle("darkmode", dark);
        child.documentElement.toggleAttribute("data-lc-initial-dark", dark);
        const sheet = child.getElementById("theme-stylesheet");
        if (sheet) {
          const url = new URL(
            (dark ? "darkMODE" : "lightMODE") + ".css",
            sheet.href,
          ).href;
          if (sheet.href !== url) sheet.href = url;
        }
        const toggle = child.getElementById("theme-toggle");
        if (toggle) toggle.checked = dark;
      };
      syncTheme();
      themeObserver = new MutationObserver(syncTheme);
      themeObserver.observe(document.body, {
        attributes: true,
        attributeFilter: ["class"],
      });
      clickHandler = (event) => {
        const a = event.target?.closest?.("a[href]");
        if (
          !a ||
          event.defaultPrevented ||
          event.button !== 0 ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey ||
          event.altKey ||
          a.hasAttribute("download") ||
          (a.target && a.target !== "_self")
        )
          return;
        let next;
        try {
          next = new URL(a.href, location.href);
        } catch {
          return;
        }
        if (
          next.origin !== document.location.origin ||
          !/^https?:$/.test(next.protocol)
        )
          return;
        if (
          next.pathname === location.pathname &&
          next.search === location.search
        )
          return;
        const publication = (catalogue.publications || []).find((row) => {
          try {
            return (
              decodeURI(new URL(row.url, document.location.origin).pathname) ===
              decodeURI(next.pathname)
            );
          } catch {
            return false;
          }
        });
        if (publication) {
          event.preventDefault();
          void services.router.navigate(
            "/v2/read/?url=" + encodeURIComponent(next.pathname + next.search),
          );
          return;
        }
        if (services.router.matches(next)) {
          event.preventDefault();
          void services.router.navigate(next);
          return;
        }
        const current = (catalogue.publications || []).find((row) => {
          try {
            return (
              decodeURI(new URL(row.url, document.location.origin).pathname) ===
              decodeURI(target.pathname)
            );
          } catch {
            return false;
          }
        });
        if (services.openURL?.(next.href, { categoryKind: current?.kind }))
          event.preventDefault();
      };
      child.addEventListener("click", clickHandler);
      void Promise.all([
        Promise.race([
          chromeReady,
          new Promise((resolve) => setTimeout(resolve, 5000)),
        ]),
        Promise.resolve().then(() => validate?.(child)),
      ])
        .then(() => {
          if (disposed || frameDocument !== child) return;
          frame.style.visibility = "visible";
          const delayed = [
            ...child.querySelectorAll("script[data-lc-delayed]"),
          ];
          onReady?.(frame, delayed.length > 0);
          if (delayed.length)
            requestAnimationFrame(() =>
              requestAnimationFrame(async () => {
                for (const placeholder of delayed) {
                  if (disposed || frameDocument !== child) return;
                  const loaded = await new Promise((resolve) => {
                    const script = child.createElement("script");
                    script.src = placeholder.src;
                    script.async = false;
                    script.onload = () => resolve(true);
                    script.onerror = () => resolve(false);
                    child.body.append(script);
                  });
                  if (!loaded) {
                    onBibleReady?.(false);
                    return;
                  }
                }
                if (!disposed && frameDocument === child) onBibleReady?.(true);
              }),
            );
        })
        .catch((error) => {
          if (!disposed && frameDocument === child) onError?.(error);
        });
    } catch (error) {
      onError?.(error);
    }
  };
  frame.addEventListener("load", prepare);
  container.append(frame);
  poll = setInterval(() => {
    if (disposed) return;
    try {
      const child = frame.contentDocument;
      if (
        !child ||
        child === observedDocument ||
        frame.contentWindow.location.pathname !== target.pathname
      )
        return;
      observedDocument = child;
      if (child.readyState === "loading")
        child.addEventListener("DOMContentLoaded", prepare, { once: true });
      else if (child.readyState === "complete") prepare();
    } catch {}
  }, 25);
  return {
    element: frame,
    dispose() {
      disposed = true;
      clearTimeout(timeout);
      clearInterval(poll);
      stop();
      frame.remove();
    },
  };
}
