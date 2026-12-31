// Durations come from the same access-scoped recording catalogue as the website.
export function formatDuration(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 1) return "";
  const total = Math.floor(n),
    hours = Math.floor(total / 3600),
    minutes = Math.floor((total % 3600) / 60),
    seconds = String(total % 60).padStart(2, "0");
  return hours
    ? hours + ":" + String(minutes).padStart(2, "0") + ":" + seconds
    : minutes + ":" + seconds;
}
export function createDurationService({ document, window, api, session }) {
  let scope = null,
    generation = 0,
    values = new Map(),
    recorded = new Set(),
    queued = false,
    disposed = false,
    lastRefresh = 0;
  const loading = new Set();
  const documents = new Map();
  function scan() {
    queued = false;
    if (disposed) return;
    for (const doc of documents.keys()) {
      if (doc !== document)
        for (const link of doc.querySelectorAll(
          "[data-study-related] a.lc-study-related-link[href]",
        )) {
          let id = "";
          try {
            const u = new URL(link.href);
            if (u.pathname.toLowerCase() === "/watch/")
              id = u.searchParams.get("v") || "";
          } catch {}
          if (!/^[A-Za-z0-9_-]{11}$/.test(id)) continue;
          const img = link.querySelector("img.lc-study-related-image");
          if (!img) continue;
          let cover = img.parentElement;
          if (!cover.classList.contains("lc-reader-duration-cover")) {
            cover = doc.createElement("span");
            cover.className = "lc-reader-duration-cover";
            img.before(cover);
            cover.append(img);
          }
          if (cover.dataset.lcDurationId !== id)
            cover.dataset.lcDurationId = id;
        }
      for (const node of doc.querySelectorAll("[data-lc-duration-id]")) {
        const id = node.dataset.lcDurationId,
          seconds =
            values.get(id) || Number(node.dataset.lcDurationSeconds) || 0,
          text = window.LightCityLiveStatus?.isLive(id)
            ? ""
            : formatDuration(seconds);
        let badge = node.querySelector(":scope > .lc-app-duration");
        if (!text) {
          if (badge) badge.remove();
          continue;
        }
        if (!badge) {
          badge = doc.createElement("span");
          badge.className = "lc-app-duration";
          node.append(badge);
        }
        if (badge.textContent !== text) badge.textContent = text;
        const label = "Duration " + text;
        if (badge.getAttribute("aria-label") !== label)
          badge.setAttribute("aria-label", label);
      }
    }
  }
  function schedule() {
    if (!queued && !disposed) {
      queued = true;
      window.setTimeout(scan, 0);
    }
  }
  async function load(ticket) {
    if (loading.has(ticket)) return;
    loading.add(ticket);
    lastRefresh = Date.now();
    try {
      await api.ready;
      const response = await api.getAudio();
      if (disposed || ticket !== generation) return;
      const next = new Map();
      for (const row of response?.recordings || []) {
        const n = Number(row.durationSeconds);
        if (
          /^[A-Za-z0-9_-]{11}$/.test(row.videoId || "") &&
          Number.isFinite(n) &&
          n > 0
        )
          next.set(row.videoId, n);
      }
      recorded = new Set(next.keys());
      for (const row of window.LightCityLiveStatus?.getSnapshot?.() || []) {
        const n = Number(row.durationSeconds);
        if (
          row.replay === true &&
          /^[A-Za-z0-9_-]{11}$/.test(row.videoId || "") &&
          Number.isFinite(n) &&
          n > 0
        )
          next.set(row.videoId, n);
      }
      values = next;
      window.dispatchEvent(new Event("lightcity-audio-availability"));
      schedule();
    } catch {
      if (ticket === generation) schedule();
    } finally {
      loading.delete(ticket);
    }
  }
  const unsubscribe = session.subscribe((state) => {
    const next =
      state.status === "member"
        ? "member:" + state.user.uid
        : state.status === "public" || state.status === "authenticated"
          ? "public:" + (state.user?.uid || "anonymous")
          : null;
    if (next === scope) return;
    scope = next;
    ++generation;
    values.clear();
    recorded.clear();
    window.dispatchEvent(new Event("lightcity-audio-availability"));
    schedule();
    if (next) void load(generation);
  });
  function addDocument(doc) {
    if (documents.has(doc)) return () => {};
    if (doc !== document) {
      const style = doc.createElement("style");
      style.textContent =
        ".lc-reader-duration-cover{display:block;position:relative;min-width:0}.lc-reader-duration-cover img{display:block;width:100%}.lc-reader-duration-cover .lc-app-duration{position:absolute;right:5px;bottom:5px;padding:2px 5px;border-radius:4px;background:rgba(0, 0, 0, 0.5);color:#fff;font:400 12px/1.3 var(--lc-font-body);pointer-events:none}";
      doc.head.append(style);
    }
    const observer = new MutationObserver(schedule);
    observer.observe(doc.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-lc-duration-id", "data-lc-duration-seconds"],
    });
    documents.set(doc, observer);
    schedule();
    return () => {
      observer.disconnect();
      documents.delete(doc);
    };
  }
  function liveChanged() {
    for (const row of window.LightCityLiveStatus?.getSnapshot?.() || []) {
      const n = Number(row.durationSeconds);
      if (
        row.replay === true &&
        /^[A-Za-z0-9_-]{11}$/.test(row.videoId || "") &&
        Number.isFinite(n) &&
        n > 0
      )
        values.set(row.videoId, n);
    }
    schedule();
    if (scope && Date.now() - lastRefresh >= 60000) void load(generation);
  }
  addDocument(document);
  window.addEventListener("lightcity-live-status", liveChanged);
  schedule();
  return {
    addDocument,
    hasRecordedAudio(id) { return recorded.has(id); },
    hasAudio(id) { return recorded.has(id) || !!window.LightCityLiveStatus?.getSnapshot?.().some(row=>row.videoId===id && row.replay===true && row.expiresAt>Date.now()) || !!window.LightCityLiveStatus?.isLive(id); },
    dispose() {
      disposed = true;
      ++generation;
      unsubscribe?.();
      for (const observer of documents.values()) observer.disconnect();
      documents.clear();
      window.removeEventListener("lightcity-live-status", liveChanged);
    },
  };
}
