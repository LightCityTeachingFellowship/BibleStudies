import { libraryMenu } from "./library-menu.mjs?v=search-1";
import { isLive } from "./live-status.mjs";
import { createStudyStore } from "./study-store.mjs";
import {
  resourcePath,
  resourceId,
  relatedResources,
  readingPosition,
} from "./study-core.mjs?v=related-topic-2";
import {
  personal,
  visibleVideos,
  timeLabel,
} from "./video-personal.js?v=search-1";
const settings = document.querySelector("script[data-lightcity-study]");
const base = settings?.dataset.base || "/",
  origin = location.origin;
const $ = (s) => document.querySelector(s),
  all = (s) => [...document.querySelectorAll(s)];
let storage;
try {
  storage = localStorage;
} catch {}
const notify = () => window.dispatchEvent(new Event("lc-study-changed"));
export const study = createStudyStore({ storage, changed: notify });
let catalog = new Map(),
  byPath = new Map(),
  loading,
  catalogVersion = 0,
  active = false,
  refreshTicket = 0,
  flushing = false,
  scheduled = false;
let mediaTitles = new Map();
let filter = "all",
  view = "saved",
  syncMessage = "",
  current,
  readingOwner = null,
  lastWrite = 0,
  started = Date.now(),
  interacted = false;
const node = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text) n.textContent = text;
  if (cls) n.className = cls;
  return n;
};
function schedule() {
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => {
    scheduled = false;
    render();
  });
}
async function loadCatalog() {
  if (loading) return loading;
  const ticket = ++catalogVersion,
    owner = study.scope;
  loading = (async () => {
    const cacheKey = "lc-study-catalog:" + base;
    let data;
    try {
      const response = await fetch(settings.dataset.catalog, {
        signal: AbortSignal.timeout(12000),
      });
      if (!response.ok) throw Error();
      data = await response.json();
      if (!Array.isArray(data.publications)) throw Error();
      try {
        storage?.setItem(cacheKey, JSON.stringify(data));
      } catch {}
    } catch {
      try {
        data = JSON.parse(storage?.getItem(cacheKey));
      } catch {}
      if (!Array.isArray(data?.publications))
        throw Error("Reading library unavailable. Please try again online.");
    }
    let privateEntries = [];
    if (study.signedIn && Array.isArray(globalThis.LightCityMembers?.library)) {
      try {
        const result = await LightCityMembers.getReadingActivity({
          view: "catalog",
          accountUid: owner.slice(5),
        });
        if (study.scope === owner && Array.isArray(result.publications))
          privateEntries = result.publications.map((r) => {
            const match = (data.generatedSummaries || []).find(
              (row) =>
                row.videoId &&
                r.kind === "Summary" &&
                r.videoIds?.includes(row.videoId),
            );
            return {
              ...r,
              ...(match ? { title: match.title, url: match.url } : {}),
              visibility: "members",
            };
          });
      } catch {}
    }
    const entries = await Promise.all(
      [
        ...data.publications.filter((r) => r.visibility !== "members"),
        ...privateEntries,
      ]
        .filter((e) => ["Article", "Summary"].includes(e.kind))
        .map(async (e) => {
          const path = resourcePath(e.url, origin);
          if (!path || !path.startsWith(base)) return null;
          return {
            ...e,
            id: await resourceId(path),
            url: new URL(e.url, origin).pathname,
            path,
            videoIds: [
              ...new Set(
                (e.videoIds || []).filter((id) => /^[\w-]{11}$/.test(id)),
              ),
            ],
          };
        }),
    );
    if (ticket !== catalogVersion || owner !== study.scope) return catalog;
    catalog = new Map(entries.filter(Boolean).map((e) => [e.id, e]));
    byPath = new Map([...catalog.values()].map((e) => [e.path, e]));
    const toolbar = $("[data-study-current]");
    current = toolbar
      ? byPath.get(resourcePath(toolbar.dataset.studyUrl, origin))
      : null;
    if (current) prepareReading();
    render();
    window.dispatchEvent(new Event("lightcity-study-catalog"));
    return catalog;
  })();
  try {
    return await loading;
  } catch (e) {
    loading = null;
    syncMessage = e.message;
    render();
    throw e;
  }
}
async function flush() {
  if (
    flushing ||
    !study.signedIn ||
    !study.pending().length ||
    !globalThis.LightCityMembers?.updateReadingActivity
  )
    return;
  flushing = true;
  const owner = study.scope;
  let ok = false;
  try {
    for (const [k, op] of study.pending()) {
      if (study.scope !== owner) break;
      let result;
      do {
        result = await LightCityMembers.updateReadingActivity({
          ...op,
          accountUid: owner.slice(5),
        });
      } while (
        op.action === "clearHistory" &&
        result.more &&
        study.scope === owner
      );
      if (study.scope === owner) study.acknowledge(k, op);
    }
    if (study.scope === owner) {
      syncMessage = "Your study library syncs with your account.";
      ok = true;
    }
  } catch {
    if (study.scope === owner)
      syncMessage =
        "Saved on this device. Account sync will retry when available.";
  } finally {
    flushing = false;
    schedule();
    if (ok && study.scope === owner && study.pending().length)
      queueMicrotask(() => void flush());
  }
}
async function loadMediaTitles(owner, ticket) {
  if (
    !$("[data-study-continue], [data-study-related]") ||
    !globalThis.LightCityMembers?.getAudio
  )
    return;
  try {
    const response = await LightCityMembers.getAudio();
    if (study.scope !== owner || ticket !== refreshTicket) return;
    const visible = visibleVideos();
    mediaTitles = new Map(
      (response.recordings || [])
        .filter(
          (r) =>
            visible.has(r.videoId) &&
            typeof r.title === "string" &&
            r.title !== r.videoId,
        )
        .map((r) => [r.videoId, r.title.slice(0, 300)]),
    );
    schedule();
  } catch {}
}
async function refresh() {
  const ticket = ++refreshTicket;
  const api = globalThis.LightCityMembers;
  if (!api?.loading)
    study.setIdentity(api?.user && !api.user.isAnonymous ? api.user.uid : null);
  await api?.ready;
  if (ticket !== refreshTicket) return;
  const user = globalThis.LightCityMembers?.user;
  study.setIdentity(user && !user.isAnonymous ? user.uid : null);
  const owner = study.scope;
  await loadCatalog();
  if (ticket !== refreshTicket || owner !== study.scope) return;
  void loadMediaTitles(owner, ticket);
  if (!study.signedIn) {
    syncMessage = "Saved on this device.";
    schedule();
    return;
  }
  await flush();
  try {
    for (const v of ["saved", "history"]) {
      const rows = [];
      let cursor = null,
        pages = 0;
      do {
        const page = await LightCityMembers.getReadingActivity({
          view: v,
          accountUid: owner.slice(5),
          ...(cursor ? { cursor } : {}),
        });
        if (ticket !== refreshTicket || owner !== study.scope) return;
        if (!Array.isArray(page.rows)) throw Error();
        rows.push(...page.rows);
        cursor = page.cursor;
      } while (cursor && ++pages < 30);
      study.hydrate(v, rows);
    }
    syncMessage = "Your study library syncs with your account.";
  } catch {
    if (owner === study.scope)
      syncMessage =
        "Saved on this device. Account sync will retry when available.";
  }
  schedule();
}
const bookmark =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 3.5h12v17l-6-4-6 4z"/></svg>';
function decorateSave(button, entry) {
  button.disabled = globalThis.LightCityMembers?.loading === true;
  const saved = study.saved(entry.id);
  button.setAttribute("aria-pressed", String(saved));
  const label = saved
    ? "Remove saved " + entry.kind.toLowerCase()
    : "Save " + entry.kind.toLowerCase() + " for later";
  button.setAttribute("aria-label", label);
  button.title = label;
  button.onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    study.save(entry.id, !study.saved(entry.id));
    void flush();
  };
}
function readingUrl(entry, row, continueReading = true) {
  const url = new URL(entry.url, origin);
  if (
    continueReading &&
    row &&
    !row.completed &&
    (row.section > 0 || row.fraction > 0)
  )
    url.searchParams.set("continue", "reading");
  return url.href;
}
function card(entry, row, savedView = false) {
  const item = node("article", "", "lc-personal-card lc-study-card");
  item.appendChild(node("span", entry.kind, "lc-study-kind"));
  const line = node("div", "", "lc-video-title-row");
  const link = node("a");
  link.href = readingUrl(entry, row);
  link.appendChild(node("h2", entry.title));
  line.appendChild(link);
  const save = node("button", "", "lc-save-video");
  save.type = "button";
  save.innerHTML = bookmark;
  decorateSave(save, entry);
  line.appendChild(save);
  item.appendChild(line);
  if (row) {
    const bar = node("progress");
    bar.max = 1;
    bar.value = row.completed ? 1 : row.fraction;
    bar.setAttribute("aria-label", "Reading progress");
    item.appendChild(bar);
    item.appendChild(
      node(
        "p",
        row.completed
          ? "Read"
          : Math.round(row.fraction * 100) + "% through this reading",
      ),
    );
  }
  const actions = node("div", "", "lc-personal-row");
  const open = node(
    "a",
    row && !row.completed && (row.section > 0 || row.fraction > 0)
      ? "Continue reading"
      : "Read",
    "lc-personal-remove",
  );
  open.href = readingUrl(entry, row);
  actions.appendChild(open);
  if (row?.section > 0) {
    const start = node("a", "Start over", "lc-personal-remove");
    start.href = readingUrl(entry, null);
    actions.appendChild(start);
  }
  if (!savedView) {
    const remove = node("button", "Remove from history", "lc-personal-remove");
    remove.type = "button";
    remove.onclick = () => {
      study.removeHistory(entry.id);
      void flush();
    };
    actions.appendChild(remove);
  }
  item.appendChild(actions);
  return item;
}
function renderLibrary() {
  const list = $("[data-study-library-list]");
  if (!list) return;
  const rows = study
    .rows(view)
    .filter((r) => catalog.has(r.resourceId))
    .filter((r) => ["all", catalog.get(r.resourceId).kind].includes(filter));
  list.replaceChildren(
    ...(document.querySelector("[data-study-hub]")
      ? []
      : rows.map((r) =>
          card(
            catalog.get(r.resourceId),
            study.history(r.resourceId),
            view === "saved",
          ),
        )),
  );
  const copy = document.getElementById("import-device-videos");
  if (copy && study.signedIn) {
    const device = createStudyStore({ storage });
    if (
      ["saved", "history"].some((v) =>
        device.rows(v).some((r) => catalog.has(r.resourceId)),
      )
    )
      copy.hidden = false;
  }
  const section = $("[data-study-library]");
  section.hidden = filter === "video";
  $("[data-study-library-status]").textContent =
    syncMessage +
    (rows.length
      ? ""
      : " " +
        (view === "saved"
          ? "No saved readings here yet."
          : "No reading history here yet."));
  const videos = document.getElementById("my-video-list"),
    videoEmpty = document.getElementById("my-video-empty"),
    more = document.getElementById("load-more-videos");
  if (videos) videos.hidden = !["all", "video"].includes(filter);
  if (more && !["all", "video"].includes(filter)) more.hidden = true;
  if (videoEmpty && (rows.length || !["all", "video"].includes(filter)))
    videoEmpty.hidden = true;
}
function videoCard(row) {
  const item = node("article", "", "lc-personal-card");
  item.appendChild(
    node("span", row.mode === "audio" ? "Audio" : "Video", "lc-study-kind"),
  );
  const url = new URL(base + "Watch/", origin);
  url.searchParams.set("v", row.videoId);
  url.searchParams.set("t", Math.floor(row.seconds));
  if (row.mode === "audio") url.searchParams.set("mode", "audio");
  const link = node("a");
  link.href = url.href;
  const known = visibleVideos().get(row.videoId),
    title =
      known && known !== row.videoId
        ? known
        : mediaTitles.get(row.videoId) ||
          (row.title && row.title !== row.videoId
            ? row.title
            : "LightCity recording");
  link.appendChild(node("h2", title));
  item.appendChild(link);
  if (!isLive(row.videoId)) {
    const progress = node("progress");
    progress.setAttribute(
      "aria-label",
      row.mode === "audio" ? "Audio progress" : "Video progress",
    );
    if (Number.isFinite(row.duration) && row.duration > 0) {
      progress.max = row.duration;
      progress.value = Math.min(row.seconds, row.duration);
    } else
      progress.setAttribute(
        "aria-label",
        "Playback progress — total duration unavailable",
      );
    item.appendChild(progress);
  }
  item.appendChild(
    node(
      "p",
      isLive(row.videoId) ? "LIVE" : "Continue from " + timeLabel(row.seconds),
      isLive(row.videoId) ? "lc-live-label" : "",
    ),
  );
  return item;
}
function renderContinue() {
  const section = $("[data-study-continue]");
  if (!section) return;
  if (globalThis.LightCityMembers?.loading) {
    section.hidden = true;
    return;
  }
  const reading = study
    .rows("history")
    .filter(
      (r) =>
        !r.completed &&
        (r.section > 0 || r.fraction > 0) &&
        catalog.has(r.resourceId),
    )
    .map((r) => ({ row: r, type: "reading" }));
  const video = personal
    .rows("history")
    .filter(
      (r) => !r.completed && r.seconds > 5 && visibleVideos().has(r.videoId),
    )
    .map((r) => ({ row: r, type: "video" }));
  const items = [...reading, ...video]
    .sort((a, b) => b.row.updatedAt - a.row.updatedAt)
    .slice(0, 4);
  section.hidden = !items.length;
  const list = $("[data-study-continue-list]");
  list.replaceChildren(
    ...items.map((i) =>
      i.type === "reading"
        ? card(catalog.get(i.row.resourceId), i.row, true)
        : videoCard(i.row),
    ),
  );
}
function relatedLink({ title, kind, url, image, reason, entry, id }) {
  const link = node("a", "", "lc-study-related-link");
  link.href = url;
  const thumbnail = node("img", "", "lc-study-related-image");
  thumbnail.src = image;
  thumbnail.alt = "";
  thumbnail.loading = "lazy";
  thumbnail.decoding = "async";
  link.appendChild(thumbnail);
  const copy = node("span", "", "lc-study-related-copy");
  copy.appendChild(node("span", kind, "lc-study-related-kind"));
  copy.appendChild(node("strong", title));
  if (reason !== "explicit")
    copy.appendChild(
      node(
        "small",
        reason === "date" ? "Suggested by date" : "Suggested by title",
      ),
    );
  link.appendChild(copy);
  const row = node("div", "", "lc-study-related-row");
  row.appendChild(link);
  const save = node("button", "", "lc-save-video");
  save.type = "button";
  save.innerHTML = bookmark;
  if (entry) decorateSave(save, entry);
  else {
    const saved = personal.saved(id);
    save.setAttribute("aria-pressed", String(saved));
    save.setAttribute(
      "aria-label",
      saved ? "Remove saved video" : "Save video for later",
    );
    save.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      personal.save(id, title, !personal.saved(id));
    };
  }
  libraryMenu({
    document,
    holder: row,
    line: row,
    save,
    id: entry?.id || id,
    title: () => title,
    kind: kind.toLowerCase(),
    url: new URL(url, origin).href,
    playlistDetail: entry ? { type: "reading", id: entry.id } : undefined,
  });
  return row;
}
function renderRelated() {
  const section = $("[data-study-related]");
  if (!section) return;
  const id = new URLSearchParams(location.search).get("v");
  const visible = new Map(
    [...visibleVideos()].map(([id, title]) => [
      id,
      title && title !== id ? title : mediaTitles.get(id) || title,
    ]),
  );
  const source =
    current ||
    (visible.has(id) ? { id, title: visible.get(id), videoIds: [id] } : null);
  if (!source) {
    section.hidden = true;
    return;
  }
  const related = relatedResources(source, [...catalog.values()], visible),
    list = $("[data-study-related-list]");
  list.replaceChildren();
  for (const { entry, reason } of related.reading)
    list.appendChild(
      relatedLink({
        title: entry.title,
        kind: entry.kind,
        url: entry.url,
        image:
          base +
          "images/share/" +
          (entry.kind === "Summary" ? "summary" : "article") +
          ".png",
        reason,
        entry,
      }),
    );
  for (const video of related.media) {
    if (!current && video.id === id) continue;
    const url = new URL(base + "Watch/", origin);
    url.searchParams.set("v", video.id);
    list.appendChild(
      relatedLink({
        title: video.title,
        kind: "Video",
        url: url.href,
        image: `https://i.ytimg.com/vi/${video.id}/mqdefault.jpg`,
        reason: video.reason,
        id: video.id,
      }),
    );
  }
  section.hidden = !list.children.length;
}
function render() {
  if (!active) return;
  const toolbarNode = $("[data-study-current]");
  if (toolbarNode && !current) {
    toolbarNode.querySelector("[data-study-save]").disabled = true;
    toolbarNode.querySelector("[data-study-finish]").disabled = true;
    toolbarNode.querySelector("[data-study-resume]").hidden = true;
  }
  if (current) {
    const toolbar = $("[data-study-current]");
    decorateSave(toolbar.querySelector("[data-study-save]"), current);
    const row = study.history(current.id);
    const resume = toolbar.querySelector("[data-study-resume]");
    resume.hidden = !row || row.completed || (row.section < 1 && !row.fraction);
    resume.onclick = () => resumeReading(row);
    toolbar.querySelector("[data-study-finish]").textContent = row?.completed
      ? "Mark as unread"
      : "Mark as read";
  }
  for (const result of all(".lc-search-reading-result")) {
    const entry = byPath.get(resourcePath(result.dataset.studyUrl, origin));
    if (!entry) {
      result.querySelector(".lc-save-video")?.remove();
      result.querySelector(".lc-library-menu")?.remove();
      result.querySelector(".lc-library-share-feedback")?.remove();
      continue;
    }
    let button = result.querySelector(".lc-save-video");
    if (!button) {
      button = node("button", "", "lc-save-video");
      button.type = "button";
      button.innerHTML = bookmark;
      result.appendChild(button);
    }
    decorateSave(button, entry);
    libraryMenu({
      document,
      holder: result,
      line: result,
      save: button,
      id: entry.id,
      title: () => entry.title,
      kind: entry.kind.toLowerCase(),
      url: new URL(entry.url, origin).href,
      playlistDetail: { type: "reading", id: entry.id },
    });
  }
  renderLibrary();
  renderContinue();
  renderRelated();
}
let sections = [];
function readingSections() {
  const body = $("[data-study-body]");
  if (!body) return [];
  const nodes = [
    ...body.querySelectorAll("h1,h2,h3,h4,h5,h6,p,li,blockquote"),
  ].filter((n) => n.textContent.trim());
  return nodes.length ? nodes : [body];
}
function prepareReading() {
  const playlist = $("[data-study-playlist]");
  if (playlist) {
    playlist.disabled = false;
    playlist.onclick = () =>
      window.dispatchEvent(
        new CustomEvent("lightcity-add-to-playlist", {
          detail: { type: "reading", id: current.id },
        }),
      );
  }
  const body = $("[data-study-body]");
  if (!body) return;
  sections = readingSections();
  const finish = $("[data-study-finish]");
  finish.disabled = false;
  finish.onclick = () => {
    if (globalThis.LightCityMembers?.loading) return;
    const row = study.history(current.id),
      completed = !row?.completed;
    study.progress({
      resourceId: current.id,
      section: completed ? Math.max(0, sections.length - 1) : 0,
      fraction: completed ? 1 : 0,
      completed,
    });
    readingOwner = study.scope;
    interacted = false;
    void flush();
  };
  if (new URLSearchParams(location.search).get("continue") === "reading")
    void resumeAfterSync();
}
async function resumeAfterSync() {
  await ready;
  const row = current && study.history(current.id);
  if (row && !row.completed && (row.section > 0 || row.fraction > 0))
    requestAnimationFrame(() => resumeReading(row));
}
function resumeReading(row) {
  sections = readingSections();
  const body = $("[data-study-body]");
  if (body) {
    const classes = [
      "hidingsibs",
      ...Array.from({ length: 6 }, (_, i) => "hidby_H" + (i + 1)),
    ];
    for (const n of body.querySelectorAll(
      classes.map((c) => "." + c).join(","),
    ))
      n.classList.remove(...classes);
    const expand = document.getElementById("toggleAllBtn");
    if (expand) expand.checked = true;
  }
  const target = sections[Math.min(row.section, sections.length - 1)];
  if (target) {
    for (let p = target.parentElement; p; p = p.parentElement)
      if (p.tagName === "DETAILS") p.open = true;
    target.scrollIntoView({ block: "start", behavior: "auto" });
    target.setAttribute("tabindex", "-1");
    target.focus({ preventScroll: true });
  }
}
function saveReading(force = false) {
  if (
    !current ||
    !interacted ||
    readingOwner !== study.scope ||
    (!force && document.visibilityState !== "visible") ||
    (!force && Date.now() - lastWrite < 5000)
  )
    return;
  lastWrite = Date.now();
  sections = readingSections();
  const position = readingPosition(
      sections.map((n) => ({
        top: n.getClientRects().length
          ? n.getBoundingClientRect().top
          : Infinity,
      })),
      160,
    ),
    index = position.section,
    fraction = position.fraction;
  const bottom = $("[data-study-body]").getBoundingClientRect().bottom;
  const completed =
    Date.now() - started >= 10000 && bottom <= innerHeight && fraction > 0.95;
  study.progress({
    resourceId: current.id,
    section: index,
    fraction,
    completed,
  });
}
function interact(e) {
  if (!e.isTrusted || !current || globalThis.LightCityMembers?.loading) return;
  readingOwner = study.scope;
  interacted = true;
  saveReading();
}
function readingScroll(e) {
  const body = $("[data-study-body]");
  if (!body) return;
  const target = e.target;
  if (
    target !== document &&
    target !== window &&
    target !== document.scrollingElement &&
    target !== document.documentElement &&
    target !== document.body &&
    target !== body &&
    !body.contains?.(target)
  )
    return;
  interact(e);
}
study.catalog = () => [...catalog.values()];
study.flush = flush;
globalThis.LightCityStudy = study;
let ready = Promise.resolve(),
  initialized = false;
function begin() {
  initialized = true;
  ready = refresh().catch(() => {});
}
function start() {
  if (!settings) return;
  active = true;
  window.addEventListener("lc-study-changed", schedule);
  window.addEventListener("lightcity-reading-rendered", () => {
    if (current) prepareReading();
    schedule();
  });
  window.addEventListener("lightcity-live-status", schedule);
  window.addEventListener("lightcity-video-activity", schedule);
  window.addEventListener("lightcity-members-changed", () => {
    readingOwner = null;
    interacted = false;
    mediaTitles.clear();
    catalogVersion++;
    loading = null;
    catalog = new Map(
      [...catalog].filter(([, r]) => r.visibility !== "members"),
    );
    byPath = new Map([...catalog.values()].map((r) => [r.path, r]));
    current = null;
    for (const button of all("[data-study-save], [data-study-finish]"))
      button.disabled = true;
    const resume = $("[data-study-resume]");
    if (resume) resume.hidden = true;
    schedule();
    ready = refresh().catch(() => {});
  });
  window.addEventListener("online", () => {
    ready = refresh().catch(() => {});
  });
  window.addEventListener("lightcity-search-results", () => {
    if (!initialized) begin();
    else schedule();
  });
  document.addEventListener("scroll", readingScroll, {
    capture: true,
    passive: true,
  });
  window.addEventListener("scroll", readingScroll, { passive: true });
  window.addEventListener("pointerdown", interact, { passive: true });
  window.addEventListener("keydown", interact);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      saveReading(true);
      void flush();
    } else started = Date.now();
  });
  window.addEventListener("pagehide", () => {
    saveReading(true);
    void flush();
  });
  for (const button of all("[data-study-filter]"))
    button.onclick = () => {
      filter = button.dataset.studyFilter;
      for (const other of all("[data-study-filter]"))
        other.setAttribute("aria-pressed", String(button === other));
      window.dispatchEvent(new Event("lightcity-video-activity"));
      schedule();
    };
  for (const tab of all("[data-personal-tab]"))
    tab.addEventListener("click", () => {
      view = tab.dataset.personalTab;
      schedule();
    });
  window.addEventListener("lc-clear-reading-history", () => {
    study.clearHistory();
    void flush();
  });
  window.addEventListener("lc-copy-device-reading", () => {
    if (!study.signedIn) return;
    const device = createStudyStore({ storage });
    for (const row of device.rows("saved"))
      if (catalog.has(row.resourceId) && !study.saved(row.resourceId))
        study.save(row.resourceId, true);
    for (const row of device.rows("history"))
      if (
        catalog.has(row.resourceId) &&
        (!study.history(row.resourceId) ||
          study.history(row.resourceId).updatedAt < row.updatedAt)
      )
        study.progress(row);
    void flush();
  });
  const timer = setInterval(() => {
    saveReading();
    void flush();
  }, 30000);
  timer.unref?.();
  const title = document.getElementById("watch-title");
  if (title && typeof MutationObserver !== "undefined")
    new MutationObserver(schedule).observe(title, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  // Ordinary publication lists load their catalogue only when search is used.
  if (
    $(
      "[data-study-current], [data-study-library], [data-study-continue], [data-study-related]",
    )
  )
    begin();
}
if (document.readyState === "loading")
  document.addEventListener("DOMContentLoaded", start, { once: true });
else start();
