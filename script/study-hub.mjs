import { quizShelf } from "./quiz-library.mjs?v=1";
import {
  personal,
  visibleVideos,
  timeLabel,
} from "./video-personal.js?v=search-1";
import { study } from "./study.js?v=shell-1";
import { isLive } from "./live-status.mjs";
import { hub, avatar } from "./account-hub.mjs?v=settings-notifications-1";
import { combineResources, element as el, icon, safeUrl } from "./hub-core.mjs";
const root = document.querySelector("[data-study-hub]");
let view = "overview",
  filter = "all",
  limit = 24,
  scheduled = false;
function button(text, fn, cls = "") {
  const b = el("button", text, "lc-hub-button " + cls);
  b.type = "button";
  b.onclick = fn;
  return b;
}
function choose(next) {
  if (next === "playlists" && !hub.canUseCollections) return;
  view = next;
  limit = 24;
  filter = "all";
  if (["saved", "history"].includes(view))
    document.querySelector('[data-personal-tab="' + view + '"]')?.click();
  render();
}
function card(item, history = false) {
  const n = el("article", "", "lc-hub-resource"),
    a = el("a", "", "lc-hub-cover");
  a.href = safeUrl(item.url) || "/MyLibrary/";
  a.setAttribute("aria-label", item.title);
  if (item.type === "media") {
    const img = el("img");
    img.src = "https://i.ytimg.com/vi/" + item.id + "/mqdefault.jpg";
    img.alt = "";
    img.loading = "lazy";
    a.append(img);
    if (item.live) a.append(el("span", "LIVE", "lc-hub-duration lc-hub-live"));
    else if (item.point?.duration)
      a.append(el("span", timeLabel(item.point.duration), "lc-hub-duration"));
  } else {
    a.classList.add("lc-hub-reading-cover");
    const mark = el("span");
    mark.innerHTML = icon(item.kind);
    a.append(
      mark,
      el(
        "span",
        item.kind === "Article" ? "Read & reflect" : "Study & remember",
      ),
    );
  }
  const body = el("div", "", "lc-hub-resource-body"),
    kind = el("span", item.kind, "lc-hub-label"),
    line = el("div", "", "lc-hub-title-line"),
    title = el("a");
  title.href = a.href;
  title.append(el("h3", item.title));
  const menu = el("details", "", "lc-hub-card-menu"),
    toggle = el("summary");
  toggle.innerHTML = icon("more");
  toggle.setAttribute("aria-label", "Actions for " + item.title);
  const panel = el("div", "", "lc-hub-card-menu-panel");
  if (hub.canUseCollections)
    panel.append(
      button("Save to playlist", () => {
        menu.open = false;
        hub.choosePlaylist({
          type: item.type,
          id: item.id,
          ...(item.mode ? { mode: item.mode } : {}),
        });
      }),
    );
  panel.append(
    button(history ? "Remove from history" : "Remove saved item", () => {
      if (item.type === "media") {
        if (history) personal.removeHistory(item.id);
        else personal.save(item.id, item.title, false);
        void personal.flush();
      } else {
        if (history) study.removeHistory(item.id);
        else study.save(item.id, false);
        void study.flush();
      }
    }),
  );
  menu.append(toggle, panel);
  menu.onkeydown = (e) => {
    if (e.key === "Escape") {
      menu.open = false;
      toggle.focus();
    }
  };
  menu.ontoggle = () => {
    if (menu.open)
      for (const other of root.querySelectorAll(".lc-hub-card-menu[open]"))
        if (other !== menu) other.open = false;
  };
  line.append(title, menu);
  body.append(kind, line);
  const point = item.point;
  if (point) {
    const fraction =
      item.type === "media"
        ? point.duration > 0
          ? point.seconds / point.duration
          : 0
        : point.fraction;
    if (!item.live && (fraction > 0 || point.completed)) {
      const progress = el("progress");
      progress.max = 1;
      progress.value = point.completed ? 1 : Math.min(1, fraction);
      progress.setAttribute(
        "aria-label",
        item.type === "media" ? "Playback progress" : "Reading progress",
      );
      body.append(progress);
    }
    body.append(
      el(
        "p",
        item.live
          ? "Live now"
          : point.completed
            ? "Completed"
            : item.type === "media"
              ? "Continue from " + timeLabel(point.seconds)
              : Math.round(point.fraction * 100) + "% read",
        "lc-hub-small",
      ),
    );
  }
  n.append(a, body);
  return n;
}
function shelf(title, items, next) {
  const section = el("section", "", "lc-hub-shelf"),
    head = el("div", "", "lc-hub-section-head");
  const h = el("h2", title);
  head.append(
    h,
    button("View all →", () => choose(next)),
  );
  section.append(head);
  if (!items.length)
    section.append(
      el(
        "p",
        next === "saved"
          ? "Keep a resource here using “Save for later” in its menu."
          : "What you read, watch and listen to will appear here.",
        "lc-hub-muted",
      ),
    );
  else {
    const rail = el("div", "", "lc-hub-rail");
    rail.append(...items.slice(0, 8).map((i) => card(i, next === "history")));
    section.append(rail);
  }
  return section;
}
function playlistCards() {
  const grid = el("div", "", "lc-hub-playlist-grid");
  if (!hub.canUseCollections) return grid;
  for (const p of hub.playlists) {
    const b = button("", () => hub.showPlaylist(p.id), "lc-hub-playlist-card"),
      cover = el("span", "", "lc-hub-playlist-cover");
    cover.innerHTML = icon("playlist");
    b.append(
      cover,
      el("strong", p.name),
      el("span", p.items.length + " resources · Private", "lc-hub-muted"),
    );
    grid.append(b);
  }
  const add = button(
    "+ Create playlist",
    () => hub.choosePlaylist(null),
    "lc-hub-playlist-add",
  );
  grid.append(add);
  return grid;
}
function render() {
  if (!root) return;
  const api = globalThis.LightCityMembers;
  if (
    api?.loading ??
    document.documentElement.classList.contains("lc-member-restoring")
  ) {
    root.setAttribute("aria-busy", "true");
    return;
  }
  root.removeAttribute("aria-busy");
  const user = api?.user && !api.user.isAnonymous ? api.user : null;
  const profile = root.querySelector("[data-hub-profile]");
  profile.replaceChildren();
  const name = el("div", "", "lc-hub-profile-name");
  name.append(
    el("p", "YOUR SPACE", "lc-hub-label"),
    el("h1", user?.displayName || "My study library"),
    el(
      "p",
      user?.email || "Your reading, watching and listening, together.",
      "lc-hub-muted",
    ),
  );
  if (hub.canUseCollections) profile.append(avatar(user));
  profile.append(name);
  const controls = el("div", "", "lc-hub-actions");
  if (hub.canUseCollections)
    controls.append(button("Your account", () => hub.openAccount()));
  controls.append(button("Settings", () => hub.openSettings()));
  profile.append(controls);
  if (!hub.canUseCollections && view === "playlists") view = "overview";
  for (const b of root.querySelectorAll("[data-hub-view]")) {
    b.hidden = b.dataset.hubView === "playlists" && !hub.canUseCollections;
    b.setAttribute("aria-pressed", String(b.dataset.hubView === view));
  }
  const content = root.querySelector("[data-hub-content]");
  content.replaceChildren();
  const input = {
    media: personal,
    readings: study,
    videos: visibleVideos(),
    catalog: study.catalog(),
    live: isLive,
  };
  const saved = combineResources({ ...input, view: "saved" }),
    history = combineResources({ ...input, view: "history" });
  if (view === "overview") {
    content.append(quizShelf("overview"));
    content.append(
      shelf("History", history, "history"),
      shelf("Saved for later", saved, "saved"),
    );
    if (hub.canUseCollections) {
      const section = el("section", "", "lc-hub-shelf"),
        head = el("div", "", "lc-hub-section-head");
      head.append(
        el("h2", "Your playlists"),
        button("View all →", () => choose("playlists")),
      );
      section.append(head, playlistCards());
      content.append(section);
    }
  } else if (view === "playlists") {
    const head = el("div", "", "lc-hub-section-head");
    head.append(
      el("h2", "Your playlists"),
      button(
        "+ New playlist",
        () => hub.choosePlaylist(null),
        "lc-hub-primary",
      ),
    );
    content.append(head, playlistCards());
  } else {
    content.append(quizShelf(view));
    content.append(el("h2", view === "saved" ? "Saved for later" : "History"));
    const filters = el("div", "", "lc-hub-filters");
    for (const [id, label] of [
      ["all", "All"],
      ["Video", "Videos"],
      ["Audio", "Audio"],
      ["Article", "Articles"],
      ["Summary", "Summaries"],
    ]) {
      const b = button(label, () => {
        filter = id;
        limit = 24;
        render();
      });
      b.setAttribute("aria-pressed", String(filter === id));
      filters.append(b);
    }
    content.append(filters);
    const rows = (view === "saved" ? saved : history).filter(
      (i) => filter === "all" || i.kind === filter,
    );
    if (!rows.length)
      content.append(
        el(
          "p",
          "No " +
            (view === "saved" ? "saved resources" : "history") +
            " here yet.",
          "lc-hub-muted",
        ),
      );
    const grid = el("div", "", "lc-hub-grid");
    grid.append(
      ...rows.slice(0, limit).map((i) => card(i, view === "history")),
    );
    content.append(grid);
    const oldMore = document.getElementById("load-more-videos");
    if (rows.length > limit || !oldMore.hidden)
      content.append(
        button("Load more", () => {
          limit += 24;
          if (rows.length < limit && !oldMore.hidden) oldMore.click();
          render();
        }),
      );
  }
}
function schedule() {
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => {
    scheduled = false;
    render();
  });
}
if (root) {
  for (const b of root.querySelectorAll("[data-hub-view]"))
    b.onclick = () => choose(b.dataset.hubView);
  for (const event of [
    "lightcity-quizzes-changed",
    "lightcity-video-activity",
    "lc-study-changed",
    "lightcity-study-catalog",
    "lightcity-members-changed",
    "lightcity-playlists-changed",
    "lightcity-live-status",
  ])
    window.addEventListener(event, schedule);
  document.addEventListener("click", (e) => {
    for (const menu of root.querySelectorAll(".lc-hub-card-menu[open]"))
      if (!menu.contains(e.target)) menu.open = false;
  });
  let owner = "";
  function playlists() {
    const uid = globalThis.LightCityMembers?.user?.uid || "";
    if (uid === owner) return;
    owner = uid;
    if (!hub.canUseCollections) return;
    hub.loadPlaylists().catch(() => {
      if (root.isConnected) {
        const status = root.querySelector("[data-hub-playlist-status]");
        status.replaceChildren(
          el("span", "Playlists could not load. "),
          button("Retry", () => {
            hub
              .loadPlaylists(true)
              .then(() => status.replaceChildren())
              .catch(() => {});
          }),
        );
      }
    });
  }
  window.addEventListener("lightcity-members-changed", playlists);
  await globalThis.LightCityMembers?.ready;
  playlists();
  render();
}
