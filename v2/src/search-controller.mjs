import {accountVideos} from "./shared-video-library.mjs";
import { menuButton } from "./content-menu.mjs";
export function searchScope(pathname) {
  const path = String(pathname || "")
    .replace(/\/+$/, "")
    .toLowerCase();
  return (
    {
      "/v2/videos": "video",
      "/v2/watch": "video",
      "/v2/audio": "audio",
      "/v2/songs": "songs",
      "/v2/articles": "Article",
      "/v2/summaries": "Summary",
    }[path] || "all"
  );
}
export function searchLabels(scope) {
  return {
    video: {
      title: "Search videos",
      description: "Video titles and categories",
      placeholder: "Search videos...",
    },
    audio: {
      title: "Search audio",
      description: "Audio titles and categories",
      placeholder: "Search audio...",
    },
    songs: { title: "Search songs", description: "Search LightCity songs", placeholder: "Search songs..." },
    Article: {
      title: "Search articles",
      description: "Article titles, text and categories",
      placeholder: "Search articles...",
    },
    Summary: {
      title: "Search summaries",
      description: "Summary titles, text and categories",
      placeholder: "Search summaries...",
    },
    all: {
      title: "Search all resources",
      description: "Search videos, audio, songs, articles and summaries",
      placeholder: "Search all resources...",
    },
  }[scope];
}
export function createSearchController({ document, services, api }) {
  const dialog = document.querySelector("#search-dialog"),
    heading = dialog.querySelector("h2"),
    input = document.querySelector("#search-input"),
    status = document.querySelector("#search-status"),
    results = document.querySelector("#search-results"),
    close = document.querySelector("#search-close"),
    description = document.createElement("p");
  description.className = "lc-v2-search-description";
  heading.after(description);
  close.textContent = "×";
  close.setAttribute("aria-label", "Close search");
  let timer = null,
    revision = 0,
    catalogue = null,
    indexPromise = null,
    audioPromise = null,
    scope = "all";
  const canonical = (value) => {
    try {
      const url = new URL(value, document.location.origin);
      return url.origin === document.location.origin
        ? url.pathname + url.search
        : null;
    } catch {
      return null;
    }
  };
  const normalize = (value) =>
    String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase();
  async function getIndex() {
    indexPromise ??= fetch("/search-home.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) =>
        Array.isArray(data?.publications) ? data.publications : [],
      )
      .catch(() => []);
    return indexPromise;
  }
  async function getAudio() {
    if (typeof api.getAudio !== "function") return [];
    audioPromise ??= (async () => {
      await api.ready;
      const [recordings, live, core] = await Promise.all([
        api.getAudio().catch(() => null),
        typeof api.getLiveAudio === "function"
          ? api.getLiveAudio().catch(() => null)
          : null,
        import("/script/audio-library-core.mjs?v=daily-titles-1"),
      ]);
      const state = services.session.state;
      return core.audioLibrary({
        publicVideos: api.publicLibrary || [],
        memberVideos: state.user ? accountVideos(api,state) : null,
        recordings: recordings?.recordings || [],
        live: live?.recordings || [],
      });
    })().catch(() => []);
    return audioPromise;
  }
  const timed = (promise, ms) =>
    Promise.race([
      promise,
      new Promise((resolve) => setTimeout(() => resolve([]), ms)),
    ]);
  async function render() {
    const ticket = ++revision,
      query = normalize(input.value).trim();
    results.replaceChildren();
    if (!query) {
      status.textContent = description.textContent;
      return;
    }
    status.textContent = "Searching…";
    try {
      const needsReading = ["all", "Article", "Summary"].includes(scope),
        needsAudio = ["all", "audio", "songs"].includes(scope);
      const offline = await import("./offline-library.mjs?v=6");
      const saved = await offline.downloads().catch(()=>[]);
      const archiveApi = needsAudio && navigator.onLine ? import("/script/audio-archive-api.mjs?v=songs-1") : null;
      const [data, index, audios, archive, songs, quizData] = await Promise.all([
        needsReading && navigator.onLine
          ? catalogue
            ? Promise.resolve(catalogue)
            : services.resources.get("publications").catch(()=>null)
          : null,
        needsReading && navigator.onLine ? getIndex() : [],
        needsAudio && navigator.onLine && scope !== "songs" ? timed(getAudio(), scope === "audio" ? 8000 : 1500) : [],
        archiveApi && scope !== "songs"
          ? timed(archiveApi.then(module=>module.archiveRecordings()).catch(()=>[]),scope === "all" ? 6000 : 8000)
          : [],
        archiveApi && (scope === "all" || scope === "songs")
          ? archiveApi.then(module=>module.songRecordings()).catch(()=>[])
          : [],
        scope === "all" && navigator.onLine && typeof api.learning === "function"
          ? timed(
              api.learning({}).catch(() => null),
              1500,
            )
          : null,
      ]);
      if (ticket !== revision) return;
      if (data) catalogue = data;
      const state = services.session.state,
        videos =
          accountVideos(api,state),
        terms = query.split(/\s+/).filter(Boolean),
        matches = (text) =>
          terms.every((word) => normalize(text).includes(word));
      const merge = (remote, local, key) => [...new Map([...remote,...local].map(item=>[key(item),item])).values()];
      const savedReadings=saved.filter(item=>item.kind==="Article"||item.kind==="Summary");
      const savedAudio=saved.filter(item=>item.kind==="Audio").map(item=>({...item,id:item.key.slice(6),videoId:item.key.slice(6),durationSeconds:item.duration}));
      const savedSongs=saved.filter(item=>item.kind==="Song").map(item=>({...item,id:item.key.slice(5),collection:"songs",durationSeconds:item.duration}));
      const metadata = new Map(
          index.map((item) => [canonical(item.url), item]),
        ),
        readings = merge(data?.publications || [],savedReadings,item=>canonical(item.url))
          .filter(
            (item) =>
              ["Article", "Summary"].includes(item.kind) &&
              (scope === "all" || item.kind === scope),
          )
          .filter((item) => {
            const extra = metadata.get(canonical(item.url));
            return matches(
              [
                item.title,
                item.categories,
                item.tags,
                extra?.text,
                extra?.categories,
                extra?.tags,
                item.blocks?.map(block=>block.text).join(" "),
              ].join(" "),
            );
          });
      const media = ["all", "video"].includes(scope)
        ? videos
            .filter(
              (item) =>
                typeof item.title === "string" &&
                matches([item.title, item.category].join(" ")),
            )
        : [];
      const audio = needsAudio && scope !== "songs"
        ? merge(audios,savedAudio,item=>item.videoId||item.id)
            .filter((item) => matches([item.title, item.category].join(" ")))
        : [];
      const older = needsAudio
        ? merge([...(Array.isArray(archive) ? archive : []),...songs],savedSongs,item=>item.id)
            .filter(
              (item) =>
                /^[a-f0-9]{32}$/.test(item.id || "") &&
                (scope === "all" || (scope === "songs" ? item.collection === "songs" : item.collection !== "songs")) &&
                matches(
                  [item.title, item.author, item.group, item.year, item.series].join(" "),
                ),
            )
        : [];
      const quizzes = (
        Array.isArray(quizData?.resources) ? quizData.resources : []
      )
        .filter(
          (item) =>
            item.kind === "Quiz" &&
            /^[a-zA-Z0-9_-]{1,100}$/.test(item.id || "") &&
            matches([item.title, item.category, item.description].join(" ")),
        );
      function createResult({
        kind,
        title,
        url,
        onOpen,
        excerpt,
        videoId,
        mode,
        readingUrl,
        duration,
        downloadKey,
      }) {
        const row = document.createElement("article"),
          body = document.createElement("div"),
          label = document.createElement("span"),
          link = document.createElement(onOpen ? "button" : "a"),
          menu = document.createElement("details"),
          toggle = document.createElement("summary"),
          panel = document.createElement("div");
        row.className = "lc-search-result";
        body.className = "lc-search-result-body";
        label.className = "lc-search-result-kind";
        label.textContent = kind;
        link.className = "lc-search-result-title";
        link.setAttribute("aria-label", kind + " · " + title);
        link.textContent = title;
        if (onOpen) {
          link.type = "button";
          link.onclick = onOpen;
        } else {
          link.href = url;
          link.onclick = event => {
            dialog.close();
            if(downloadKey && !navigator.onLine){event.preventDefault();void offline.openDownloaded(downloadKey);}
          };
        }
        body.append(label, link);
        if(downloadKey)void offline.showDownloadState(downloadKey,null,body).catch(()=>{});
        if (videoId || duration) {
          const length = document.createElement("span");
          length.className = "lc-search-duration";
          length.dataset.lcDurationId = videoId || "archive";
          if (duration) length.dataset.lcDurationSeconds = duration;
          body.append(length);
        }
        if (excerpt) {
          const text = document.createElement("p");
          text.className = "lc-search-result-excerpt";
          const compact = String(excerpt).replace(/\s+/g, " ").trim(),
            at = normalize(compact).indexOf(query),
            start = Math.max(0, at - 45);
          text.textContent =
            (start ? "…" : "") +
            compact.slice(start, start + 170) +
            (compact.length > start + 170 ? "…" : "");
          body.append(text);
        }
        menu.className = "lc-search-result-menu";
        toggle.setAttribute("aria-label", "More actions for " + title);
        toggle.textContent = "⋮";
        panel.className = "lc-search-result-menu-panel";
        menu.append(toggle, panel);
        const action = (text, icon, run) => {
          const button = menuButton(document, text, icon, async () => {
            menu.open = false;
            try {
              await run();
            } catch {
              status.textContent =
                "Unable to complete this action. Please try again.";
            }
          });
          panel.append(button);
        };
        if (videoId)
          action(
            "Save " + (mode === "audio" ? "audio" : "video") + " for later",
            "save",
            async () => {
              const { toggleSavedVideo } = await import(
                "./save-video.mjs?v=app-v2-1"
              );
              const saved = await toggleSavedVideo({
                services,
                id: videoId,
                title,
              });
              status.textContent = saved
                ? "Saved to your library."
                : "Removed from saved items.";
            },
          );
        if (readingUrl)
          action(
            "Save " +
              (kind === "SUMMARY" ? "summary" : "article") +
              " for later",
            "save",
            async () => {
              const study = await services.getStudy(),
                id = await study.idFor(readingUrl);
              study.save(id, !study.store.saved(id));
              status.textContent = study.store.saved(id)
                ? "Saved to your library."
                : "Removed from saved items.";
            },
          );
        const shareUrl = new URL(
          readingUrl ||
            url ||
            "/Watch/?v=" +
              encodeURIComponent(videoId) +
              (mode === "audio" ? "&mode=audio" : ""),
          document.location.origin,
        ).href;
        action("Share", "share", async () => {
          if (navigator.share) await navigator.share({ title, url: shareUrl });
          else {
            await navigator.clipboard.writeText(shareUrl);
            status.textContent = "Link copied.";
          }
        });
        action("Copy link", "copy", async () => {
          await navigator.clipboard.writeText(shareUrl);
          status.textContent = "Link copied.";
        });
        action("Settings", "settings", async () => {
          dialog.close();
          services.openSettings?.();
        });
        if (videoId || readingUrl)
          action("Save to playlist", "playlist", async () => {
            const hub = await services.getHub();
            if (!hub.canUseCollections) {
              status.textContent = "Playlists are currently unavailable.";
              return;
            }
            const detail = videoId
              ? { type: "media", id: videoId, mode: mode || "video" }
              : {
                  type: "reading",
                  id: await (await services.getStudy()).idFor(readingUrl),
                };
            await hub.choosePlaylist(detail);
          });
        row.append(body, menu);
        results.append(row);
      }
      const openMedia = (item, mode, kind) => {
        const id = kind === "archive" ? item.id : item.videoId || item.id,
          label =
            kind === "archive"
              ? item.collection === "songs" ? "SONG" : "OLDER AUDIO"
              : mode === "audio"
                ? "AUDIO"
                : "VIDEO",
          url =
            kind === "archive"
              ? (item.collection === "songs" ? "/v2/watch/?kind=archive&mode=audio&v=" : "/Listen/?archive=") + encodeURIComponent(id)
              : "/Watch/?v=" +
                encodeURIComponent(id) +
                (mode === "audio" ? "&mode=audio" : "");
        createResult({
          kind: label,
          title: item.title,
          url,
          videoId: kind === "archive" ? null : id,
          duration: item.durationSeconds || item.duration,
          downloadKey: kind === "archive" && item.collection === "songs" ? "song:"+id : kind !== "archive" && mode === "audio" ? "audio:"+id : null,
          mode,
          onOpen: () =>
            void Promise.resolve()
              .then(() => {
                dialog.close();
                return services.openWatch({
                  id,
                  mode,
                  ...(kind === "archive" ? { kind: "archive" } : {}),
                });
              })
              .catch(() => {
                status.textContent = "Could not open this recording.";
              }),
        });
      };
      for (const video of media) openMedia(video, "video");
      for (const row of audio) openMedia(row, "audio");
      for (const row of older) openMedia(row, "audio", "archive");
      for (const quiz of quizzes)
        createResult({
          kind: "QUIZ",
          title: quiz.title,
          url: "/v2/quiz/?id=" + encodeURIComponent(quiz.id),
        });
      for (const item of readings) {
        const target = canonical(item.url);
        if (!target) continue;
        const extra = metadata.get(target);
        createResult({
          kind: item.kind.toUpperCase(),
          title: item.title,
          url: "/v2/read/?url=" + encodeURIComponent(target),
          readingUrl: target,
          downloadKey: "reading:"+new URL(target,location.origin).pathname,
          excerpt: extra?.text,
        });
      }
      const count =
        media.length +
        audio.length +
        older.length +
        readings.length +
        quizzes.length;
      status.textContent = count
        ? count + (count === 1 ? " result" : " results")
        : "No results found.";
    } catch {
      if (ticket === revision)
        status.textContent = "Unable to search right now. Please try again.";
    }
  }
  const applyScope = () => {
    scope =
      services.searchScope ||
      searchScope(
        services.router.currentURL?.pathname || document.location.pathname,
      );
    const labels = searchLabels(scope);
    heading.textContent = labels.title;
    description.textContent = labels.description;
    input.setAttribute("aria-label", labels.title);
    input.placeholder = labels.placeholder;
  };
  const updated = () => {
    if (dialog.open) void render();
  };
  const scopeChanged = () => {
    if (dialog.open) {
      applyScope();
      void render();
    }
  };
  window.addEventListener("lightcity-publications-updated", updated);
  window.addEventListener("online",updated);
  window.addEventListener("offline",updated);
  window.addEventListener("lightcity-search-scope-changed", scopeChanged);
  input.oninput = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void render(), 120);
  };
  close.onclick = () => dialog.close();
  const unsubscribe = services.session.subscribe(() => {
    catalogue = null;
    audioPromise = null;
    ++revision;
    results.replaceChildren();
    if (dialog.open) void render();
  });
  return {
    open() {
      applyScope();
      dialog.showModal();
      input.focus();
      void render();
    },
    destroy() {
      ++revision;
      clearTimeout(timer);
      unsubscribe();
      window.removeEventListener("lightcity-publications-updated", updated);
      window.removeEventListener("online",updated);
      window.removeEventListener("offline",updated);
      window.removeEventListener(
        "lightcity-search-scope-changed",
        scopeChanged,
      );
      input.oninput = close.onclick = null;
    },
  };
}
