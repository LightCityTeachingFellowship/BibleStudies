import {accountVideos} from "./shared-video-library.mjs";
import { songStore } from "./song-saved.mjs?v=sync-2";
import { createTimestampSearch } from "./timestamp-search-view.mjs?v=availability-1";
import { menuButton } from "./content-menu.mjs";
import { createViewLoading } from "./view-loading.mjs";
export function createWatchView({ document, services, url }) {
  const element = document.createElement("section"),
    slot = document.createElement("div"),
    titleRow = document.createElement("div"),
    title = document.createElement("h1"),
    songAuthor = document.createElement("p"),
    menu = document.createElement("details"),
    menuToggle = document.createElement("summary"),
    menuPanel = document.createElement("div"),
    actions = document.createElement("div"),
    watch = document.createElement("button"),
    listen = document.createElement("button"),
    save = menuButton(document, "Save video for later", "save"),
    offlineDownload = menuButton(document, "Download for offline listening", "offline"),
    deviceDownload = menuButton(document, "Download to device", "download"),
    share = menuButton(document, "Share", "share"),
    copy = menuButton(document, "Copy link", "copy"),
    settings = menuButton(document, "Settings", "settings"),
    playlist = menuButton(document, "Save to playlist", "playlist"),
    status = document.createElement("p"),
    help = document.createElement("p"),
    related = document.createElement("section"),
    relatedTitle = document.createElement("h2"),
    relatedList = document.createElement("div");
  element.className = "lc-v2-watch";
  slot.className = "lc-player-slot";
  slot.id = "watch-player";
  slot.setAttribute("aria-hidden", "true");
  titleRow.className = "lc-v2-watch-title-row";
  title.textContent = "Now playing";
  menu.className = "watch-menu";
  menuToggle.setAttribute("aria-label", "More video actions");
  menuToggle.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>';
  menuPanel.className = "watch-menu-panel";
  settings.dataset.hubWatchSettings = "";
  playlist.dataset.hubPlaylist = "";
  actions.className = "lc-v2-watch-actions";
  actions.hidden = true;
  watch.type =
    listen.type =
    save.type =
    share.type =
    copy.type =
    playlist.type =
      "button";
  watch.textContent = "Watch";
  listen.textContent = "Listen";
  status.setAttribute("role", "status");
  help.className = "lc-v2-watch-help";
  help.textContent =
    "If playback doesn’t start automatically, tap Play on the video.";
  related.className = "lc-v2-watch-related";
  relatedTitle.textContent = "Related study resources";
  related.hidden = true;
  related.append(relatedTitle, relatedList);
  offlineDownload.hidden = deviceDownload.hidden = true;
  deviceDownload.onclick=async()=>{
    menu.open=false;
    const state=services.player.current;
    if(!state)return;
    status.textContent = "Preparing device download…";
    try {
      const offline = await import("./offline-library.mjs?v=6");
      if(isSong(state)) await offline.downloadSongToDevice(state);
      else await offline.downloadAudioToDevice(state,services.api);
      status.textContent = "";
    } catch(error){status.textContent=error.message||"Download failed.";}
  };
  offlineDownload.onclick = async () => {
    menu.open = false;
    const state = services.player.current;
    if (!state) return;
    status.textContent = "Downloading…";
    try {
      const module = await import("./offline-library.mjs?v=6");
      if(isSong(state)){if(!await module.getDownload("song:"+state.id))await module.downloadSong({id:state.id,title:state.title});}
      else if(!await module.getDownload("audio:"+state.id))await module.downloadPublicAudio(state,services.api);
      if(services.player.current?.id===state.id)update(services.player.current);
      const identity = document.querySelector(".lc-song-player-copy");
      if (identity && !identity.querySelector(".lc-offline-indicator")) {
        const badge = document.createElement("p");
        badge.className = "lc-offline-indicator";
        badge.textContent = "✓ Downloaded · Available offline";
        identity.append(badge);
      }
      status.textContent = "Download complete.";
    } catch (error) { status.textContent = error.message || "Download failed."; }
  };
  menuPanel.append(offlineDownload, deviceDownload, save, share, copy, settings, playlist);
  menu.append(menuToggle, menuPanel);
  titleRow.append(title, menu);
  actions.append(watch, listen);
  const loading = createViewLoading(document, "Loading…");
  loading.hidden = true;
  const timestampSearch = createTimestampSearch({ document, services }),
    controls = document.createElement("div");
  controls.className = "lc-v2-watch-controls";
  controls.append(actions, timestampSearch.element);
  songAuthor.className = "lc-song-watch-author"; songAuthor.hidden = true;
  element.append(slot, titleRow, songAuthor, controls, status, help, related, loading);
  let unsubscribe,
    disposed = false,
    observer = null,
    relatedRevision = 0,
    lastId = "",
    feedbackView = null;
  const desired = (url || new URL(document.location.href)).searchParams.get(
    "v",
  );
  let restoring = !!desired;
  if (restoring) loading.hidden = false;
  function refreshTitle() {
    const current = services.player.current;
    if (!current || current.kind === "archive") return;
    void timestampSearch.setVideo(current, {
      live: !!window.LightCityLiveStatus?.isLive?.(current.id),
    });
    const state = services.session.state,
      library =
        accountVideos(services.api,state);
    const row = library.find((item) => item.id === current.id);
    const live = (window.LightCityLiveStatus?.getSnapshot?.() || []).find(
      (item) => item.videoId === current.id,
    );
    update(current);
    services.player.setTitle?.(
      current.id,
      row?.title && !/^lightcity video$/i.test(row.title.trim())
        ? row.title
        : live?.title || "",
    );
  }
  function positionPlayer() {
    if (disposed) return;
    const rect = slot.getBoundingClientRect();
    document.body.style.setProperty("--watch-left", rect.left + "px");
    document.body.style.setProperty("--watch-width", rect.width + "px");
    document.body.style.setProperty("--watch-top", rect.top + "px");
  }
  async function restoreFromURL() {
    const target = url || new URL(document.location.href),
      id = target.searchParams.get("v"),
      kind =
        target.searchParams.get("kind") === "archive" ? "archive" : "video",
      mode = target.searchParams.get("mode") === "audio" ? "audio" : "video",
      raw = target.searchParams.get("t"),
      seconds = raw === null ? null : Number(raw),
      startSeconds =
        Number.isFinite(seconds) && seconds >= 0 && seconds <= 172800
          ? seconds
          : null;
    if (!id) {
      restoring = false;
      loading.hidden = true;
      return;
    }
    if (
      kind === "archive"
        ? !/^[a-f0-9]{32}$/.test(id)
        : !/^[A-Za-z0-9_-]{11}$/.test(id)
    ) {
      restoring = false;
      loading.hidden = true;
      status.textContent = "Unable to open this recording.";
      return;
    }
    const current = services.player.current;
    if (
      current?.id === id &&
      current.kind === kind &&
      current.mode === mode &&
      startSeconds === null
    ) {
      restoring = false;
      loading.hidden = true;
      update(current);
      return;
    }
    loading.hidden = false;
    try {
      const offline = await import("./offline-library.mjs?v=6");
      const key = kind === "archive" ? "song:"+id : "audio:"+id;
      const saved = (mode === "audio" || !navigator.onLine) ? await offline.getDownload(key).catch(()=>null) : null;
      if (saved?.blob) {
        if (disposed) return;
        if (kind === "archive") {
          songIds.add(id); songDetails.set(id,{author:saved.author}); songCatalogueReady=true;
        }
        await services.player.open({id,kind,mode:"audio",title:saved.title,startSeconds});
        restoring=false;
        if(!disposed)update(services.player.current);
        return;
      }
      await services.api?.ready;
      if (disposed) return;
      const token=target.searchParams.get("access");
      if(kind!=="archive"&&token){
        if(!services.api.user || services.api.user.isAnonymous){
          loading.hidden=true;
          status.textContent="Sign in to add this shared video to your account.";
          const button=document.createElement("button");button.type="button";button.textContent="Sign in and unlock video";status.append(" ",button);
          button.onclick=async()=>{button.disabled=true;try{await services.api.signInForVideos();await restoreFromURL();}catch(error){status.textContent=error.message||"Unable to unlock this video.";}};
          return;
        }
        const redeemed = await services.api.redeemSharedVideo(id,token);
        if (redeemed?.video?.id) target.searchParams.set("v", redeemed.video.id);
        target.searchParams.delete("access");
        window.history.replaceState(window.history.state,"",target.href);
      }
      await new Promise((resolve, reject) => {
        let stop = () => {},
          done = false;
        const timer = setTimeout(() => {
          if (!done) {
            done = true;
            stop();
            reject(Error("Account restoration timed out"));
          }
        }, 30000);
        stop = services.session.subscribe((state) => {
          const account =
            services.api?.user && !services.api.user.isAnonymous
              ? services.api.user
              : null;
          const ready = account
            ? ["member", "authenticated"].includes(state.status) &&
              state.user?.uid === account.uid
            : state.status === "public";
          if (ready && !done) {
            done = true;
            clearTimeout(timer);
            stop();
            resolve();
          }
        });
        if (done) stop();
      });
      if (disposed) return;
      let row = accountVideos(services.api,services.session.state).find(item=>item.id===id || item.replaces?.includes(id)) || services.api.sharedVideos?.find(item=>item.id===id || item.replaces?.includes(id));
      if (kind === "archive") {
        const items = await services.resources.get("archive");
        row = items.find((item) => item.id === id);
      } else if (
        !row &&
        target.searchParams.get("shared") === "1" &&
        services.api?.getSharedVideo
      ) {
        row = (await services.api.getSharedVideo(id))?.video;
        if (!row || !/^[A-Za-z0-9_-]{11}$/.test(row.id || ""))
          throw Error("Shared video unavailable");
      }
      if (disposed) return;
      services.markBottomNavigation?.(
        kind === "archive" ? (row?.collection === "songs" ? "/v2/songs" : "/v2/audio") : mode === "audio" ? "/v2/audio" : "/v2/videos",
        "/v2/watch",
      );
      await services.player.open({
        id: row?.id || id,
        kind,
        mode,
        startSeconds,
        title: row?.title || "LightCity video",
      });
      restoring = false;
      if (!disposed) {
        update(services.player.current);
        refreshTitle();
      }
    } catch {
      restoring = false;
      if (!disposed)
        status.textContent = "Unable to open this recording. If it is private, use the link shared with you.";
    } finally {
      loading.hidden = true;
    }
  }

  function relatedRow({ item, reason, type }) {
    const isVideo = type === "video",
      isArchive = type === "archive",
      label = isArchive
        ? "audio"
        : isVideo
          ? "video"
          : item.kind === "Summary"
            ? "summary"
            : "article",
      resourceUrl = isArchive
        ? (item.collection === "songs"
            ? "https://lightcityfellowship.com/v2/watch/?kind=archive&mode=audio&v="
            : "https://lightcityfellowship.com/Listen/?archive=") + encodeURIComponent(item.id)
        : isVideo
          ? "https://lightcityfellowship.com/Watch/?v=" +
            encodeURIComponent(item.id)
          : new URL(item.url, "https://lightcityfellowship.com").href;
    const row = document.createElement("article"),
      imageLink = document.createElement("a"),
      img = document.createElement("img"),
      body = document.createElement("div"),
      name = document.createElement("a"),
      bottom = document.createElement("div"),
      why = document.createElement("small"),
      more = document.createElement("details"),
      toggle = document.createElement("summary"),
      panel = document.createElement("div");
    row.className = "lc-v2-related-row";
    imageLink.className = "lc-related-image";
    if (isVideo || isArchive) {
      imageLink.dataset.lcDurationId = item.id;
      if (item.durationSeconds)
        imageLink.dataset.lcDurationSeconds = item.durationSeconds;
    }
    imageLink.href = isArchive
      ? (item.collection === "songs" ? "/v2/watch/?kind=archive&mode=audio&v=" : "/Listen/?archive=") + encodeURIComponent(item.id)
      : isVideo
        ? "/Watch/?v=" + encodeURIComponent(item.id)
        : "/v2/read/?url=" + encodeURIComponent(item.url);
    name.href = imageLink.href;
    name.className = "lc-related-title";
    name.textContent = item.title;
    if (isArchive) {
      const cover = document.createElement("span"),
        coverName = document.createElement("strong"),
        coverLabel = document.createElement("small");
      cover.className = "lc-related-archive-cover";
      coverLabel.textContent = item.collection === "songs" ? "LIGHTCITY · SONGS" : "LIGHTCITY · MESSAGE ARCHIVE";
      coverName.textContent = item.series || item.group || "Older messages";
      cover.append(coverLabel, coverName);
      imageLink.append(cover);
    } else {
      img.src = isVideo
        ? "https://i.ytimg.com/vi/" + item.id + "/mqdefault.jpg"
        : "/images/share/" +
          (item.kind === "Summary" ? "summary" : "article") +
          ".png";
      img.alt = "";
      img.loading = "lazy";
      imageLink.append(img);
    }
    body.className = "lc-related-body";
    bottom.className = "lc-related-meta";
    why.className = "lc-related-reason";
    why.textContent =
      reason === "date"
        ? "Suggested by date"
        : reason === "explicit"
          ? "Linked resource"
          : reason === "random" ? (isVideo ? "Recommended video" : item.kind === "Summary" ? "Recommended summary" : "Recommended article") : "Suggested by title";
    more.className = "lc-library-menu lc-related-menu";
    toggle.setAttribute("aria-label", "More actions for " + item.title);
    toggle.textContent = "⋮";
    panel.className = "lc-browse-menu-options";
    const action = (text, icon, fn) =>
      panel.append(
        menuButton(document, text, icon, async () => {
          more.open = false;
          try {
            await fn();
          } catch {
            status.textContent =
              "Unable to complete this action. Please try again.";
          }
        }),
      );
    if (!isArchive)
      action("Save " + label + " for later", "save", async () => {
        if (isVideo) {
          const { toggleSavedVideo } = await import(
            "./save-video.mjs?v=app-v2-1"
          );
          const saved = await toggleSavedVideo({
            services,
            id: item.id,
            title: item.title,
          });
          status.textContent = saved
            ? "Saved to your library."
            : "Removed from saved items.";
        } else {
          const study = await services.getStudy(),
            id = await study.idFor(item.url);
          study.save(id, !study.store.saved(id));
          status.textContent = study.store.saved(id)
            ? "Saved to your library."
            : "Removed from saved items.";
        }
      });
    action("Share", "share", async () => {
      if (navigator.share)
        await navigator.share({ title: item.title, url: resourceUrl });
      else {
        await navigator.clipboard.writeText(resourceUrl);
        status.textContent = "Link copied.";
      }
    });
    action("Copy link", "copy", async () => {
      await navigator.clipboard.writeText(resourceUrl);
      status.textContent = "Link copied.";
    });
    action("Settings", "settings", async () => services.openSettings?.());
    if (!isArchive)
      action("Save to playlist", "playlist", async () => {
        const hub = await services.getHub();
        if (!hub.canUseCollections) {
          status.textContent = "Playlists are currently unavailable.";
          return;
        }
        await hub.choosePlaylist(
          isVideo
            ? { type: "media", id: item.id, mode: "video" }
            : {
                type: "reading",
                id: await (await services.getStudy()).idFor(item.url),
              },
        );
      });
    more.append(toggle, panel);
    bottom.append(why, more);
    body.append(name, bottom);
    row.append(imageLink, body);
    return row;
  }
  async function loadRelated(state) {
    const ticket = ++relatedRevision;
    related.hidden = true;
    relatedList.replaceChildren();
    if (!state) return;
    try {
      const [catalogue, core] = await Promise.all([
        services.resources.get("publications").catch(() => ({ publications: [] })),
        import("/script/study-core.mjs?v=related-topic-2"),
      ]);
      if (
        disposed ||
        ticket !== relatedRevision ||
        typeof core.relatedResources !== "function"
      )
        return;
      const session = services.session.state,
        visible =
          accountVideos(services.api, session),
        videos = new Map(
          visible.filter((v) => v.id && v.title).map((v) => [v.id, v.title]),
        );
      const current = {
          id: state.id,
          title: state.title,
          videoIds: state.kind === "archive" ? [] : [state.id],
        },
        matched = core.relatedResources(
          current,
          catalogue.publications || [],
          videos,
        );
      const candidates = [
        ...(matched.reading || [])
          .filter((row) => row.entry?.url)
          .map((row) => ({ item: row.entry, reason: row.reason, type: "reading", score: row.score })),
        ...(matched.media || [])
          .filter((item) => item.id !== state.id)
          .map((item) => ({ item, reason: item.reason, type: "video", score: item.score, exactTopic: item.exactTopic })),
      ];
      const recommendations = [];
      const excludedVideos = new Set([state.id, ...candidates
        .filter(candidate => candidate.type === "video")
        .map(candidate => candidate.item.id)]);
      const excludedReadings = new Set(candidates
        .filter(candidate => candidate.type === "reading")
        .map(candidate => candidate.item.url));
      const recommendedVideos = [...new Map(visible.filter(video =>
        /^[A-Za-z0-9_-]{11}$/.test(video.id) && video.title && !excludedVideos.has(video.id),
      ).map(video => [video.id, video])).values()];
      const readings = [...new Map((catalogue.publications || []).filter(reading =>
        ["Article", "Summary"].includes(reading.kind) &&
        reading.title && reading.url && !excludedReadings.has(reading.url),
      ).map(reading => [reading.url, reading])).values()];
      const pools = [
        { type: "video", items: recommendedVideos },
        { type: "reading", items: readings.filter(item => item.kind === "Article") },
        { type: "reading", items: readings.filter(item => item.kind === "Summary") },
      ];
      for (const { items } of pools) {
        for (let index = items.length - 1; index > 0; index--) {
          const other = Math.floor(Math.random() * (index + 1));
          [items[index], items[other]] = [items[other], items[index]];
        }
      }
      while (pools.some(({ items }) => items.length)) {
        for (const { type, items } of pools) {
          if (!items.length) continue;
          const item = items.pop();
          recommendations.push({ item, reason: "random", type });
        }
      }
      function renderRelated() {
        const ranked = core.rankRelatedCandidates(candidates);
        const fragment = document.createDocumentFragment();
        // Keep the strongest matches first and add one recommendation after each three related items.
        let recommendationIndex = 0;
        for (const [index, candidate] of ranked.entries()) {
          fragment.append(relatedRow(candidate));
          if ((index + 1) % 3 === 0 && recommendationIndex < recommendations.length)
            fragment.append(relatedRow(recommendations[recommendationIndex++]));
        }
        for (const candidate of recommendations.slice(recommendationIndex))
          fragment.append(relatedRow(candidate));
        relatedList.replaceChildren(fragment);
        related.hidden = !ranked.length && !recommendations.length;
      }
      renderRelated();
      // Archive lookup is independent so a slow or unavailable archive never holds up the other suggestions.
      void services.resources
        .get("archive")
        .then((archive) => {
          if (disposed || ticket !== relatedRevision || !Array.isArray(archive))
            return;
          const rows = new Map(
            archive
              .filter(
                (row) =>
                  /^[a-f0-9]{32}$/.test(row.id || "") &&
                  row.id !== state.id &&
                  typeof row.title === "string",
              )
              .map((row) => [row.id, row]),
          );
          const suggestions =
            core.relatedResources(
              current,
              [],
              new Map([...rows].map(([id, row]) => [id, row.title])),
            ).media || [];
          const ignored = new Set([
            "lightcity",
            "fellowship",
            "teaching",
            "sunday",
            "meeting",
            "prayer",
            "worship",
            "study",
            "messages",
            "message",
            "reading",
            "summary",
            "part",
            "program",
            "video",
            "audio",
            "archive",
          ]);
          const words = (text) =>
            new Set(
              (
                String(text || "")
                  .toLowerCase()
                  .match(/[a-z]{5,}/g) || []
              ).filter((word) => !ignored.has(word)),
            );
          const own = words(state.title),
            chosen = new Set(suggestions.map((item) => item.id));
          const titleMatches = [...rows.values()]
            .map((row) => ({
              id: row.id,
              score: [...words(row.title)].filter((word) => own.has(word))
                .length,
              reason: "title",
            }))
            .filter((row) => row.score > 0 && !chosen.has(row.id))
            .sort((a, b) => b.score - a.score);
          for (const match of [...suggestions, ...titleMatches]) {
            const item = rows.get(match.id);
            if (item) candidates.push({
              item,
              reason: match.reason,
              type: "archive",
              score: match.score,
            });
          }
          renderRelated();
        })
        .catch(() => {});
    } catch {
      if (ticket === relatedRevision) related.hidden = true;
    }
  }

  const savedSongs = songStore(services.session);
  let songIds = new Set(), songDetails = new Map(), lastSongRecorded = "", songCatalogueReady = false;
  void import("/script/audio-archive-api.mjs?v=songs-1").then(m => m.songRecordings()).then(rows => { songCatalogueReady = true; songIds = new Set(rows.map(r => r.id)); songDetails = new Map(rows.map(r => [r.id,r])); if (!disposed) update(services.player.current); }).catch(() => {});
  const isSong = state => state?.kind === "archive" && songIds.has(state.id);
  function update(state) {
    if (disposed) return;
    if (
      state &&
      (!restoring || state.id === desired) &&
      document.location.pathname.replace(/\/+$/, "") === "/v2/watch"
    ) {
      if (state.kind !== "archive" || songCatalogueReady) {
        services.markBottomNavigation?.(
          isSong(state) ? "/v2/songs" : state.kind === "archive" || state.mode === "audio" ? "/v2/audio" : "/v2/videos", "/v2/watch",
        );
      }
      const next = new URL(document.location.href);
      next.searchParams.set("v", state.id);
      next.searchParams.delete("access");
      next.searchParams.set("mode", state.mode);
      if (!restoring) next.searchParams.delete("t");
      if (state.kind === "archive") next.searchParams.set("kind", "archive");
      else next.searchParams.delete("kind");
      if (next.href !== document.location.href)
        window.history.replaceState(window.history.state, "", next.href);
    }
    if (isSong(state) && state.id !== lastSongRecorded) { try { savedSongs.record(state.id,state.title); lastSongRecorded = state.id; } catch {} }
    if (!state) lastSongRecorded = "";
    feedbackView?.setVideo(isSong(state) ? null : state);
    title.textContent = state?.title || "Now playing";
    songAuthor.hidden = !isSong(state); songAuthor.textContent = isSong(state) ? (songDetails.get(state.id)?.author || "LightCity") : "";
    const hasAudio = state?.kind === "video" && (state.mode === "audio" || services.durations?.hasAudio(state.id));
    actions.hidden = !hasAudio;
    watch.hidden = listen.hidden = !hasAudio;
    if(state?.mode!=="audio")titleRow.querySelector(".lc-offline-indicator")?.remove();
    const teachingAudio = state?.kind === "video" && services.durations?.hasRecordedAudio(state.id);
    offlineDownload.hidden = deviceDownload.hidden = !(teachingAudio || (isSong(state) && songDetails.get(state.id)?.visibility !== "members"));
    const videoMode = state?.mode === "video";
    const downloadLabel = videoMode ? "Download audio for offline listening" : "Download for offline listening";
    deviceDownload.querySelector("span:last-child").textContent = videoMode ? "Download audio to device" : "Download to device";
    if(teachingAudio) {
      offlineDownload.querySelector("span:last-child").textContent = downloadLabel;
      void import("./offline-library.mjs?v=6").then(module=>module.showDownloadState("audio:"+state.id,offlineDownload,titleRow,downloadLabel)).catch(()=>{});
    }
    if (isSong(state)) {
      const songId = state.id;
      void import("./offline-library.mjs?v=6").then(module=>module.getDownload("song:"+songId)).then(saved=>{
        if (!disposed && services.player.current?.id===songId) {
          const identity=document.querySelector(".lc-song-player-copy");
          if(identity)void import("./offline-library.mjs?v=6").then(module=>module.showDownloadState("song:"+songId,offlineDownload,identity,"Download for offline listening"));
          else offlineDownload.querySelector("span:last-child").textContent = saved ? "Downloaded for offline" : "Download for offline listening";
        }
      }).catch(()=>{});
    }
    save.hidden = state?.kind === "archive" && !isSong(state);
    playlist.hidden = state?.kind === "archive" && !isSong(state);
    watch.disabled = listen.disabled = save.disabled = !state;
    share.disabled = copy.disabled = !state;
    save.querySelector("span:last-child").textContent = isSong(state)
      ? (savedSongs.saved(state.id) ? "Remove saved song" : "Save song for later")
      : state && window.LightCityVideos?.saved(state.id)
        ? "Remove saved " + (state.mode === "audio" ? "audio" : "video")
        : "Save " +
          (state?.mode === "audio" ? "audio" : "video") +
          " for later";
    menuToggle.setAttribute(
      "aria-label",
      "More " + (state?.mode === "audio" ? "audio" : "video") + " actions",
    );
    watch.setAttribute("aria-pressed", String(state?.mode === "video"));
    listen.setAttribute("aria-pressed", String(state?.mode === "audio"));
    status.textContent = state
      ? ""
      : restoring
        ? "Loading video…"
        : "Choose a recording to start listening or watching.";
    help.hidden = !state || state.mode !== "video";
    if ((state?.id || "") !== lastId) {
      lastId = state?.id || "";
      void timestampSearch.setVideo(state, {
        live: !!(state && window.LightCityLiveStatus?.isLive?.(state.id)),
      });
      void loadRelated(state);
    }
  }
  async function choose(mode) {
    const item = services.player.current;
    if (!item) return;
    watch.disabled = listen.disabled = true;
    status.textContent = "Switching…";
    try {
      await services.player.open({ ...item, mode });
      if (!disposed) status.textContent = "";
    } catch {
      if (!disposed) {
        update(services.player.current);
        status.textContent = "Unable to switch playback. Please try again.";
      }
    } finally {
      if (!disposed)
        watch.disabled = listen.disabled = !services.player.current;
    }
  }
  save.onclick = () => {
    const item = services.player.current;
    if (!item) return;
    save.disabled = true;
    if (isSong(item)) { try { const wanted = !savedSongs.saved(item.id); savedSongs.set(item.id,item.title,wanted); update(item); status.textContent = wanted ? "Song saved for later." : "Song removed from saved items."; } catch { status.textContent = "Unable to save this song."; } finally { save.disabled = false; } return; }
    void import("./save-video.mjs?v=app-v2-1")
      .then(({ toggleSavedVideo }) =>
        toggleSavedVideo({ services, id: item.id, title: item.title }),
      )
      .then((saved) => {
        save.querySelector("span:last-child").textContent = saved
          ? "Remove saved " + (item.mode === "audio" ? "audio" : "video")
          : "Save " +
            (item.mode === "audio" ? "audio" : "video") +
            " for later";
      })
      .catch(() => {
        status.textContent = "Unable to save this recording.";
      })
      .finally(() => {
        if (!disposed) save.disabled = false;
      });
  };
  function shareUrl(item) {
    const base = "https://lightcityfellowship.com";
    return item.kind === "archive"
      ? base + "/v2/watch/?kind=archive&mode=audio&v=" + encodeURIComponent(item.id)
      : base +
          "/Watch/?v=" +
          encodeURIComponent(item.id) +
          (item.mode === "audio" ? "&mode=audio" : "");
  }
  async function copyLink() {
    const item = services.player.current;
    if (!item) return;
    menu.open = false;
    try {
      await navigator.clipboard.writeText(shareUrl(item));
      status.textContent = "LightCity link copied.";
    } catch {
      status.textContent = "Could not copy the link. Please try again.";
    }
  }
  settings.onclick = () => {
    menu.open = false;
    services.openSettings?.();
  };
  copy.onclick = () => void copyLink();
  share.onclick = () => {
    const item = services.player.current;
    if (!item) return;
    if (!navigator.share) {
      void copyLink();
      return;
    }
    menu.open = false;
    void navigator
      .share({ title: item.title, text: item.title, url: shareUrl(item) })
      .catch((error) => {
        if (error.name !== "AbortError")
          status.textContent = "Use Copy link to share this recording.";
      });
  };
  playlist.onclick = () => {
    const item = services.player.current;
    if (!item) return;
    menu.open = false;
    void services
      .getHub()
      .then((hub) => {
        if (!hub.canUseCollections) {
          status.textContent = "Playlists are currently unavailable.";
          return;
        }
        return hub.choosePlaylist(isSong(item) ? {type:"song",id:item.id} : {
          type: "media", id: item.id, mode: item.mode,
        });
      })
      .catch(() => {
        status.textContent = "Unable to open playlists.";
      });
  };
  watch.onclick = () => void choose("video");
  listen.onclick = () => void choose("audio");
  const updateRelated = () => void loadRelated(services.player.current);
  return {
    element,
    activate() {
      document.body.classList.remove("desktop-rail-expanded");
      const toggle = document.getElementById("desktop-menu");
      if (toggle) {
        toggle.setAttribute("aria-expanded", "false");
        toggle.setAttribute("aria-label", "Expand navigation");
      }
      document.body.classList.add("lc-v2-watch-active");
      document.body.classList.remove("lc-v2-watch-pending");
      unsubscribe = services.player.subscribe(update);
      window.addEventListener("lightcity-live-status", refreshTitle);
      window.addEventListener("lightcity-audio-availability", refreshTitle);
      window.addEventListener("lightcity-members-changed", refreshTitle);
      void import("/script/live-status.mjs")
        .then((module) => module.getLiveRecordings())
        .then(refreshTitle)
        .catch(() => {});
      void restoreFromURL();
      void import("./stream-feedback-view.mjs?v=live-viewers-1")
        .then(({ createStreamFeedback }) => {
          if (disposed) return;
          feedbackView = createStreamFeedback({ document, window, services });
          help.after(feedbackView.element);
          feedbackView.setVideo(isSong(services.player.current) ? null : services.player.current);
        })
        .catch(() => {});
      window.addEventListener("resize", positionPlayer);
      element
        .closest("main")
        ?.addEventListener("scroll", positionPlayer, { passive: true });
      window.addEventListener("lightcity-publications-updated", updateRelated);
      if (typeof ResizeObserver === "function") {
        observer = new ResizeObserver(positionPlayer);
        observer.observe(slot);
      }
      positionPlayer();
    },
    dispose() {
      disposed = true;
      ++relatedRevision;
      unsubscribe?.();
      timestampSearch.dispose();
      feedbackView?.dispose();
      observer?.disconnect();
      window.removeEventListener("lightcity-live-status", refreshTitle);
      window.removeEventListener("lightcity-audio-availability", refreshTitle);
      window.removeEventListener("lightcity-members-changed", refreshTitle);
      window.removeEventListener("resize", positionPlayer);
      element.closest("main")?.removeEventListener("scroll", positionPlayer);
      window.removeEventListener(
        "lightcity-publications-updated",
        updateRelated,
      );
      document.body.classList.remove("lc-v2-watch-active");
      document.body.style.removeProperty("--watch-left");
      document.body.style.removeProperty("--watch-width");
      document.body.style.removeProperty("--watch-top");
    },
  };
}
