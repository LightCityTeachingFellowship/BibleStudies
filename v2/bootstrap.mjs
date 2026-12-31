import { installConnectionStatus } from "./src/connection-status.mjs?v=1";
import { configureSongSync, songStore } from "./src/song-saved.mjs?v=sync-2";
import { createDurationService } from "./src/durations.mjs?v=availability-1";
import { createCalendarCache, currentCalendarMonth } from "./src/calendar-cache.mjs?v=calendar-fast-1";
import { createApplication } from "./src/application.mjs?v=offline-routing-1";
import { createLightCitySessionAdapter } from "./src/lightcity-session-adapter.mjs?v=app-v2-1";
import { createHomeView } from "./src/home-view.mjs?v=continue-width-2";
import { createLazyView } from "./src/lazy-view.mjs?v=app-v2-1";
import { createLinkRouter } from "./src/link-router.mjs?v=shared-video-1";
import { installStartupGate } from "./src/startup-gate.mjs?v=shared-video-1";
// Keep Android's phone bars in step with the selected website theme.
if (globalThis.androidBridge && globalThis.Capacitor?.nativePromise) {
  void import("/script/native/capacitor-core.mjs")
    .then(({ Capacitor, registerPlugin }) => {
      if (!Capacitor.isPluginAvailable("LightCitySystemBars")) return;
      const bars = registerPlugin("LightCitySystemBars");
      let last = "";
      const sync = () => {
        const theme =
          document.documentElement.dataset.theme === "light" ? "light" : "dark";
        const color = getComputedStyle(document.body).backgroundColor.match(
          /\d+(?:\.\d+)?/g,
        );
        const background =
          color?.length >= 3
            ? "#" +
              color
                .slice(0, 3)
                .map((x) =>
                  Math.max(0, Math.min(255, Math.round(Number(x))))
                    .toString(16)
                    .padStart(2, "0"),
                )
                .join("")
            : theme === "light"
              ? "#f6f6f6"
              : "#080808";
        const key = theme + background;
        if (key === last) return;
        last = key;
        bars.setTheme({ theme, background }).catch(() => {
          last = "";
        });
      };
      new MutationObserver(sync).observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-theme", "style", "class"],
      });
      window.addEventListener("pageshow", sync);
      sync();
    })
    .catch(() => {});
}
// Capture the browser install prompt even if device features load later.
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  window.LightCityDeferredInstallPrompt = event;
});
window.addEventListener("appinstalled", () => {
  window.LightCityDeferredInstallPrompt = null;
});
// Render the shell immediately; authentication begins in parallel and playback
// modules are loaded only when the listener opens a recording.
let bundledPublicVideos = [];
try {
  const data = JSON.parse(
    document.getElementById("lc-public-video-data")?.textContent || "{}",
  );
  bundledPublicVideos = Object.entries(data)
    .filter(
      ([id, title]) =>
        /^[A-Za-z0-9_-]{11}$/.test(id) && typeof title === "string",
    )
    .map(([id, title]) => ({ id, title, visibility: "public" }));
} catch {}
let memberBootError = null;
const memberModule = import("/script/members-v2.js?v=shared-video-1")
  .then(() => window.LightCityMembers)
  .catch((error) => {
    memberBootError = error;
    throw error;
  });
const api = new Proxy(
  {},
  {
    get(_target, key) {
      if (key === "ready") return memberModule.then((member) => member.ready);
      if (key === "error" && memberBootError) return memberBootError;
      if (key === "publicLibrary")
        return Array.isArray(window.LightCityMembers?.publicLibrary)
          ? window.LightCityMembers.publicLibrary
          : bundledPublicVideos;
      const member = window.LightCityMembers;
      if (member) {
        const value = member[key];
        return typeof value === "function" ? value.bind(member) : value;
      }
      if (key === "loading") return true;
      if (
        [
          "signInForVideos",
          "signOut",
          "getAudio",
          "getLiveAudio",
          "getSharedVideo",
          "redeemSharedVideo",
        ].includes(key)
      )
        return (...args) => memberModule.then((member) => member[key](...args));
      return null;
    },
  },
);
const playerBox = document.querySelector("#player"),
  playerMount = document.querySelector("#player-mount"),
  status = document.querySelector("#feedback");
let recordings = new Map(),
  playerAdapterPromise;
const rememberRecordings = (items) => {
  recordings = new Map(items.map((item) => [item.videoId, item]));
};
let backgroundInstalled = false,
  backgroundSwitch = null,
  playerStyles = false;
function ensurePlayerStyles() {
  if (playerStyles) return;
  playerStyles = true;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = "/style/audio-controls.css?v=song-player-1";
  document.head.append(link);
}
const getPlayerAdapter = () => {
  ensurePlayerStyles();
  return (playerAdapterPromise ??= Promise.all([
    import("/script/media-switch.js?v=reading-download-1"),
    import("/script/watch-access.mjs?v=shared-video-1"),
    import("./src/lightcity-player-adapter.mjs?v=background-play-1"),
    import("./src/background-switch.mjs?v=background-play-1"),
    import("/script/video-personal.js?v=search-1"),
  ])
    .then(
      ([
        media,
        { watchAccess },
        { createLightCityPlayerAdapter },
        { installBackgroundSwitch },
        { personal },
      ]) => {
        if (!backgroundInstalled) {
          backgroundSwitch = installBackgroundSwitch({
            document,
            storage: localStorage,
            player: app.services.player,
          });
          backgroundInstalled = true;
        }
        return createLightCityPlayerAdapter({
          document,
          media,
          api,
          watchAccess,
          getResume: async (id) => {
            const uid = api.user && !api.user.isAnonymous ? api.user.uid : null,
              scope = uid ? "user:" + uid : "device";
            if (personal.scope !== scope) return null;
            const row = personal.history(id);
            return row && !row.completed && row.seconds > 5
              ? row.seconds
              : null;
          },
          lookupRecording: async (id) => {
            if (recordings.has(id)) return recordings.get(id);
            try {
              const status = await import("/script/live-status.mjs");
              const result = await status.getLiveRecordings();
              return (
                result.recordings?.find((row) => row.videoId === id) || null
              );
            } catch {
              return null;
            }
          },
        });
      },
    )
    .catch((error) => {
      playerAdapterPromise = null;
      throw error;
    }));
};
let archiveDeps;
const getArchiveDeps = () =>
  (archiveDeps ??= Promise.all([
    import("./src/archive-player.mjs?v=native-offline-queue-2"),
    import("/script/audio-archive-api.mjs?v=songs-1"),
    import("/script/audio-controls.mjs?v=song-transport-1"),
    import("/script/native-app.mjs?v=navigation-shell-1"),
  ]).catch((error) => {
    archiveDeps = null;
    throw error;
  }));
const playerAdapter = {
  authorize: async (id, kind, mode) => {
    if (kind !== "archive") {
      if (mode === "audio" && (await import("./src/offline-library.mjs?v=6").then(module=>module.getDownload("audio:"+id)).catch(()=>null))?.blob) return true;
      if (!navigator.onLine) return false;
      return (await getPlayerAdapter()).authorize(id);
    }
    const { getDownload } = await import("./src/offline-library.mjs?v=6");
    if ((await getDownload("song:" + id).catch(()=>null))?.blob) return true;
    if (!navigator.onLine) return false;
    const [, archive] = await getArchiveDeps();
    return (await archive.allArchiveRecordings()).some((row) => row.id === id);
  },
  createController: async (args) => {
    if (args.kind !== "archive") {
      if (args.mode === "audio") {
        const saved = await import("./src/offline-library.mjs?v=6").then(module=>module.getDownload("audio:"+args.id)).catch(()=>null);
        if (saved?.blob) {
          ensurePlayerStyles();
          const {createDownloadedAudio} = await import("./src/offline-media.mjs?v=4");
          return createDownloadedAudio({...args,document,item:saved});
        }
      }
      return (await getPlayerAdapter()).createController(args);
    }
    ensurePlayerStyles();
    const [{ createArchivePlayer }, archive, controls, native] =
      await getArchiveDeps();
    const songActivity = songStore(app.services.session);
    const account = app.services.session.state.user?.uid;
    return createArchivePlayer({
      ...args,
      document,
      request: archive.archiveRequest,
      mountControls: controls.mountAudioControls,
      nativeAudio: native.nativeAudio,
      isAndroid: native.isAndroidApp,
      songs: archive.songRecordings,
      songHistory: (songId) => songActivity.history().find(row => row.id === songId),
      saveSongProgress: (seconds, duration, songId, songTitle) => {
        if (account === app.services.session.state.user?.uid)
          songActivity.record(songId, songTitle, seconds, duration);
      },
      onSongPlay: (songId, songTitle) => songStore(app.services.session).play(songId,songTitle),
    });
  },
};
const routes = [
  {
    match: (url) => url.pathname === "/v2/legacy/",
    load({ url }) {
      return createLazyView({
        document,
        title: "Bible study",
        load: async () =>
          (await import("./src/legacy-page-view.mjs?v=1")).createLegacyPageView(
            { document, url },
          ),
      });
    },
  },
  {
    match: (url) => url.pathname === "/v2/categories/",
    load({ url, services }) {
      return createLazyView({
        document,
        title: "Categories",
        load: async () =>
          (
            await import("./src/categories-view.mjs?v=yahweh-1")
          ).createCategoriesView({ document, url, services }),
      });
    },
  },
  {
    match: (url) => url.pathname === "/v2/calendar/",
    load({ url, services }) {
      return createLazyView({
        document,
        title: "LightCity Calendar",
        load: async () =>
          (
            await import("./src/calendar-view.mjs?v=calendar-live-fast-1")
          ).createCalendarView({ document, url, services, api }),
      });
    },
  },
  {
    match: (url) => url.pathname === "/v2/info/",
    load({ url }) {
      return createLazyView({
        document,
        title: "Information",
        load: async () =>
          (await import("./src/info-view.mjs?v=app-v2-1")).createInfoView({
            document,
            url,
          }),
      });
    },
  },
  {
    match: (url) => url.pathname === "/v2/quizzes/",
    load({ services }) {
      return createLazyView({
        document,
        title: "Bible Quiz",
        loadingScreen: true,
        load: async () =>
          (
            await import("./src/quiz-list-view.mjs?v=app-v2-1")
          ).createQuizListView({ document, api, services }),
      });
    },
  },
  {
    match: (url) => url.pathname === "/v2/quiz/",
    load({ url, services }) {
      return createLazyView({
        document,
        title: "Bible quiz",
        loadingScreen: true,
        load: async () =>
          (await import("./src/quiz-view.mjs?v=app-v2-1")).createQuizView({
            document,
            url,
            api,
            services,
          }),
      });
    },
  },
  {
    match: (url) => url.pathname === "/v2/library/",
    load({ services }) {
      return createLazyView({
        document,
        title: "My study library",
        load: async () =>
          (
            await import("./src/library-view.mjs?v=availability-1")
          ).createLibraryView({ document, api, services }),
      });
    },
  },
  {
    match: (url) => url.pathname === "/v2/read/",
    load({ url, services, signal }) {
      return createLazyView({
        document,
        title: "Reading",
        loadingScreen: true,
        load: async () =>
          (await import("./src/reader-view.mjs?v=offline-routing-1")).createReaderView({
            document,
            url,
            services,
            signal,
          }),
      });
    },
  },
  {
    match: (url) => url.pathname === "/v2/watch/",
    load({ url, services }) {
      return createLazyView({
        document,
        title: "Now playing",
        loadingScreen: true,
        load: async () =>
          (
            await import("./src/watch-view.mjs?v=mixed-recommendations-1")
          ).createWatchView({ document, services, url }),
      });
    },
  },
  {
    match: (url) => url.pathname === "/v2/songs/",
    load({ services }) {
      return createLazyView({ document, title: "LightCity Songs", load: async () => {
        const { createArchiveView } = await import("./src/archive-view.mjs?v=offline-downloads-1");
        return createArchiveView({ document, services, collection: "songs" });
      }});
    },
  },
  {
    match: (url) => url.pathname === "/v2/audio/",
    load({ services }) {
      return createLazyView({
        document,
        title: "LightCity Audio",
        load: async () =>
          (
            await import("./src/audio-view.mjs?v=audio-only-1")
          ).createAudioView({ document, api, services, rememberRecordings }),
      });
    },
  },
  {
    match: (url) => url.pathname === "/v2/articles/",
    load({ services }) {
      return createLazyView({
        document,
        title: "Teaching Articles",
        load: async () =>
          (
            await import("./src/publications-view.mjs?v=reading-badge-1")
          ).createPublicationView({ document, services, kind: "Article" }),
      });
    },
  },
  {
    match: (url) => url.pathname === "/v2/summaries/",
    load({ services }) {
      return createLazyView({
        document,
        title: "Teaching Summaries",
        load: async () =>
          (
            await import("./src/publications-view.mjs?v=reading-badge-1")
          ).createPublicationView({ document, services, kind: "Summary" }),
      });
    },
  },
  {
    match: (url) => url.pathname === "/v2/" || url.pathname === "/v2",
    async load({ services }) {
      return createHomeView({ document, api, services });
    },
  },
  {
    match: (url) => url.pathname === "/v2/videos/",
    load({ services }) {
      return createLazyView({
        document,
        title: "LightCity Videos",
        load: async () =>
          (
            await import("./src/videos-view.mjs?v=video-date-order-1")
          ).createVideoView({ document, api, services }),
      });
    },
  },
];
const app = createApplication({
  window,
  document,
  outlet: document.querySelector("#view"),
  playerMount,
  routes,
  sessionAdapter: createLightCitySessionAdapter({ api, events: window }),
  playerAdapter,
  loadResource: async (key) => {
    if (key === "archive") {
      const archive = await import(
        "/script/audio-archive-api.mjs?v=songs-1"
      );
      return archive.allArchiveRecordings();
    }
    if (key !== "publications") throw Error("Unknown resource");
    const state = app.services.session.state,
      owner = state.status === "member" ? state.user.uid : null;
    const privateRequest =
      owner && typeof api.getReadingActivity === "function"
        ? api
            .getReadingActivity({ view: "catalog", accountUid: owner })
            .catch(() => null)
        : null;
    const response = await fetch("/study-catalog.json");
    if (!response.ok) throw Error("Unable to load catalogue");
    const data = await response.json();
    if (!Array.isArray(data.publications)) throw Error("Invalid catalogue");
    const result = {
      publications: data.publications.filter(
        (item) => item.visibility !== "members",
      ),
    };
    if (privateRequest)
      result.memberReady = privateRequest.then((privateData) => {
        const current = app.services.session.state;
        if (current.status !== "member" || current.user.uid !== owner) return;
        const items = Array.isArray(privateData?.publications)
          ? privateData.publications
              .filter(
                (item) =>
                  ["Article", "Summary"].includes(item.kind) &&
                  typeof item.title === "string" &&
                  typeof item.url === "string",
              )
              .map((item) => {
                const match = (
                  Array.isArray(data.generatedSummaries)
                    ? data.generatedSummaries
                    : []
                ).find(
                  (row) =>
                    row.videoId &&
                    item.kind === "Summary" &&
                    item.videoIds?.includes(row.videoId),
                );
                return match
                  ? {
                      ...item,
                      previousUrl: item.url,
                      title: match.title,
                      url: match.url,
                      visibility: "members",
                    }
                  : { ...item, visibility: "members" };
              })
          : [];
        result.publications.push(...items);
        window.dispatchEvent(new Event("lightcity-publications-updated"));
      });
    return result;
  },
  onError: () => {
    status.textContent = "Unable to open this section. Please try again.";
  },
});
let recordingsScope = "public";
app.services.session.subscribe((state) => {
  const publicMetadata = document.getElementById("lc-public-video-data");
  if (publicMetadata && Array.isArray(api.publicLibrary))
    publicMetadata.textContent = JSON.stringify(
      Object.fromEntries(
        api.publicLibrary.map((video) => [video.id, video.title || video.id]),
      ),
    );
  const scope =
    state.status === "member"
      ? "member:" + state.user.uid
      : state.user && !state.user.isAnonymous
        ? "user:" + state.user.uid
        : "public";
  if (scope !== recordingsScope) {
    recordingsScope = scope;
    recordings.clear();
  }
});
let searchControllerPromise;
document.querySelector("#search-open").onclick = () => {
  searchControllerPromise ??= import(
    "./src/search-controller.mjs?v=all-results-1"
  )
    .then(({ createSearchController }) =>
      createSearchController({ document, services: app.services, api }),
    )
    .catch((error) => {
      searchControllerPromise = null;
      throw error;
    });
  void searchControllerPromise
    .then((search) => search.open())
    .catch(() => {
      status.textContent = "Unable to open search. Please try again.";
    });
};
app.services.getPersonal = () =>
  import("/script/video-personal.js?v=search-1").then(
    (module) => module.personal,
  );
app.services.api = api;
configureSongSync(app.services.session, api);
app.services.calendarCache = createCalendarCache({api,session:app.services.session});
let calendarWarmTimer;
app.services.session.subscribe(() => {
  clearTimeout(calendarWarmTimer);
  const scope=app.services.calendarCache.scope();
  if (!scope) return;
  calendarWarmTimer=setTimeout(() => {
    if (app.services.calendarCache.scope()!==scope) return;
    void app.services.calendarCache.load(currentCalendarMonth()).catch(()=>{});
  },2000);
});

app.services.durations = createDurationService({
  document,
  window,
  api,
  session: app.services.session,
});
let studyPromise;
app.services.getStudy = () =>
  (studyPromise ??= Promise.all([
    import("./src/study-service.mjs?v=app-v2-1"),
    import("/script/study-store.mjs"),
    import("/script/study-core.mjs?v=related-ranked-1"),
  ])
    .then(
      ([
        { createStudyService },
        { createStudyStore },
        { resourcePath, resourceId },
      ]) => {
        let storage;
        try {
          storage = localStorage;
        } catch {}
        return createStudyService({
          createStore: createStudyStore,
          resourcePath,
          resourceId,
          storage,
          api,
          session: app.services.session,
          events: window,
        });
      },
    )
    .catch((error) => {
      studyPromise = null;
      throw error;
    }));
app.services.player.subscribe((state) => {
  if (document.visibilityState === "hidden" && state?.mode === "video")
    void backgroundSwitch?.check();
  playerBox.hidden = !state;
  playerBox.classList.toggle("is-audio", state?.mode === "audio");
  document.querySelector("#audio-title").textContent = state?.title || "Audio";
  document.querySelector("#audio-toggle").textContent = state?.playing
    ? "Pause"
    : "Play";
});
document.querySelector("#audio-title").onclick = () =>
  void app.router.navigate("/v2/watch/");
document.querySelector("#audio-toggle").onclick = () =>
  void app.services.player.toggle().catch(() => {
    status.textContent = "Unable to resume audio.";
  });
document.querySelector("#audio-stop").onclick = () =>
  app.services.player.close();
document.querySelector("#close-player").onclick = () =>
  app.services.player.close();
let miniLarge = false;
document.querySelector("#resize-player").onclick = () => {
  miniLarge = !miniLarge;
  playerBox.style.setProperty("--mini-size", miniLarge ? "400px" : "220px");
};
document.querySelector("#return-player").onclick = () =>
  void app.router.navigate("/v2/watch/");
document.querySelector("#account-quizzes").onclick = () =>
  document.querySelector("#account-dialog").close();
const settings = document.querySelector("#settings"),
  backgroundAudio = document.querySelector("#background-audio");
try {
  backgroundAudio.checked = localStorage.getItem("lc-minimize-audio") === "1";
} catch {}
backgroundAudio.onchange = () => {
  try {
    localStorage.setItem(
      "lc-minimize-audio",
      backgroundAudio.checked ? "1" : "0",
    );
  } catch {}
  if (backgroundAudio.checked) app.services.player.prepareBackgroundAudio?.();
};
const miniFallback = document.querySelector("#mini-player-setting");
if (miniFallback) {
  try {
    miniFallback.checked = localStorage.getItem("lc-mini-player") !== "0";
  } catch {
    miniFallback.checked = true;
  }
  miniFallback.onchange = () => {
    try {
      localStorage.setItem("lc-mini-player", miniFallback.checked ? "1" : "0");
    } catch {}
    window.dispatchEvent(new Event("lightcity-playback-settings-changed"));
  };
}
document.querySelector("#settings-open").onclick = () =>
  app.services.openSettings();
document.querySelector("#settings-close").onclick = () => settings.close();
// Reuse LightCity's existing push/install implementation once the shell is
// interactive; notification preferences remain shared with the website.
function attachNotificationSettings() {
  const area = document.querySelector(
    '.lc-device-prompts[aria-label="LightCity on your device"]',
  );
  if (area) document.querySelector("#notification-mount").append(area);
}
window.addEventListener(
  "lightcity-notification-settings-ready",
  attachNotificationSettings,
);
window.addEventListener("lightcity-playback-settings-changed", () => {
  try {
    if (localStorage.getItem("lc-minimize-audio") === "1")
      app.services.player.prepareBackgroundAudio?.();
    if (
      localStorage.getItem("lc-mini-player") === "0" &&
      !document.body.classList.contains("lc-v2-watch-active") &&
      !document.body.classList.contains("lc-v2-inline-active")
    )
      app.services.player.close();
  } catch {}
});
let hubPromise;
const getHub = () =>
  (hubPromise ??= import("/script/account-hub-v2.mjs?v=app-theme-1")
    .then((module) => module.hub)
    .catch((error) => {
      hubPromise = null;
      throw error;
    }));
app.services.getHub = getHub;
app.services.openAccount = () => {
  const user = app.services.session.state.user;
  if (!user || user.isAnonymous) {
    void app.router.navigate("/v2/library/");
    return;
  }
  void getHub()
    .then((hub) => {
      if (hub.canUseCollections) hub.openAccount();
      else accountDialog.showModal();
    })
    .catch(() => accountDialog.showModal());
};
let settingsBackEntry = null;
function trackSettingsBack(dialog) {
  if (!dialog?.open) return;
  const token = String(Date.now()) + "-" + Math.random().toString(36).slice(2),
    url = location.href;
  settingsBackEntry = { dialog, token, url };
  history.pushState({ ...history.state, lightcitySettings: token }, "", url);
  dialog.addEventListener(
    "close",
    () => {
      if (settingsBackEntry?.token !== token) return;
      settingsBackEntry = null;
      if (history.state?.lightcitySettings === token) history.back();
    },
    { once: true },
  );
}
window.addEventListener(
  "popstate",
  (event) => {
    const entry = settingsBackEntry;
    if (!entry || history.state?.lightcitySettings === entry.token) return;
    settingsBackEntry = null;
    if (entry.dialog.open) entry.dialog.close();
    if (location.href === entry.url) event.stopImmediatePropagation();
  },
  true,
);
app.services.openSettings = () => {
  if (accountDialog.open) accountDialog.close();
  ensureHubStyle();
  void getHub()
    .then((hub) => {
      hub.openSettings();
      trackSettingsBack(document.querySelector("dialog.lc-hub-dialog[open]"));
    })
    .catch(() => {
      settings.showModal();
      trackSettingsBack(settings);
    });
};
window.LightCityClearReadingHistory = async () => {
  const study = await app.services.getStudy();
  study.store.clearHistory();
  await study.flush();
};
window.LightCityClearMediaHistory = async () => {
  const user = app.services.session.state.user,
    uid = user && !user.isAnonymous ? user.uid : null;
  const { personal } = await import("/script/video-personal.js?v=search-1");
  const current = app.services.session.state.user;
  if ((current && !current.isAnonymous ? current.uid : null) !== uid)
    throw Error("Account changed");
  personal.setIdentity(uid);
  personal.clearHistory();
};
window.LightCityClearQuizHistory = async () => {
  const user = app.services.session.state.user,
    uid = user && !user.isAnonymous ? user.uid : null,
    scope = encodeURIComponent(uid || "device"),
    prefix = "lc-quiz-v1:" + scope + ":";
  if (uid) {
    let next = { action: "clearHistory" };
    do {
      const result = await api.quizActivity(next);
      const current = app.services.session.state.user;
      if (current?.uid !== uid) throw Error("Account changed");
      next = result?.more
        ? {
            action: "clearHistory",
            phase: result.phase,
            ...(result.cursor ? { cursor: result.cursor } : {}),
          }
        : null;
    } while (next);
  }
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const key = localStorage.key(i);
    if (!key?.startsWith(prefix)) continue;
    try {
      const value = JSON.parse(localStorage.getItem(key));
      if (value?.saved)
        localStorage.setItem(
          key,
          JSON.stringify({
            version: value.version,
            saved: true,
            answers: Array.isArray(value.answers)
              ? value.answers.map(() => [])
              : [],
            question: 0,
            completed: false,
          }),
        );
      else localStorage.removeItem(key);
    } catch {
      localStorage.removeItem(key);
    }
  }
  window.dispatchEvent(new Event("lightcity-quiz-history-cleared"));
};
document.querySelector("#notifications").onclick = () =>
  void getHub()
    .then((hub) => hub.openInbox())
    .catch(() => {
      status.textContent = "Unable to open notifications. Please try again.";
    });
function ensureHubStyle() {
  if (document.querySelector("link[data-app-hub-style]")) return;
  const hubStyle = document.createElement("link");
  hubStyle.rel = "stylesheet";
  hubStyle.href = "/style/study-hub.css?v=shared-theme-1";
  hubStyle.dataset.appHubStyle = "";
  document.head.append(hubStyle);
}
const loadDeviceFeatures = () => {
  ensureHubStyle();
  void getHub().catch(() => {});
  const prayerStyle = document.createElement("link");
  prayerStyle.rel = "stylesheet";
  prayerStyle.href = "/style/calendar.css?v=prayer-now-2";
  document.head.append(prayerStyle);
  void import("/script/prayer-member.mjs?v=popup-2").catch(() => {});
  const css = document.createElement("link");
  css.rel = "stylesheet";
  css.href = "/style/pwa.css?v=theme-font-audit-1";
  document.head.append(css);
  const script = document.createElement("script");
  script.src = "/script/pwa.js?v=android-push-2";
  script.dataset.base = "/";
  script.onload = attachNotificationSettings;
  document.head.append(script);
};
if ("requestIdleCallback" in window)
  requestIdleCallback(loadDeviceFeatures, { timeout: 5000 });
else setTimeout(loadDeviceFeatures, 1500);
document.body.classList.toggle(
  "darkmode",
  document.documentElement.dataset.theme === "dark",
);
const systemTheme = matchMedia("(prefers-color-scheme: dark)");
systemTheme.addEventListener("change", (event) => {
  let saved;
  try {
    saved = localStorage.getItem("theme");
  } catch {}
  if (saved === "darkMODE" || saved === "lightMODE") return;
  document.documentElement.dataset.theme = event.matches ? "dark" : "light";
  document.body.classList.toggle("darkmode", event.matches);
});
const theme = document.querySelector("#theme");
const headerNotifications = document.querySelector("body > header #notifications");
if (headerNotifications) {
  const calendar = document.createElement("a");
  calendar.className = "lc-header-calendar";
  calendar.href = "/v2/calendar/";
  calendar.setAttribute("aria-label", "Calendar");
  calendar.title = "Calendar";
  calendar.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18M8 15h2m4 0h2"/></svg>';
  headerNotifications.before(calendar);
}
theme.onclick = () => {
  const next =
    document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  document.body.classList.toggle("darkmode", next === "dark");
  try {
    localStorage.setItem("theme", next === "dark" ? "darkMODE" : "lightMODE");
  } catch {}
};
const sign = document.querySelector("#sign-in"),
  account = document.querySelector("#account");
const accountDialog = document.querySelector("#account-dialog"),
  accountSignIn = document.querySelector("#account-sign-in"),
  accountSignOut = document.querySelector("#account-sign-out"),
  accountError = document.querySelector("#account-error");
document.querySelector("#account-close").onclick = () => accountDialog.close();
accountSignOut.onclick = () => {
  accountError.textContent = "";
  void app.services.session
    .signOut()
    .then(() => accountDialog.close())
    .catch(() => {
      accountError.textContent = "Sign-out could not be completed.";
    });
};
accountSignIn.onclick = () => {
  accountError.textContent = "";
  void app.services.session
    .signIn()
    .then(() => accountDialog.close())
    .catch((error) => {
      accountError.textContent =
        error?.code === "auth/popup-blocked"
          ? "Your browser blocked the Google sign-in window. Allow pop-ups and try again."
          : error?.code === "auth/popup-closed-by-user"
            ? "The sign-in window was closed. Please try again."
            : error?.code === "auth/unauthorized-domain"
              ? "This preview address is not authorized for sign-in. Open the preview at localhost."
              : error?.message || "Sign-in could not be completed.";
    });
};
sign.onclick = () => void app.router.navigate("/v2/library/");
app.services.session.subscribe((state) => {
  const member = !!state.user && !state.user.isAnonymous;
  account.textContent = member
    ? "Signed in"
    : state.status === "verifying"
      ? "Checking membership…"
      : "";
  sign.setAttribute("aria-label", "My study library");
  accountSignIn.hidden = true;
  document.querySelector("#other-sign-in").hidden = true;
  accountSignOut.hidden = !member;
  document.querySelector("#account-details").textContent = member
    ? (state.user.displayName || state.user.email || "Signed in") +
      (state.status === "authenticated" ? " · Member access not confirmed" : "")
    : "Browsing public content";
  if (state.status === "authenticated")
    status.textContent = "Signed in, but member access could not be confirmed.";
  else if (
    status.textContent ===
    "Signed in, but member access could not be confirmed."
  )
    status.textContent = "";
});
// Close a modal only when both the press and release occur on its backdrop;
// dragging from inside a dialog must never dismiss it accidentally.
let backdropPress = null;
function outsideDialog(event, dialog) {
  const box = dialog.getBoundingClientRect();
  return (
    event.clientX < box.left ||
    event.clientX > box.right ||
    event.clientY < box.top ||
    event.clientY > box.bottom
  );
}
document.addEventListener(
  "pointerdown",
  (event) => {
    backdropPress = null;
    if (event.button !== 0) return;
    const opened = [...document.querySelectorAll("dialog[open]")],
      dialog = opened[opened.length - 1];
    if (dialog && event.target === dialog && outsideDialog(event, dialog))
      backdropPress = dialog;
  },
  true,
);
document.addEventListener("click", (event) => {
  const dialog = backdropPress;
  backdropPress = null;
  if (dialog?.open && event.target === dialog && outsideDialog(event, dialog))
    dialog.close();
  for (const menu of document.querySelectorAll(
    "details.lc-search-result-menu[open],details.lc-hub-card-menu[open],details.lc-library-menu[open],details.watch-menu[open]",
  ))
    if (!menu.contains(event.target)) menu.open = false;
});
document.addEventListener(
  "pointercancel",
  () => {
    backdropPress = null;
  },
  true,
);
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  for (const menu of document.querySelectorAll(
    "details.lc-search-result-menu[open],details.lc-hub-card-menu[open],details.lc-library-menu[open],details.watch-menu[open]",
  )) {
    menu.open = false;
    menu.querySelector("summary")?.focus();
  }
});
// Dismiss Library menus when their anchor is moved by scrolling or resizing.
const closeMovedLibraryMenus = (event) => {
  for (const menu of document.querySelectorAll("details.lc-hub-card-menu[open]")) {
    if (!menu.contains(event.target instanceof Node ? event.target : null)) menu.open = false;
  }
};
document.addEventListener("scroll", closeMovedLibraryMenus, true);
window.addEventListener("resize", closeMovedLibraryMenus);
// Desktop rail keeps the same shared routes and controls as the mobile shell.
const desktopRail = document.getElementById("desktop-rail"),
  menuToggle = document.getElementById("desktop-menu"),
  desktopSearch = document.getElementById("desktop-search"),
  desktopAccount = document.getElementById("desktop-account");
for (const source of document.querySelectorAll("body > nav a[href]")) {
  const link = source.cloneNode(true);
  link.removeAttribute("aria-current");
  if (link.getAttribute("aria-label") === "Songs") {
    const audio = link.cloneNode(true); audio.href = "/v2/audio/"; audio.setAttribute("aria-label", "Audio"); audio.querySelector("span").textContent = "Audio"; audio.querySelector("svg").innerHTML = '<path d="M4 14v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="12" width="5" height="9" rx="2"/><rect x="16" y="12" width="5" height="9" rx="2"/>'; desktopRail.append(audio);
    link.querySelector("svg").innerHTML = '<path d="M9 18V5l12-2v13M9 8l12-2"/><ellipse cx="6" cy="18" rx="3" ry="2.5"/><ellipse cx="18" cy="16" rx="3" ry="2.5"/>';
  }
  if (link.getAttribute("aria-label") === "Videos")
    link.querySelector("svg").innerHTML =
      '<rect x="2" y="5" width="14" height="14" rx="2"/><path d="m16 9 6-4v14l-6-4"/>';
  desktopRail.append(link);
}
for (const [label, href, icon] of [
  [
    "Bible App",
    "https://lightcitybiblestudyapp.netlify.app/",
    '<path d="M12 5C8 2 4 2 2 3v17c4-1 7 0 10 2 3-2 6-3 10-2V3c-2-1-6-1-10 2v17M7 6v8M4 9h6"/>',
  ],
  [
    "Bible Quiz",
    "/v2/quizzes/",
    '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 8a3 3 0 1 1 5 2c-2 1-2 2-2 3M12 17h.01"/>',
  ],
  [
    "Doctrines",
    "/v2/info/?page=doctrines",
    '<path d="M4 3h16v18H4zM8 7h8M8 11h8M8 15h6"/>',
  ],
  [
    "About",
    "/v2/info/?page=about",
    '<circle cx="12" cy="12" r="10"/><path d="M12 10v7M12 6h.01"/>',
  ],
  [
    "Meeting Days",
    "/v2/info/?page=meeting",
    '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 2v6M17 2v6M3 11h18M7 15h3M14 15h3"/>',
  ],
  [
    "Calendar",
    "/v2/calendar/",
    '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 2v6M17 2v6M3 11h18M7 15h3M14 15h3"/>',
  ],
  ["My library", "/v2/library/", '<path d="M6 3h12v18l-6-4-6 4z"/>'],
]) {
  const a = document.createElement("a"),
    mark = document.createElement("span"),
    text = document.createElement("span");
  a.href = href;
  a.setAttribute("aria-label", label);
  mark.className = "desktop-rail-icon";
  mark.setAttribute("aria-hidden", "true");
  mark.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    icon +
    "</svg>";
  text.textContent = label;
  a.append(mark, text);
  desktopRail.append(a);
}
const railTheme = document.createElement("button"),
  railThemeLabel = document.createElement("span"),
  railThemeIcon = theme.querySelector("svg").cloneNode(true);
railTheme.type = "button";
railTheme.className = "desktop-rail-theme";
railThemeLabel.textContent = "Appearance";
railThemeIcon.setAttribute("aria-hidden", "true");
railTheme.append(railThemeLabel, railThemeIcon);
const syncRailTheme = () =>
  railTheme.setAttribute(
    "aria-label",
    document.documentElement.dataset.theme === "dark"
      ? "Switch to light mode"
      : "Switch to dark mode",
  );
railTheme.onclick = () => {
  theme.click();
  syncRailTheme();
};
syncRailTheme();
new MutationObserver(syncRailTheme).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ["data-theme"],
});
desktopRail.append(railTheme);
menuToggle.onclick = () => {
  const expanded = document.body.classList.toggle("desktop-rail-expanded");
  menuToggle.setAttribute("aria-expanded", String(expanded));
  menuToggle.setAttribute(
    "aria-label",
    expanded ? "Collapse navigation" : "Expand navigation",
  );
};
document.addEventListener("click", (event) => {
  if (
    !(
      document.body.classList.contains("lc-v2-watch-active") ||
      document.body.classList.contains("lc-v2-reader-active") ||
      window.matchMedia("(max-width: 900px)").matches
    ) ||
    !document.body.classList.contains("desktop-rail-expanded") ||
    desktopRail.contains(event.target) ||
    menuToggle.contains(event.target)
  )
    return;
  document.body.classList.remove("desktop-rail-expanded");
  menuToggle.setAttribute("aria-expanded", "false");
  menuToggle.setAttribute("aria-label", "Expand navigation");
});
desktopRail.addEventListener("click", (event) => {
  if (
    !window.matchMedia("(max-width: 900px)").matches ||
    !event.target.closest("a[href]")
  )
    return;
  document.body.classList.remove("desktop-rail-expanded");
  menuToggle.setAttribute("aria-expanded", "false");
  menuToggle.setAttribute("aria-label", "Expand navigation");
});
desktopSearch.onclick = () => document.getElementById("search-open").click();
desktopAccount.onclick = () => app.services.openAccount();
const libraryIcon = sign.querySelector("svg").cloneNode(true),
  defaultAccountIcon = libraryIcon.cloneNode(false);
defaultAccountIcon.innerHTML =
  '<circle cx="12" cy="8" r="4"/><path d="M4 22v-3a8 8 0 0 1 16 0v3"/>';
defaultAccountIcon.setAttribute("aria-hidden", "true");
app.services.session.subscribe((state) => {
  const user = state.user && !state.user.isAnonymous ? state.user : null;
  desktopAccount.replaceChildren();
  const libraryLabel = sign.querySelector(".lc-nav-label") || sign.querySelector("span:not(.lc-account-initial)");
  sign.replaceChildren();
  for (const host of [desktopAccount, sign]) {
    let added = false;
    if (user?.photoURL) {
      try {
        const photo = new URL(user.photoURL);
        if (photo.protocol === "https:") {
          const img = document.createElement("img");
          img.src = photo.href;
          img.alt = "";
          img.className = "lc-account-avatar";
          img.onerror = () => {
            img.replaceWith(defaultAccountIcon.cloneNode(true));
          };
          host.append(img);
          added = true;
        }
      } catch {}
    }
    if (!added) {
      if (user?.displayName?.trim()) {
        const letter = document.createElement("span");
        letter.className = "lc-account-initial";
        letter.textContent = user.displayName.trim()[0].toUpperCase();
        host.append(letter);
      } else
        host.append((user ? defaultAccountIcon : libraryIcon).cloneNode(true));
    }
  }
  if (libraryLabel) {
    libraryLabel.classList.add("lc-nav-label");
    sign.append(libraryLabel);
  }
});
const markDesktopRoute = () => {
  const section = app.services.activeNavigationSection;
  const path = location.pathname.replace(/\/+$/, "").toLowerCase();
  const secondary = ["/v2/watch", "/v2/read", "/v2/categories"].includes(path);
  for (const a of desktopRail.querySelectorAll("a[href]")) {
    const current = new URL(a.href, location.href);
    const target = current.pathname.replace(/\/+$/, "").toLowerCase();
    if (
      current.origin === location.origin &&
      (secondary
        ? target === section && !current.search
        : target === path && (!current.search || current.search === location.search))
    )
      a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
};
window.addEventListener("popstate", markDesktopRoute);
window.addEventListener("lightcity-route-changed", markDesktopRoute);
window.addEventListener("lightcity-navigation-section-changed", markDesktopRoute);
new MutationObserver(markDesktopRoute).observe(
  document.querySelector("body > nav"),
  { subtree: true, attributes: true, attributeFilter: ["aria-current"] },
);
const launchURL = new URL(window.location.href),
  launchTarget = launchURL.searchParams.get("open");
if (launchTarget) {
  launchURL.searchParams.delete("open");
  history.replaceState(history.state, "", launchURL);
}
const incoming = createLinkRouter({
  window,
  router: app.router,
  player: app.services.player,
  api,
  resources: app.services.resources,
  session: app.services.session,
  onError: () => {
    status.textContent = "Unable to open this recording. Please try again.";
  },
});
app.services.openURL = incoming.open;
let finishStartup, failStartup;
const startupReady = new Promise((resolve, reject) => {
  finishStartup = resolve;
  failStartup = reject;
});
void startupReady.catch(() => {});
if (launchTarget) document.getElementById("app-startup").hidden = true;
else
  installStartupGate({
    document,
    window,
    session: app.services.session,
    api,
    applicationReady: startupReady,
  });
installConnectionStatus(document, window);
const started = app.start({ skipInitialRoute: !!launchTarget });
started.then(
  (ok) =>
    ok ? finishStartup() : failStartup(Error("The app could not load.")),
  failStartup,
);
window.LightCityNavigationShell.openURL = (target) =>
  incoming.open(target, { notification: true });
await started;
if (launchTarget && !incoming.open(launchTarget, { notification: true })) {
  try {
    const target = new URL(launchTarget, location.href);
    if (
      target.origin === location.origin &&
      ["http:", "https:"].includes(target.protocol) &&
      !target.username &&
      !target.password
    )
      location.assign(target.href);
    else status.textContent = "Unable to open this notification.";
  } catch {
    status.textContent = "Unable to open this notification.";
  }
}

// Move the shell header and bottom navigation together as the page scrolls.
{
  const outlet = document.querySelector("#view"),
    header = document.querySelector("body > header");
  let frame = 0,
    lastScroll = outlet.scrollTop,
    hidden = 0;
  const syncHeader = () => {
    frame = 0;
    const height = header.offsetHeight,
      scroll = Math.max(0, outlet.scrollTop);
    document.body.style.setProperty("--lc-header-height", height + "px");
    const fixedPlayer =
      document.body.classList.contains("lc-v2-watch-active") ||
      document.body.classList.contains("lc-v2-quiz-active");
    if (fixedPlayer || scroll <= 0) hidden = 0;
    else hidden = Math.max(0, Math.min(height, hidden + scroll - lastScroll));
    lastScroll = scroll;
    document.body.style.setProperty("--lc-header-scroll", -hidden + "px");
    const hiddenFraction = height ? hidden / height : 0;
    document.body.style.setProperty("--lc-bottom-nav-scroll", hiddenFraction * 100 + "%");
    document.body.style.setProperty("--lc-bottom-nav-hidden", hiddenFraction);
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(syncHeader);
  };
  outlet.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule, { passive: true });
  new MutationObserver(schedule).observe(document.body, {
    attributes: true,
    attributeFilter: ["class"],
  });
  if (typeof ResizeObserver === "function")
    new ResizeObserver(schedule).observe(header);
  schedule();
}
