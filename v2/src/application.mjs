import { createRouter, isOrdinaryLink } from "./router.mjs?v=app-v2-1";
import { createSessionService } from "./session.mjs?v=app-v2-1";
import { createPlayerService } from "./player.mjs?v=offline-media-2";
import { createResourceStore } from "./resource-store.mjs?v=app-v2-1";
// Application services are created once, above the route outlet. A view may
// use them but cannot destroy them when navigation occurs.
export function shouldStopMiniOnRoute(previous, next, enabled) {
  const media = new Set(["/v2/watch", "/v2/videos", "/v2/audio", "/v2/songs"]);
  return (
    !enabled && media.has(previous) && previous !== next && next !== "/v2/watch"
  );
}
export function canRefreshView(outlet) {
  if (outlet.scrollTop > 0) return false;
  const reader = outlet.querySelector("iframe.lc-original-reader");
  if (reader) {
    try {
      const child = reader.contentDocument;
      if (
        !child ||
        !child.scrollingElement ||
        child.scrollingElement.scrollTop > 0
      )
        return false;
    } catch {
      return false;
    }
  }
  return true;
}
export function createApplication({
  window,
  document,
  outlet,
  playerMount,
  routes,
  sessionAdapter,
  playerAdapter,
  loadResource,
  onError,
}) {
  const session = createSessionService(sessionAdapter);
  const player = createPlayerService({ mount: playerMount, ...playerAdapter });
  const resources = createResourceStore({ load: loadResource });
  let lastIdentity = "public",
    lastAccess = "public";
  const viewState = new Map();
  const unsubscribe = session.subscribe((state) => {
    const identity =
      state.user && !state.user.isAnonymous
        ? "user:" + state.user.uid
        : "public";
    const access =
      state.status === "member" ? "member:" + state.user.uid : identity;
    const lostMembership =
      lastAccess.startsWith("member:") && access !== lastAccess;
    if (access !== lastAccess) {
      lastAccess = access;
      resources.setScope(access);
    }
    if (identity !== lastIdentity || lostMembership) {
      lastIdentity = identity;
      viewState.clear();
      player.close();
    }
  });
  const services = { session, player, resources, viewState };
  const boundRoutes = routes.map((route) => ({
    ...route,
    load: (context) => route.load({ ...context, services }),
  }));
  const names = {
    video: "videos",
    audio: "audio",
    songs: "songs",
    Article: "articles",
    Summary: "summaries",
    all: "all resources",
  };
  services.searchScope = "all";
  services.setSearchScope = (scope) => {
    if (!Object.hasOwn(names, scope)) scope = "all";
    services.searchScope = scope;
    const desktop = document.querySelector("#desktop-search");
    if (desktop) {
      desktop.setAttribute("aria-label", "Search " + names[scope]);
      const label = desktop.querySelector("span");
      if (label) {
        const home =
          window.location.pathname.replace(/\/+$/, "").toLowerCase() === "/v2";
        label.textContent =
          home && scope === "all"
            ? "Search..."
            : "Search " + names[scope] + "...";
      }
    }
    const mobile = document.querySelector("#search-open");
    if (mobile) mobile.setAttribute("aria-label", "Search " + names[scope]);
    window.dispatchEvent(new Event("lightcity-search-scope-changed"));
  };
  const markBottomNavigation = (section) => {
    services.activeNavigationSection = section;
    const bottomSection = section === "/v2/audio" && window.location.pathname.replace(/\/+$/, "") === "/v2/watch" ? "/v2/videos" : section;
    for (const link of document.querySelectorAll("body > nav > a[href], body > nav > #sign-in")) {
      const path = link.id === "sign-in" ? "/v2/library" :
        new URL(link.href, window.location.href).pathname.replace(/\/+$/, "").toLowerCase();
      if (path === bottomSection) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    window.dispatchEvent(new Event("lightcity-navigation-section-changed"));
  };
  services.markBottomNavigation = (section, route) => {
    const current = window.location.pathname.replace(/\/+$/, "").toLowerCase();
    if (current === route) markBottomNavigation(section);
  };
  let previousRoute = null;
  const onChange = (url) => {
    const nextRoute = url.pathname.replace(/\/+$/, "").toLowerCase();
    let miniEnabled = true;
    try {
      miniEnabled = window.localStorage.getItem("lc-mini-player") !== "0";
    } catch {}
    if (shouldStopMiniOnRoute(previousRoute, nextRoute, miniEnabled))
      player.close();
    previousRoute = nextRoute;
    document.body.classList.toggle(
      "lc-v2-watch-pending",
      url.pathname.replace(/\/+$/, "") === "/v2/watch",
    );
    const key = url.pathname.replace(/\/+$/, "").toLowerCase();
    if (key === "/v2" || key === "") {
      document.body.classList.remove("desktop-rail-expanded");
      const toggle = document.getElementById("desktop-menu");
      if (toggle) {
        toggle.setAttribute("aria-expanded", "false");
        toggle.setAttribute("aria-label", "Expand navigation");
      }
    }
    services.setSearchScope(
      key === "/v2/categories"
        ? url.searchParams.get("kind") === "Summary"
          ? "Summary"
          : "Article"
        : {
            "/v2/videos": "video",
            "/v2/watch": "video",
            "/v2/audio": "audio",
            "/v2/songs": "songs",
            "/v2/articles": "Article",
            "/v2/summaries": "Summary",
          }[key] || "all",
    );
    let section = key;
    if (key === "/v2/watch") {
      section = url.searchParams.get("kind") === "archive" ? "/v2/audio" : url.searchParams.get("mode") === "audio" ? "/v2/audio" : "/v2/videos";
    } else if (key === "/v2/categories") {
      section = url.searchParams.get("kind") === "Summary" ? "/v2/summaries" : "/v2/articles";
    }
    markBottomNavigation(section);
    window.dispatchEvent(new Event("lightcity-route-changed"));
  };
  const router = createRouter({
    outlet,
    routes: boundRoutes,
    history: window.history,
    location: window.location,
    onError,
    onChange,
  });
  services.router = router;
  services.openWatch = async ({
    id,
    mode = "video",
    kind = "video",
    startSeconds = null,
  }) => {
    if (!window.navigator.onLine) {
      const offline = await import("./offline-library.mjs?v=6");
      const key = kind === "archive" ? "song:"+id : "audio:"+id;
      if(await offline.openDownloaded(key))return true;
    }
    const url = new URL("/v2/watch/", window.location.href);
    url.searchParams.set("v", id);
    url.searchParams.set("mode", mode);
    if (kind === "archive") url.searchParams.set("kind", "archive");
    if (
      Number.isFinite(startSeconds) &&
      startSeconds >= 0 &&
      startSeconds <= 172800
    )
      url.searchParams.set("t", String(startSeconds));
    return router.navigate(url.href);
  };
  const click = (event) => {
    const anchor = event.target?.closest?.("a[href]");
    if (!isOrdinaryLink(event, anchor)) return;
    let url;
    try {
      url = new URL(anchor.href, window.location.href);
    } catch {
      return;
    }
    const current = new URL(window.location.href);
    if (
      url.origin === current.origin &&
      url.pathname === current.pathname &&
      url.search === current.search &&
      url.hash
    )
      return;
    if (!router.matches(url)) {
      if (services.openURL?.(url.href)) event.preventDefault();
      return;
    }
    event.preventDefault();
    void router.navigate(url);
  };
  const pop = () => {
    void router.navigate(window.location.href, { pop: true });
  };
  const nativeBridge = {
    back: () => {
      if (window.history.state?.lightcitySettings) {
        window.history.back();
        return true;
      }
      return router.back();
    },
    refresh: () => {
      if (!canRefreshView(outlet)) return false;
      resources.clear();
      void router.navigate(window.location.href, { replace: true });
      return true;
    },
  };
  return {
    services,
    router,
    async start({
      initialURL = window.location.href,
      skipInitialRoute = false,
    } = {}) {
      document.addEventListener("click", click);
      window.addEventListener("popstate", pop);
      window.LightCityNavigationShell = nativeBridge;
      session.start();
      return skipInitialRoute
        ? true
        : router.navigate(initialURL, { replace: true });
    },
    destroy() {
      document.removeEventListener("click", click);
      window.removeEventListener("popstate", pop);
      unsubscribe();
      if (window.LightCityNavigationShell === nativeBridge)
        delete window.LightCityNavigationShell;
      router.destroy();
      player.destroy();
      session.destroy();
      resources.clear();
    },
  };
}
