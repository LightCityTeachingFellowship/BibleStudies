import { menuButton } from "./content-menu.mjs";
// One persistent player is positioned over the selected card without moving its iframe.
export function createBrowseCards({
  document,
  services,
  root,
  status,
  defaultMode,
}) {
  let target = null,
    selected = null,
    serial = 0,
    disposed = false,
    personal = null;
  const body = document.body,
    player = document.getElementById("player");
  const outlet = () => root.closest("main");
  function position() {
    if (!target || !target.isConnected || !player) return;
    const r = target.getBoundingClientRect(),
      clip = outlet()?.getBoundingClientRect();
    for (const [key, value] of Object.entries({
      left: r.left,
      top: r.top,
      width: r.width,
      height: r.height,
    }))
      body.style.setProperty("--inline-" + key, value + "px");
    if (clip) {
      const top = Math.max(0, clip.top - r.top),
        right = Math.max(0, r.right - clip.right),
        bottom = Math.max(0, r.bottom - clip.bottom),
        left = Math.max(0, clip.left - r.left);
      body.style.setProperty(
        "--inline-clip",
        `inset(${Math.min(r.height, top)}px ${Math.min(r.width, right)}px ${Math.min(r.height, bottom)}px ${Math.min(r.width, left)}px)`,
      );
    }
  }
  function release() {
    target = null;
    selected = null;
    body.classList.remove("lc-v2-inline-active");
  }
  async function play(item, mode, viewport, watch = false, seconds = null) {
    const token = ++serial;
    try {
      if (mode === "audio") {
        try {
          const offline = await import("./offline-library.mjs?v=6");
          if (await offline.openDownloaded("audio:" + item.id)) return;
        } catch {}
      }
      const same = services.player.current?.id === item.id;
      if (watch) {
        release();
        await services.openWatch({
          id: item.id,
          mode,
          ...(!same && seconds != null ? { startSeconds: seconds } : {}),
        });
        return;
      }
      const opened = await services.player.open({
        id: item.id,
        title: item.title,
        mode,
        ...(!same && seconds != null ? { startSeconds: seconds } : {}),
      });
      if (!opened || disposed || token !== serial) return;
      selected = item.id;
      target = viewport;
      body.classList.add("lc-v2-inline-active");
      position();
      updateButtons();
    } catch {
      status.textContent = "Unable to start this recording. Please try again.";
    }
  }
  function updateLive() {
    for (const card of root.querySelectorAll(".lc-browse-card")) {
      const active = !!window.LightCityLiveStatus?.isLive(card.dataset.id),
        badge = card.querySelector(".lc-browse-live"),
        duration = card.querySelector(".lc-browse-duration");
      if (badge) badge.hidden = !active;
      if (duration) duration.hidden = active;
      const hasAudio = defaultMode === "audio" || services.durations?.hasAudio(card.dataset.id);
      const recorded = services.durations?.hasRecordedAudio(card.dataset.id);
      const listen = card.querySelector('[data-play-mode="audio"]');
      if (listen) listen.hidden = !hasAudio;
      for (const button of card.querySelectorAll("[data-recorded-audio]")) button.hidden = !recorded;
    }
  }
  function updateButtons() {
    for (const card of root.querySelectorAll(".lc-browse-card")) {
      const mode =
        selected === card.dataset.id
          ? services.player.current?.mode
          : defaultMode;
      for (const button of card.querySelectorAll("[data-play-mode]"))
        button.setAttribute(
          "aria-pressed",
          String(button.dataset.playMode === mode),
        );
    }
  }
  function sync() {
    if (selected) {
      target = Array.from(root.querySelectorAll(".lc-browse-card"))
        .find((c) => c.dataset.id === selected)
        ?.querySelector(".lc-browse-viewport");
      if (target) position();
      else release();
    }
    updateButtons();
    updateLive();
  }
  window.addEventListener("lightcity-live-status", updateLive);
  window.addEventListener("lightcity-audio-availability", updateLive);
  let liveModule;
  const refreshLive = () => {
    if (liveModule) void liveModule.getLiveRecordings().catch(() => {});
  };
  void import("/script/live-status.mjs")
    .then((module) => {
      if (disposed) return;
      liveModule = module;
      refreshLive();
    })
    .catch(() => {});
  const liveTimer = window.setInterval(refreshLive, 60000);
  const progressChanged = () => {
    for (const card of root.querySelectorAll(".lc-browse-card"))
      setProgress(card);
  };
  window.addEventListener("lightcity-video-activity", progressChanged);
  const unsubscribe = services.player.subscribe((state) => {
    if (!state && selected) release();
    updateButtons();
  });
  const scroll = () => position();
  window.addEventListener("resize", scroll);
  document.addEventListener("scroll", scroll, true);
  let observer =
    typeof ResizeObserver === "function" ? new ResizeObserver(position) : null;
  Promise.resolve(services.getPersonal?.())
    .then((p) => {
      personal = p;
      return p?.ready;
    })
    .then(() => {
      if (!disposed)
        for (const card of root.querySelectorAll(".lc-browse-card"))
          setProgress(card);
    })
    .catch(() => {});
  function setProgress(card) {
    const old = card.querySelector(".lc-browse-progress");
    old?.remove();
    const row = personal?.history?.(card.dataset.id);
    if (!row || row.completed || Number(row.seconds) <= 5) return;
    const seconds = Math.floor(row.seconds),
      link = document.createElement("a");
    link.className = "lc-browse-progress";
    link.href =
      "/Watch/?v=" +
      encodeURIComponent(card.dataset.id) +
      "&t=" +
      seconds +
      (defaultMode === "audio" ? "&mode=audio" : "");
    link.textContent =
      "Continue from " +
      Math.floor(seconds / 60) +
      ":" +
      String(seconds % 60).padStart(2, "0");
    link.onclick = (e) => {
      e.preventDefault();
      void play(
        card._item,
        defaultMode,
        card.querySelector(".lc-browse-viewport"),
        true,
        seconds,
      );
    };
    card.querySelector(".lc-browse-actions").after(link);
  }
  function card(item) {
    const card = document.createElement("article");
    card.className =
      "video-box lc-browse-card homeResources-grid-containter bg-color";
    card.dataset.id = item.id;
    card._item = item;
    const viewport = document.createElement("button");
    viewport.type = "button";
    viewport.className = "lc-browse-viewport";
    viewport.setAttribute("aria-label", "Play " + item.title);
    const image = document.createElement("img");
    image.src = "https://i.ytimg.com/vi/" + item.id + "/hqdefault.jpg";
    image.alt = "";
    image.loading = "lazy";
    viewport.append(image);
    const live = document.createElement("span");
    live.className = "lc-browse-live";
    live.textContent = "● LIVE";
    live.setAttribute("aria-label", "Live now");
    live.hidden = !window.LightCityLiveStatus?.isLive(item.id);
    viewport.append(live);
    if (defaultMode === "video") {
      const icon = document.createElement("span");
      icon.className = "lc-browse-play-icon";
      icon.setAttribute("aria-hidden", "true");
      icon.textContent = "▶";
      viewport.append(icon);
    }
    viewport.dataset.lcDurationId = item.id;
    const duration = item.durationSeconds || item.duration;
    if (duration) viewport.dataset.lcDurationSeconds = duration;
    viewport.onclick = () => void play(item, defaultMode, viewport);
    const row = document.createElement("div"),
      heading = document.createElement("h2"),
      title = document.createElement("a"),
      menu = document.createElement("details"),
      summary = document.createElement("summary"),
      options = document.createElement("div");
    row.className = "lc-browse-title-row";
    heading.className = "video-title";
    title.href =
      "/Watch/?v=" +
      encodeURIComponent(item.id) +
      (defaultMode === "audio" ? "&mode=audio" : "");
    title.textContent = item.title;
    title.onclick = (e) => {
      if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      void play(item, defaultMode, viewport, true);
    };
    heading.append(title);
    menu.className = "lc-library-menu";
    summary.setAttribute("aria-label", "More actions for " + item.title);
    summary.textContent = "⋮";
    options.className = "lc-browse-menu-options";
    const action = (label, icon, fn) => {
      const b = menuButton(document, label, icon, async () => {
        menu.open = false;
        try {
          await fn();
        } catch {
          status.textContent =
            "Unable to complete that action. Please try again.";
        }
      });
      options.append(b);
    };
    {
      const offlineLabel=defaultMode==="video"?"Download audio for offline listening":"Download for offline listening";
      action(offlineLabel, "offline", async () => {
        status.textContent = "Downloading audio…";
        const {downloadPublicAudio} = await import("./offline-library.mjs?v=6");
        const offline=await import("./offline-library.mjs?v=6");
        if(!await offline.getDownload("audio:"+item.id))await downloadPublicAudio(item, services.api);
        await offline.showDownloadState("audio:"+item.id,offlineAction,heading,offlineLabel);
        status.textContent = "Audio downloaded. Open My library → Downloads.";
      });
      const offlineAction=options.lastElementChild;
      offlineAction.dataset.recordedAudio = "";
      offlineAction.hidden = !services.durations?.hasRecordedAudio(item.id);
      action(defaultMode==="video"?"Download audio to device":"Download to device","download",async()=>{
        const offline=await import("./offline-library.mjs?v=6");
        await offline.downloadAudioToDevice(item,services.api);
      });
      options.lastElementChild.dataset.recordedAudio = "";
      options.lastElementChild.hidden = !services.durations?.hasRecordedAudio(item.id);
      void import("./offline-library.mjs?v=6").then(module=>module.showDownloadState("audio:"+item.id,offlineAction,heading,offlineLabel)).catch(()=>{});
    }
    action("Save " + defaultMode + " for later", "save", async () => {
      const { toggleSavedVideo } = await import("./save-video.mjs?v=app-v2-1");
      const saved = await toggleSavedVideo({
        services,
        id: item.id,
        title: item.title,
      });
      status.textContent = saved
        ? "Saved for later."
        : "Removed from saved items.";
    });
    const url =
      "https://lightcityfellowship.com/Watch/?v=" +
      encodeURIComponent(item.id) +
      (defaultMode === "audio" ? "&mode=audio" : "");
    action("Share", "share", async () => {
      if (navigator.share) await navigator.share({ title: item.title, url });
      else {
        await navigator.clipboard.writeText(url);
        status.textContent = "Link copied.";
      }
    });
    action("Copy link", "copy", async () => {
      await navigator.clipboard.writeText(url);
      status.textContent = "Link copied.";
    });
    action("Settings", "settings", async () => services.openSettings?.());
    action("Save to playlist", "playlist", async () => {
      const hub = await services.getHub();
      if (!hub.canUseCollections) {
        status.textContent = "Playlists are currently unavailable.";
        return;
      }
      await hub.choosePlaylist({
        type: "media",
        id: item.id,
        mode: defaultMode,
      });
    });
    menu.append(summary, options);
    row.append(heading, menu);
    const actions = document.createElement("div");
    actions.className = "lc-browse-actions";
    for (const [mode, label, symbol] of [
      [
        "video",
        "Watch",
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="5" width="14" height="14" rx="2"/><path d="m16 9 6-4v14l-6-4"/></svg>',
      ],
      [
        "audio",
        "Listen",
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 14v-2a8 8 0 0 1 16 0v2M4 14h4v7H6a2 2 0 0 1-2-2zm16 0h-4v7h2a2 2 0 0 0 2-2z"/></svg>',
      ],
    ]) {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.playMode = mode;
      b.hidden = mode === "audio" && defaultMode !== "audio" && !services.durations?.hasAudio(item.id);
      b.setAttribute("aria-pressed", String(mode === defaultMode));
      b.innerHTML = '<span aria-hidden="true">' + symbol + "</span> " + label;
      b.onclick = () => void play(item, mode, viewport);
      actions.append(b);
    }
    card.append(viewport, row, actions);
    setProgress(card);
    observer?.observe(viewport);
    return card;
  }
  return {
    card,
    sync,
    dispose() {
      disposed = true;
      ++serial;
      unsubscribe();
      window.clearInterval(liveTimer);
      window.removeEventListener("lightcity-live-status", updateLive);
      window.removeEventListener("lightcity-audio-availability", updateLive);
      window.removeEventListener("lightcity-video-activity", progressChanged);
      observer?.disconnect();
      window.removeEventListener("resize", scroll);
      document.removeEventListener("scroll", scroll, true);
      release();
    },
  };
}
