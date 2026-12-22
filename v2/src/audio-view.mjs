import {accountVideos} from "./shared-video-library.mjs";
import { createBrowseCards } from "./browse-cards.mjs?v=reading-download-1";
import {
  audioLibrary,
  filterAudio,
  audioCategories,
} from "/script/audio-library-core.mjs?v=daily-titles-1";
export function createAudioView({
  document,
  api,
  services,
  rememberRecordings,
}) {
  const root = document.createElement("section"),
    heading = document.createElement("h1"),
    status = document.createElement("p"),
    grid = document.createElement("div"),
    more = document.createElement("button"),
    search = document.createElement("input"),
    category = document.createElement("select"),
    archive = document.createElement("div"),
    songs = document.createElement("div");
  root.className = "lc-v2-audio site-browse";
  grid.className = "lc-v2-audio-grid videotab-content videotab-content--active";
  heading.textContent = "LightCity Audio";
  search.type = "search";
  search.placeholder = "Search audio";
  search.setAttribute("aria-label", "Search audio");
  category.setAttribute("aria-label", "Audio category");
  for (const [value, label] of [
    ["all", "All audio"],
    ...Object.entries(audioCategories),
  ]) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    category.append(option);
  }
  status.setAttribute("role", "status");
  status.textContent = "Loading audio…";
  more.type = "button";
  more.textContent = "Show more";
  more.hidden = true;
  archive.setAttribute("aria-label", "Older messages");
  const tabs = document.createElement("div");
  tabs.className = "lc-v2-category-tabs";
  tabs.hidden = true;
  tabs.setAttribute("role", "group");
  tabs.setAttribute("aria-label", "Audio categories");
  const header = document.createElement("div"),
    library = document.createElement("a");
  header.className = "lc-browse-header";
  library.href = "/v2/library/";
  library.textContent = "Saved & history →";
  header.append(heading, library, tabs);
  search.hidden = true;
  songs.setAttribute("aria-label", "LightCity songs");
  root.append(header, search, category, status, grid, more, songs, archive);
  category.hidden = true;
  for (const option of category.options) {
    const tab = document.createElement("button");
    tab.type = "button";
    tab.className = "videos-header-btns";
    tab.textContent = option.value === "all" ? "All" : option.textContent;
    tab.dataset.value = option.value;
    tab.onclick = () => {
      category.value = option.value;
      category.dispatchEvent(new Event("change"));
    };
    tabs.append(tab);
  }
  function syncTabs() {
    for (const tab of tabs.children)
      tab.setAttribute(
        "aria-pressed",
        String(tab.dataset.value === category.value),
      );
  }
  const cards = createBrowseCards({
    document,
    services,
    root,
    status,
    defaultMode: "audio",
  });
  const remembered = services.viewState.get("audio") || {};
  let recordings = [],
    liveRows = [],
    rows = [],
    limit = remembered.limit || 24,
    disposed = false,
    unsubscribe,
    ticket = 0,
    failed = false,
    loading = true,
    owner = null,
    restoredScroll = 0,
    archiveView = null, songView = null;
  search.value = remembered.query || "";
  category.value = remembered.category || "all";
  syncTabs();
  function remember() {
    services.viewState.set("audio", {
      limit,
      query: search.value,
      category: category.value,
    });
  }
  function update(state) {
    tabs.hidden = state.status !== "member";
    if (tabs.hidden) category.value = "all";
    const member = state.user ? accountVideos(api,state) : null;
    rows = audioLibrary({
      publicVideos: api.publicLibrary || [],
      memberVideos: member,
      recordings,
      live: liveRows,
    });
    rememberRecordings(rows);
    render();
  }
  function render() {
    if (disposed) return;
    syncTabs();
    grid.replaceChildren();
    const filtered = filterAudio(rows, search.value, category.value || "all");
    for (const row of filtered.slice(0, limit)) {
      grid.append(
        cards.card({
          id: row.videoId,
          title: row.title,
          duration: row.durationSeconds || row.duration,
        }),
      );
    }
    cards.sync();
    more.hidden = filtered.length <= limit;
    status.textContent = loading
      ? "Loading audio…"
      : filtered.length
        ? ""
        : rows.length
          ? "No matching audio."
          : failed
            ? "Unable to load audio. Please try again."
            : "No audio recordings are available yet.";
  }
  async function refresh() {
    const generation = ++ticket;
    loading = true;
    render();
    try {
      await api.ready;
      const [recorded, live] = await Promise.allSettled([
        api.getAudio(),
        api.getLiveAudio(),
      ]);
      if (disposed || generation !== ticket) return;
      recordings =
        recorded.status === "fulfilled" &&
        Array.isArray(recorded.value?.recordings)
          ? recorded.value.recordings
          : [];
      liveRows =
        live.status === "fulfilled" && Array.isArray(live.value?.recordings)
          ? live.value.recordings
          : [];
      failed = recorded.status === "rejected";
      loading = false;
      update(services.session.state);
      if (restoredScroll > 0) {
        const outlet = root.closest("main");
        if (outlet) outlet.scrollTop = restoredScroll;
        restoredScroll = 0;
      }
    } catch {
      if (!disposed && generation === ticket) {
        loading = false;
        failed = true;
        render();
      }
    }
  }
  more.onclick = () => {
    limit += 24;
    remember();
    render();
  };
  search.oninput = category.onchange = () => {
    limit = 24;
    remember();
    render();
  };
  return {
    element: root,
    activate(options = {}) {
      restoredScroll = options.scrollTop || 0;
      void import("./archive-view.mjs?v=songs-1")
        .then(({ createArchiveView }) => {
          if (disposed) return;
          archiveView = createArchiveView({ document, services });
          archive.append(archiveView.element);
          archiveView.activate();
          songView = createArchiveView({ document, services, collection: "songs" });
          songs.append(songView.element);
          songView.activate();
        })
        .catch(() => {
          if (!disposed) archive.textContent = "Older messages could not load.";
        });
      unsubscribe = services.session.subscribe((state) => {
        const scope =
          state.status === "member"
            ? "member:" + state.user.uid
            : state.user && !state.user.isAnonymous
              ? "user:" + state.user.uid
              : "public";
        if (owner !== scope) {
          if (owner !== null) {
            search.value = "";
            category.value = "all";
            limit = 24;
          }
          owner = scope;
          recordings = [];
          liveRows = [];
          void refresh();
        }
        update(state);
      });
    },
    dispose() {
      disposed = true;
      cards.dispose();
      ++ticket;
      unsubscribe?.();
      archiveView?.dispose();
      songView?.dispose();
      more.onclick = search.oninput = category.onchange = null;
    },
  };
}
