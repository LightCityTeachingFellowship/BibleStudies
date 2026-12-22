import {accountVideos} from "./shared-video-library.mjs";
import { songStore } from "./song-saved.mjs?v=sync-2";
import { menuButton } from "./content-menu.mjs";
// Study library using the existing account-scoped stores and collection service.
export function createLibraryView({ document, api, services }) {
  const root = document.createElement("section"),
    profile = document.createElement("div"),
    tabs = document.createElement("div"),
    status = document.createElement("p"),
    content = document.createElement("div");
  root.className = "lc-v2-library lc-study-hub";
  profile.className = "lc-hub-profile";
  profile.dataset.hubProfile = "";
  tabs.className = "lc-hub-tabs";
  tabs.setAttribute("role", "group");
  tabs.setAttribute("aria-label", "Your library");
  status.setAttribute("role", "status");
  root.append(profile, tabs, status, content);
  let disposed = false,
    revision = 0,
    unsubscribe,
    view = "overview",
    filter = "all",
    restoredScroll = 0,
    hub = null,
    quizModule = null;
  const el = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  function button(text, action, cls = "") {
    const node = el("button", text, cls);
    node.type = "button";
    node.onclick = action;
    return node;
  }
  function signed() {
    const user = services.session.state.user;
    return user && !user.isAnonymous ? user : null;
  }
  function drawProfile() {
    const user = signed(),
      name = el("div", "", "lc-hub-profile-name"),
      label = el("p", "YOUR SPACE", "lc-hub-label"),
      heading = el("h1", user?.displayName || "My study library"),
      email = el(
        "p",
        user?.email || "Your reading, watching and listening, together.",
        "lc-hub-muted",
      ),
      controls = el("div", "", "lc-hub-actions");
    profile.replaceChildren();
    if (user) {
      const fallback = () =>
        el(
          "span",
          (user.displayName || user.email || "U")[0].toUpperCase(),
          "lc-v2-library-avatar lc-v2-library-initial",
        );
      let avatar;
      try {
        const photo = new URL(
          user.photoURL || user.providerData?.find((p) => p.photoURL)?.photoURL,
        );
        if (photo.protocol === "https:") {
          avatar = el("img", "", "lc-v2-library-avatar");
          avatar.referrerPolicy = "no-referrer";
          avatar.alt = "";
          avatar.onerror = () => avatar.replaceWith(fallback());
          avatar.src = photo.href;
        }
      } catch {}
      profile.append(avatar || fallback());
    }
    name.append(label, heading, email);
    profile.append(name);
    if (user)
      controls.append(
        button("Your account", () => services.openAccount?.(), "lc-hub-button"),
      );
    else {
      let returning = false;
      try {
        returning = localStorage.getItem("lc-returning-member") === "1";
      } catch {}
      if (
        returning ||
        ["localhost", "127.0.0.1"].includes(document.location.hostname)
      ) {
        const signIn = button(
          returning ? "Sign in again" : "Sign in",
          async () => {
            signIn.disabled = true;
            status.textContent = "";
            try {
              await services.session.signIn();
            } catch (error) {
              status.textContent =
                error?.code === "auth/unauthorized-domain"
                  ? "This preview address is not authorized for sign-in. Use localhost."
                  : error?.code === "auth/popup-blocked"
                    ? "Allow the Google sign-in pop-up and try again."
                    : error?.message ||
                      "Sign-in could not finish. Please try again.";
            } finally {
              signIn.disabled = false;
            }
          },
          "lc-hub-button",
        );
        controls.append(signIn);
      }
    }
    controls.append(
      button("Settings", () => services.openSettings?.(), "lc-hub-button"),
    );
    profile.append(controls);
  }
  function choose(next) {
    view = next;
    filter = "all";
    drawTabs();
    void refresh();
  }
  function drawTabs() {
    tabs.replaceChildren();
    for (const [key, label] of [
      ["overview", "Overview"],
      ["downloads", "Downloads"],
      ["saved", "Saved"],
      ["history", "History"],
      ["playlists", "Playlists"],
    ]) {
      if (key === "playlists" && !signed()) continue;
      const tab = button(label, () => choose(key));
      tab.setAttribute("aria-pressed", String(view === key));
      tabs.append(tab);
    }
  }
  function card(entry, kind, study, personal) {
    const card = el("article", "", "lc-hub-resource"),
      cover = el("a", "", "lc-hub-cover"),
      body = el("div", "", "lc-hub-resource-body"),
      label = el(
        "span",
        entry.type === "song" ? "SONG" : entry.type === "media"
          ? entry.row.mode === "audio"
            ? "AUDIO"
            : "VIDEO"
          : (entry.item.kind || "READING").toUpperCase(),
        "lc-hub-label",
      ),
      title = el("a"),
      name = el(
        "h3",
        entry.item.title || entry.row.title || "LightCity resource",
      ),
      menu = el("details", "", "lc-hub-card-menu"),
      summary = el("summary", "⋮"),
      panel = el("div", "", "lc-hub-card-menu-panel");
    title.append(name);
    summary.setAttribute("aria-label", "Actions for " + name.textContent);
    panel.setAttribute("popover", "manual");
    menu.append(summary, panel);
    menu.addEventListener("toggle", () => {
      if (!menu.open) {
        if (typeof panel.hidePopover === "function" && panel.matches(":popover-open")) panel.hidePopover();
        return;
      }
      if (!menu.isConnected) return;
      if (typeof panel.showPopover === "function") panel.showPopover();
      const anchor = summary.getBoundingClientRect();
      const gap = 8;
      const width = panel.offsetWidth;
      const availableBelow = window.innerHeight - anchor.bottom - gap;
      const availableAbove = anchor.top - gap;
      const above = panel.scrollHeight > availableBelow && availableAbove > availableBelow;
      panel.style.maxHeight = Math.max(48, (above ? availableAbove : availableBelow) - gap) + "px";
      panel.style.left = Math.max(gap, Math.min(anchor.right - width, window.innerWidth - width - gap)) + "px";
      panel.style.top = Math.max(gap, above ? anchor.top - panel.offsetHeight - gap : anchor.bottom + gap) + "px";
    });
    if (entry.type === "song") {
      cover.classList.add("lc-hub-song-cover");
      const icon = el("span", "", "lc-song-cover-icon");
      icon.setAttribute("aria-hidden", "true");
      icon.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M9 18V5l12-2v13M9 8l12-2"/><ellipse cx="6" cy="18" rx="3" ry="2.5"/><ellipse cx="18" cy="16" rx="3" ry="2.5"/></svg>';
      cover.append(icon);
      try {
        const artwork = new URL(entry.item.artworkUrl);
        if (artwork.protocol === "https:" && /^[a-f0-9]{32}\.r2\.cloudflarestorage\.com$/.test(artwork.hostname)) {
          const img = el("img");
          img.src = artwork.href;
          img.alt = "";
          img.loading = "lazy";
          img.onerror = () => img.remove();
          cover.append(img);
        }
      } catch {}
      cover.dataset.lcDurationId = entry.row.id;
      const duration = Number(entry.item.durationSeconds || entry.row.duration);
      if (duration > 0) cover.dataset.lcDurationSeconds = String(duration);
      cover.href = title.href = "/v2/watch/?kind=archive&mode=audio&v=" + encodeURIComponent(entry.row.id);
      cover.onclick = title.onclick = event => { if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return; event.preventDefault(); void import("./offline-library.mjs?v=6").then(async offline=>{if(!await offline.openDownloaded("song:"+entry.row.id))await services.openWatch({id:entry.row.id,kind:"archive",mode:"audio"})}).catch(() => status.textContent = "Could not open this song."); };
    } else if (entry.type === "media") {
      cover.dataset.lcDurationId = entry.row.videoId;
      if (entry.row.duration)
        cover.dataset.lcDurationSeconds = entry.row.duration;
      cover.href = title.href =
        "/Watch/?v=" + encodeURIComponent(entry.row.videoId);
      const img = el("img");
      img.src =
        "https://i.ytimg.com/vi/" + entry.row.videoId + "/mqdefault.jpg";
      img.alt = "";
      img.loading = "lazy";
      cover.append(img);
      const open = (event) => {
        if (
          event.button !== 0 ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        event.preventDefault();
        void import("./offline-library.mjs?v=6").then(async offline=>{
          if(entry.row.mode==="audio" && await offline.openDownloaded("audio:"+entry.row.videoId))return;
          await services.openWatch({
            id: entry.row.videoId,
            mode: entry.row.mode === "audio" ? "audio" : "video",
            ...(kind === "history" && Number(entry.row.seconds) > 0
              ? { startSeconds: Number(entry.row.seconds) }
              : {}),
          });
        }).catch(() => (status.textContent = "Could not open this recording."));
      };
      cover.onclick = title.onclick = open;
    } else {
      cover.href = title.href =
        "/v2/read/?url=" +
        encodeURIComponent(entry.item.url) +
        (kind === "history" ? "&continue=reading" : "");
      const img = el("img");
      img.src = "/images/share/" + (entry.item.kind === "Summary" ? "summary" : "article") + ".png";
      img.alt = "";
      img.loading = "lazy";
      cover.append(img);
      cover.onclick=title.onclick=event=>{
        if(event.button||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
        event.preventDefault();
        void import("./offline-library.mjs?v=6").then(async offline=>{
          if(!await offline.openDownloaded("reading:"+new URL(entry.item.url,document.location.origin).pathname))location.assign(title.href);
        }).catch(()=>location.assign(title.href));
      };
    }
    const target =
      entry.type === "song" ? "https://lightcityfellowship.com/v2/watch/?kind=archive&mode=audio&v=" + encodeURIComponent(entry.row.id) : entry.type === "media"
        ? "https://lightcityfellowship.com/Watch/?v=" +
          encodeURIComponent(entry.row.videoId) +
          (entry.row.mode === "audio" ? "&mode=audio" : "")
        : new URL(entry.item.url, "https://lightcityfellowship.com").href;
    const add = (label, icon, fn) =>
      panel.append(
        menuButton(document, label, icon, async () => {
          menu.open = false;
          try {
            await fn();
          } catch (error) {
            status.textContent = label.startsWith("Download") ? (error?.message || "Download failed. Try again.") : "Unable to complete this action.";
          }
        }),
      );
    const downloadKey = entry.type === "song" ? "song:"+entry.row.id :
      entry.type === "reading" ? "reading:"+new URL(entry.item.url,document.location.origin).pathname :
      entry.type === "media" ? "audio:"+entry.row.videoId : null;
    let offlineAction;
    if ((entry.type === "song" && entry.item?.visibility !== "members") || (entry.type === "reading" && (entry.item.visibility !== "members" || services.session.state.status === "member")) || (entry.type === "media" && (services.api?.publicLibrary?.some(row=>row.id===entry.row.videoId) || (services.session.state.status === "member" && services.session.state.library?.some(row=>row.id===entry.row.videoId))))) {
      const offlineLabel=entry.type==="media"?(entry.row.mode==="audio"?"Download for offline listening":"Download audio for offline listening"):"Download for offline use";
      add(offlineLabel, "offline", async () => {
        status.textContent = "Downloading…";
        const offline = await import("./offline-library.mjs?v=6");
        if (await offline.getDownload(downloadKey)) {status.textContent="Already downloaded.";return;}
        if (entry.type === "song") await offline.downloadSong({...entry.item,id:entry.row.id});
        else if(entry.type === "media")await offline.downloadPublicAudio({id:entry.row.videoId,title:entry.row.title||entry.item?.title},services.api);
        else await offline.downloadReading(entry.item,services.api);
        status.textContent = "Download saved. Open Downloads to use it offline.";
        await offline.showDownloadState(downloadKey,offlineAction,body,offlineLabel);
      });
      offlineAction=panel.lastElementChild;
      if(entry.type==="media")add(entry.row.mode==="audio"?"Download to device":"Download audio to device","download",async()=>{const offline=await import("./offline-library.mjs?v=6");await offline.downloadAudioToDevice({id:entry.row.videoId,title:entry.row.title||entry.item?.title},services.api)});
      if(entry.type==="song")add("Download to device","download",async()=>{const offline=await import("./offline-library.mjs?v=6");await offline.downloadSongToDevice({...entry.item,id:entry.row.id})});
    }
    if(downloadKey)void import("./offline-library.mjs?v=6").then(module=>module.showDownloadState(downloadKey,offlineAction,body,entry.type==="media"?(entry.row.mode==="audio"?"Download for offline listening":"Download audio for offline listening"):"Download for offline use")).catch(()=>{});
    add(
      kind === "history" ? "Remove from history" : "Remove saved item",
      "remove",
      async () => {
        if (entry.type === "song") {
          if (kind === "history") songStore(services.session).removeHistory(entry.row.id); else songStore(services.session).set(entry.row.id, name.textContent, false);
        } else if (entry.type === "media") {
          if (kind === "history") personal.removeHistory(entry.row.videoId);
          else personal.save(entry.row.videoId, name.textContent, false);
          await personal.flush?.();
        } else if (kind === "history") {
          study.store.removeHistory(entry.id);
          await study.flush();
        } else study.save(entry.id, false);
        await refresh();
      },
    );
    add("Share", "share", async () => {
      if (navigator.share)
        await navigator.share({ title: name.textContent, url: target });
      else {
        await navigator.clipboard.writeText(target);
        status.textContent = "Link copied.";
      }
    });
    add("Copy link", "copy", async () => {
      await navigator.clipboard.writeText(target);
      status.textContent = "Link copied.";
    });
    add("Settings", "settings", async () => services.openSettings?.());
    if (hub?.canUseCollections)
      add("Save to playlist", "playlist", async () =>
        hub.choosePlaylist(
          entry.type === "song" ? {type:"song",id:entry.row.id} : entry.type === "media"
            ? {
                type: "media",
                id: entry.row.videoId,
                mode: entry.row.mode || "video",
              }
            : { type: "reading", id: entry.id },
        ),
      );
    const line = el("div", "", "lc-hub-title-line");
    line.append(title, menu);
    body.append(label, line);
    if (kind === "history" && (entry.type !== "song" || entry.row.seconds > 0 || entry.row.completed)) {
      const playback = entry.type === "media" || entry.type === "song";
      const fraction =
        playback
          ? Number(entry.row.duration) > 0
            ? Number(entry.row.seconds) / Number(entry.row.duration)
            : 0
          : Number(entry.row.fraction) || 0;
      if (fraction > 0 || entry.row.completed) {
        const progress = el("progress");
        progress.max = 1;
        progress.value = entry.row.completed ? 1 : Math.min(1, fraction);
        progress.setAttribute(
          "aria-label",
          playback ? "Playback progress" : "Reading progress",
        );
        body.append(progress);
      }
      body.append(
        el(
          "p",
          entry.row.completed
            ? "Completed"
            : playback
              ? "Continue from " + formatTime(entry.row.seconds)
              : Math.round(fraction * 100) + "% read",
          "lc-hub-small",
        ),
      );
    }
    card.append(cover, body);
    return card;
  }
  function activityTime(row) {
    const value =
      row.updatedAt || row.completedAt || row.result?.completedAt || 0;
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : Date.parse(value) || 0;
  }
  function formatTime(value) {
    const seconds = Math.max(0, Math.floor(Number(value) || 0)),
      h = Math.floor(seconds / 3600),
      m = Math.floor((seconds % 3600) / 60),
      s = String(seconds % 60).padStart(2, "0");
    return h ? h + ":" + String(m).padStart(2, "0") + ":" + s : m + ":" + s;
  }
  let shelfCleanups = [];
  function clearShelves() {
    for (const cleanup of shelfCleanups.splice(0)) cleanup();
  }
  function shelfControls(head, grid, title) {
    const controls = el("div", "", "lc-hub-shelf-controls");
    const viewAll = head.lastElementChild;
    controls.append(viewAll);
    const arrow = (direction) => {
      const action = button("", () => grid.scrollBy({
        left: direction * grid.clientWidth,
        behavior: document.defaultView.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      }), "lc-hub-button lc-hub-scroll-arrow");
      action.setAttribute("aria-label", "Scroll " + title + (direction < 0 ? " left" : " right"));
      action.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + (direction < 0 ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7") + '"/></svg>';
      return action;
    };
    const previous = arrow(-1), next = arrow(1);
    controls.append(previous,next);
    head.append(controls);
    const update = () => {
      previous.disabled = grid.scrollLeft <= 3;
      next.disabled = grid.scrollLeft + grid.clientWidth >= grid.scrollWidth - 3;
    };
    grid.addEventListener("scroll", update, {passive:true});
    const observer = new ResizeObserver(update);
    observer.observe(grid);
    update();
    shelfCleanups.push(() => {observer.disconnect();grid.removeEventListener("scroll",update);});
  }
  function shelf(title, entries, key, study, personal) {
    const section = el("section", "", "lc-hub-shelf"),
      head = el("div", "", "lc-hub-section-head"),
      grid = el("div", "", "lc-hub-rail");
    head.append(
      el("h2", title),
      button("View all", () => choose(key), "lc-hub-button"),
    );
    section.append(head);
    if (!entries.length)
      section.append(
        el(
          "p",
          key === "saved"
            ? "Keep a resource here using Save for later."
            : "What you read, watch, listen to and quizzes you take will appear here.",
          "lc-hub-muted",
        ),
      );
    else {
      grid.append(
        ...entries
          .slice(0, 8)
          .map((entry) =>
            entry.type === "quiz"
              ? quizModule.quizCard(entry.row)
              : card(entry, key, study, personal),
          ),
      );
      section.append(grid);
      shelfControls(head,grid,title);
    }
    return section;
  }
  // Older players stored seconds separately, without the track duration.
  let songCatalogue = new Map();
  let songCatalogueLoaded = false;
  async function loadSongCatalogue() {
    if (songCatalogueLoaded) return;
    try {
      const songs = await import("/script/audio-archive-api.mjs?v=songs-1").then(module => module.songRecordings());
      songCatalogue = new Map(songs.map(song => [song.id, song]));
      songCatalogueLoaded = true;
    } catch {}
  }
  const songEntry = row => ({
    type: "song",
    row,
    item: songCatalogue.get(row.id) || {title: row.title},
  });
  function songHistory() {
    const rows = songStore(services.session).history();
    for (const row of rows) {
      if (row.duration) continue;
      let seconds;
      try { seconds = Number(localStorage.getItem("lc-archive-position:" + row.id)); } catch { continue; }
      if (!(seconds > 0 && Number.isFinite(seconds))) continue;
      row.seconds = seconds;
      row.duration = Number(songCatalogue.get(row.id)?.durationSeconds) || undefined;
      row.completed = row.duration > 0 && seconds >= row.duration - Math.min(5, row.duration * .05);
    }
    return rows;
  }
  async function refresh() {
    const ticket = ++revision;
    clearShelves();
    status.textContent = "Loading your library…";
    if (view === "downloads") {
      drawProfile();
      drawTabs();
      content.replaceChildren();
      const {renderOfflineLibrary} = await import("./offline-library.mjs?v=6");
      if (!disposed && ticket === revision) await renderOfflineLibrary({document, container:content, status, services});
      return;
    }
    try {
      const [study, module] = await Promise.all([
        services.getStudy(),
        import("/script/video-personal.js?v=search-1"),
      ]);
      const personal = module.personal;
      await personal.ready;
      const songs = songStore(services.session);
      if (songs.rows().length || songs.history().length) await loadSongCatalogue();
      if (disposed || ticket !== revision) return;
      const state = services.session.state,
        videos =
          accountVideos(api,state),
        allowed = new Map(videos.map((v) => [v.id, v]));
      const readings = [
          ...study.store.rows("saved"),
          ...study.store.rows("history"),
        ],
        wanted = new Set(readings.map((row) => row.resourceId)),
        catalogue = wanted.size
          ? await services.resources.get("publications")
          : { publications: [] },
        byId = new Map();
      let count = 0;
      for (const item of catalogue.publications || []) {
        if (disposed || ticket !== revision) return;
        const id = await study.idFor(item.url);
        if (wanted.has(id) && !byId.has(id)) byId.set(id, item);
        if (++count % 50 === 0)
          await new Promise((resolve) => setTimeout(resolve, 0));
      }
      const rows = (kind) =>
        [
          ...personal
            .rows(kind)
            .filter((row) => allowed.has(row.videoId))
            .map((row) => ({
              type: "media",
              row,
              item: allowed.get(row.videoId),
            })),
          ...study.store
            .rows(kind)
            .filter((row) => byId.has(row.resourceId))
            .map((row) => ({
              type: "reading",
              row,
              id: row.resourceId,
              item: byId.get(row.resourceId),
            })),
        ].sort((a, b) => (b.row.updatedAt || 0) - (a.row.updatedAt || 0));
      if (disposed || ticket !== revision) return;
      drawProfile();
      drawTabs();
      content.replaceChildren();
      status.textContent = "";
      const saved = [...rows("saved"), ...songStore(services.session).rows().map(songEntry)].sort((a,b) => (b.row.updatedAt||0)-(a.row.updatedAt||0)),
        history = [
          ...rows("history"),
          ...songHistory().map(songEntry),
          ...(quizModule?.quizHistory() || []),
        ].sort((a, b) => activityTime(b.row) - activityTime(a.row));
      if (view === "overview") {
        const downloadSection = el("section", "", "lc-hub-shelf");
        const downloadHead = el("div", "", "lc-hub-section-head");
        downloadHead.append(el("h2","Downloads"),button("View all",()=>choose("downloads"),"lc-hub-button"));
        downloadSection.append(downloadHead);
        content.append(shelf("History",history,"history",study,personal),downloadSection,
          shelf("Saved for later",saved,"saved",study,personal));
        const downloadStatus = el("p");
        const offline = await import("./offline-library.mjs?v=6");
        if (disposed || ticket !== revision) return;
        const cleanup = await offline.renderOfflineLibrary({document,container:downloadSection,status:downloadStatus,services,preview:true});
        if (disposed || ticket !== revision) {cleanup();return;}
        shelfCleanups.push(cleanup);
        const downloadRail = downloadSection.querySelector(".lc-hub-rail");
        if(downloadRail?.children.length)shelfControls(downloadHead,downloadRail,"Downloads");
        if (signed()) content.append(playlistsSection());
      } else if (view === "playlists") content.append(playlistsSection());
      else {
        if (view === "saved" && quizModule)
          content.append(quizModule.quizShelf("saved"));
        content.append(
          el("h2", view === "saved" ? "Saved for later" : "History"),
        );
        const filters = el("div", "", "lc-hub-filters");
        for (const [key, label] of [
          ["all", "All"],
          ["video", "Videos"],
          ["audio", "Audio"],
          ["song", "Songs"],
          ["Article", "Articles"],
          ["Summary", "Summaries"],
          ...(view === "history" ? [["quiz", "Quizzes"]] : []),
        ]) {
          const b = button(
            label,
            () => {
              filter = key;
              void refresh();
            },
            "lc-hub-button",
          );
          b.setAttribute("aria-pressed", String(filter === key));
          filters.append(b);
        }
        content.append(filters);
        const selected = (view === "saved" ? saved : history).filter(
          (item) =>
            filter === "all" ||
            (item.type === "song" ? "song" : item.type === "quiz"
              ? "quiz"
              : item.type === "media"
                ? item.row.mode === "audio"
                  ? "audio"
                  : "video"
                : item.item.kind) === filter,
        );
        if (!selected.length)
          content.append(
            el(
              "p",
              view === "saved"
                ? "No saved resources here yet."
                : "No history here yet.",
              "lc-hub-muted",
            ),
          );
        const grid = el("div", "", "lc-hub-grid");
        grid.append(
          ...selected.map((item) =>
            item.type === "quiz"
              ? quizModule.quizCard(item.row)
              : card(item, view, study, personal),
          ),
        );
        content.append(grid);
      }
      if (restoredScroll > 0) {
        const outlet = root.closest("main");
        if (outlet) outlet.scrollTop = restoredScroll;
        restoredScroll = 0;
      }
    } catch {
      if (!disposed && ticket === revision)
        status.textContent = "Unable to load your library. Please try again.";
    }
  }
  function playlistsSection() {
    const section = el("section", "", "lc-hub-shelf"),
      head = el("div", "", "lc-hub-section-head"),
      grid = el("div", "", "lc-hub-playlist-grid");
    head.append(el("h2", "Your playlists"));
    if (hub?.canUseCollections) {
      head.append(
        button(
          "+ New playlist",
          () => void hub.choosePlaylist(null),
          "lc-hub-button",
        ),
      );
      for (const playlist of hub.playlists || []) {
        const b = button(
          "",
          () => hub.showPlaylist(playlist.id),
          "lc-hub-playlist-card",
        );
        b.append(
          el("span", "♫", "lc-hub-playlist-cover"),
          el("strong", playlist.name),
          el(
            "span",
            (playlist.items?.length || 0) + " resources · Private",
            "lc-hub-muted",
          ),
        );
        grid.append(b);
      }
    } else
      grid.append(
        el("p", "Playlists are currently unavailable.", "lc-hub-muted"),
      );
    section.append(head, grid);
    return section;
  }
  const changed = () => void refresh();
  return {
    element: root,
    activate(options = {}) {
      restoredScroll = options.scrollTop || 0;
      if (new URL(document.location.href).searchParams.get("tab") === "downloads") view = "downloads";
      void songStore(services.session).sync();
      for (const e of [
        "lightcity-publications-updated",
        "lightcity-video-activity",
        "lightcity-song-saved",
        "lightcity-downloads-changed",
        "lightcity-study-changed",
        "lightcity-playlists-changed",
        "lightcity-quizzes-changed",
      ])
        window.addEventListener(e, changed);
      unsubscribe = services.session.subscribe(() => {
        content.replaceChildren();
        drawProfile();
        drawTabs();
        void refresh();
        void services
          .getHub?.()
          .then(async (value) => {
            if (disposed) return;
            hub = value;
            if (hub.canUseCollections) await hub.loadPlaylists();
            if (!disposed) void refresh();
          })
          .catch(() => {});
      });
      void import("/script/quiz-library-v2.mjs?v=history-split-1")
        .then((module) => {
          if (!disposed) {
            quizModule = module;
            void refresh();
          }
        })
        .catch(() => {});
    },
    dispose() {
      disposed = true;
      clearShelves();
      ++revision;
      unsubscribe?.();
      for (const e of [
        "lightcity-publications-updated",
        "lightcity-video-activity",
        "lightcity-song-saved",
        "lightcity-downloads-changed",
        "lightcity-study-changed",
        "lightcity-playlists-changed",
        "lightcity-quizzes-changed",
      ])
        window.removeEventListener(e, changed);
    },
  };
}
