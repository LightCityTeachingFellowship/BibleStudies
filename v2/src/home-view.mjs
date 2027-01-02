import { currentCalendarMonth } from "./calendar-cache.mjs";
import { newestVideos } from "./video-order.mjs";
import {accountVideos} from "./shared-video-library.mjs";
import { menuButton } from "./content-menu.mjs";
export function createHomeView({ document, api, services }) {
  const imageLink = document.createElement("a"),
    titleLink = document.createElement("a"),
    titleRow = document.createElement("div"),
    videoMenu = document.createElement("details"),
    videoToggle = document.createElement("summary"),
    videoActions = document.createElement("div");
  imageLink.className = "lc-v2-featured-image-link";
  titleLink.className = "lc-v2-featured-title-link";
  imageLink.setAttribute("aria-label", "Watch the latest video");
  const root = document.createElement("section"),
    continuingSlot = document.createElement("div"),
    explore = document.createElement("section"),
    exploreTitle = document.createElement("h2"),
    exploreGrid = document.createElement("div"),
    eyebrow = document.createElement("p"),
    heading = document.createElement("h1"),
    intro = document.createElement("p"),
    featured = document.createElement("article"),
    art = document.createElement("div"),
    badge = document.createElement("span"),
    image = document.createElement("img"),
    copy = document.createElement("div"),
    label = document.createElement("p"),
    title = document.createElement("h2"),
    watch = document.createElement("button"),
    status = document.createElement("p");
  root.className = "lc-v2-home";
  root.id = "app-home-main";
  eyebrow.className = "lc-v2-eyebrow";
  eyebrow.textContent = "A CITY ON A HILL";
  const emphasis = document.createElement("span");
  emphasis.textContent = "the Word.";
  heading.append("Grow in ", emphasis);
  intro.textContent = "Enjoy overflowing grace from the Throne of God.";
  featured.className = "lc-v2-featured";
  art.className = "lc-v2-featured-art";
  badge.className = "lc-v2-live";
  badge.textContent = "● LIVE";
  badge.hidden = true;
  image.alt = "";
  image.loading = "eager";
  copy.className = "lc-v2-featured-copy";
  label.className = "lc-v2-eyebrow";
  label.textContent = "LATEST VIDEO";
  title.textContent = "Loading latest video…";

  watch.type = "button";
  watch.textContent = "Watch latest teaching ›";
  watch.disabled = true;
  status.setAttribute("role", "status");
  titleRow.className = "lc-v2-featured-title-row";
  videoMenu.className = "lc-library-menu";
  videoToggle.textContent = "⋮";
  videoToggle.setAttribute("aria-label", "More actions for latest video");
  videoActions.className = "lc-browse-menu-options";
  videoMenu.append(videoToggle, videoActions);
  videoMenu.hidden = true;
  titleLink.append(title);
  titleRow.append(titleLink, videoMenu);
  imageLink.append(image);
  copy.append(label, titleRow, status);
  art.append(imageLink, badge);
  featured.append(art, copy);
  exploreTitle.className = "lc-home-section-heading";
  exploreTitle.textContent = "Explore resources";
  exploreGrid.className = "lc-v2-explore";
  for (const [name, href] of [
    ["Videos", "/v2/videos/"],
    ["Audio", "/v2/audio/"],
    ["Songs", "/v2/songs/"],
    ["Articles", "/v2/articles/"],
    ["Summaries", "/v2/summaries/"],
    ["Calendar", "/v2/calendar/"],
  ]) {
    const link = document.createElement("a");
    link.href = href;
    const icon = document.createElement("span");
    icon.className = "lc-v2-shortcut-icon";
    icon.setAttribute("aria-hidden", "true");
    const icons = {
      Videos:
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="2" y="5" width="14" height="14" rx="2"/><path d="m16 9 6-4v14l-6-4"/></svg>',
      Audio:
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M4 14v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="12" width="5" height="9" rx="2"/><rect x="16" y="12" width="5" height="9" rx="2"/></svg>',
      Songs:
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M9 18V5l12-2v13M9 8l12-2"/><ellipse cx="6" cy="18" rx="3" ry="2.5"/><ellipse cx="18" cy="16" rx="3" ry="2.5"/></svg>',
      Articles:
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="5" y="2" width="15" height="20" rx="3"/><path d="M9 7h7M9 11h7M9 15h4"/></svg>',
      Summaries:
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 5C9 2 4 2 2 3v17c3-1 7-1 10 2 3-3 7-3 10-2V3c-2-1-7-1-10 2Zm0 0v17"/></svg>',
      Calendar:
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 2v6M17 2v6M3 11h18"/></svg>',
    };
    if (icons[name]) icon.innerHTML = icons[name];
    else
      icon.textContent =
        { "Bible quiz": "?", About: "ⓘ", "Meeting days": "◷", Doctrines: "✦" }[
          name
        ] || "•";
    const copy = document.createElement("span"),
      caption = document.createElement("strong"),
      description = document.createElement("span");
    copy.className = "lc-v2-explore-copy";
    caption.className = "lc-v2-explore-title";
    description.className = "lc-v2-explore-description";
    caption.textContent = name;
    description.textContent =
      {
        Videos:
          "Watch teachings, worship and prayers videos as we fellowship together.",
        Audio: "Listen to messages and fellowship recordings wherever you are.",
        Songs: "Listen to songs from LightCity.",
        Articles:
          "Read articles that clearly explains Scriptures and establish true doctrines.",
        Summaries: "Review key points from our teachings and Bible studies.",
        Calendar:
          "See upcoming services, prayer meetings and fellowship events.",
      }[name] || "";
    copy.append(caption, description);
    link.append(icon, copy);
    exploreGrid.append(link);
  }
  explore.append(exploreTitle, exploreGrid);
  const fresh = document.createElement("section"),
    freshTitle = document.createElement("h2"),
    freshList = document.createElement("div"),
    bible = document.createElement("div");
  fresh.className = "lc-v2-fresh";
  freshTitle.className = "lc-home-section-heading";
  freshTitle.textContent = "Fresh from LightCity";
  fresh.append(freshTitle, freshList);
  bible.className = "lc-v2-bible-links";
  for (const [label, href, path] of [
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
  ]) {
    const a = document.createElement("a"),
      icon = document.createElement("span"),
      text = document.createElement("span"),
      arrow = document.createElement("span");
    a.href = href;
    icon.className = "lc-v2-bible-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
      path +
      "</svg>";
    text.textContent = label;
    arrow.textContent = label === "Bible App" ? "↗" : "→";
    arrow.setAttribute("aria-hidden", "true");
    a.append(icon, text, arrow);
    bible.append(a);
  }
  const introduction = document.createElement("section");
  introduction.className = "lc-v2-home-intro";
  introduction.append(eyebrow, heading, intro);
  const nextEvent = document.createElement("section"),
    eventLabel = document.createElement("h2"),
    eventList = document.createElement("div"),
    calendarLink = document.createElement("a");
  nextEvent.className = "lc-home-next-event";
  nextEvent.hidden = true;
  nextEvent.setAttribute("aria-label", "Upcoming events");
  eventLabel.textContent = "Upcoming events";
  calendarLink.href = "/v2/calendar/";
  calendarLink.textContent = "View calendar →";
  eventLabel.className = "lc-home-section-heading";
  eventList.className = "lc-v2-continue-grid";
  nextEvent.append(eventLabel, eventList, calendarLink);
  continuingSlot.className = "lc-v2-continuing-slot";
  const privacy = document.createElement("a");
  privacy.href = "/privacy-policy/";
  privacy.textContent = "Privacy Policy";
root.append(introduction, featured, fresh, nextEvent, continuingSlot, explore, bible, privacy);
  let eventRevision = 0;
  async function updateNextEvent() {
    const ticket = ++eventRevision;
    nextEvent.hidden = true;
    const cache = services.calendarCache;
    const scope = cache?.scope();
    if (!scope) return;
    const zone = "Africa/Lagos";
    const month = currentCalendarMonth(Date.now(), zone);
    const [year, monthNumber] = month.split("-").map(Number);
    const following = new Date(Date.UTC(year, monthNumber, 1)).toISOString().slice(0, 7);
    const upcoming = ({ result }) => (result?.events || [])
      .filter(event => ["Service", "Event", "Prayer"].includes(event.kind) &&
        !event.paused && event.title && Number.isFinite(event.startAt) &&
        event.startAt >= Date.now())
      .sort((a, b) => a.startAt - b.startAt);
    try {
      const events = upcoming(await cache.load(month));
      if (events.length < 4) {
        const nextMonth = await cache.load(following).catch(() => null);
        const seen = new Set(events.map(event => event.id));
        if (nextMonth) events.push(...upcoming(nextMonth).filter(event => !seen.has(event.id)));
      }
      if (disposed || ticket !== eventRevision || cache.scope() !== scope || !events.length) return;
      const formatter = new Intl.DateTimeFormat("en", {
        timeZone: zone, weekday: "short", month: "short", day: "numeric",
        hour: "numeric", minute: "2-digit", timeZoneName: "short",
      });
      eventList.replaceChildren(...events.sort((a, b) => a.startAt - b.startAt).slice(0, 4).map(event => {
        const row = document.createElement("article"),
          kind = document.createElement("small"),
          body = document.createElement("div"),
          details = document.createElement("div"),
          name = document.createElement("strong"),
          time = document.createElement("time");
        body.className = "lc-home-event-body";
        details.className = "lc-home-event-details";
        name.textContent = event.title;
        time.dateTime = new Date(event.startAt).toISOString();
        time.textContent = formatter.format(event.startAt);
        kind.textContent = { Service: "CHURCH MEETING", Prayer: "GROUP PRAYER", Event: "EVENT" }[event.kind];
        const group = String(event.group || "").toLowerCase();
        const service = /sunday/i.test(event.title) ? "sunday-fellowship" :
          /bible study/i.test(event.title) ? "bible-study" :
          /prayer/i.test(event.title) ? "prayer-meeting" : "";
        const artwork = event.thumbnailUrl || (["ox", "man", "lion", "eagle"].includes(group)
          ? "/images/prayer-groups/" + group + ".png"
          : event.kind === "Service" && service ? "/images/service-reminders/" + service + ".png" : "");
        if (artwork) {
          const image = document.createElement("img");
          image.src = artwork;
          image.alt = "";
          image.loading = "lazy";
          image.classList.toggle("lc-home-event-group", Boolean(group));
          if (event.kind !== "Prayer") row.classList.add("lc-home-event-service");
          body.append(image);
        }
        details.append(name, time);
        if (group && event.owner) {
          const owner = document.createElement("span");
          owner.textContent = event.owner + " owns this week";
          details.append(owner);
        }
        body.append(details);
        row.append(kind, body);
        return row;
      }));
      nextEvent.hidden = false;
    } catch {}
  }
  const welcome = document.createElement("section"),
    welcomeText = document.createElement("p"),
    welcomeActions = document.createElement("div"),
    welcomeSignIn = document.createElement("button"),
    welcomeLater = document.createElement("button"),
    welcomeStatus = document.createElement("p");
  welcome.className = "lc-v2-returning-member";
  welcome.setAttribute("aria-label", "Welcome back");
  welcome.hidden = true;
  welcomeText.textContent =
    "Welcome back. Sign in again to restore your church access, saved items and history.";
  welcomeActions.className = "lc-v2-returning-actions";
  welcomeSignIn.type = welcomeLater.type = "button";
  welcomeSignIn.textContent = "Sign in with Google";
  welcomeLater.textContent = "Not now";
  welcomeLater.className = "lc-v2-returning-later";
  welcomeStatus.setAttribute("role", "status");
  welcomeActions.append(welcomeSignIn, welcomeLater);
  welcome.append(welcomeText, welcomeActions, welcomeStatus);
  root.prepend(welcome);
  let welcomeDismissed = false;
  const updateWelcome = (state) => {
    let returning = false;
    try {
      returning = localStorage.getItem("lc-returning-member") === "1";
    } catch {}
    welcome.hidden =
      welcomeDismissed ||
      !returning ||
      state.status !== "public" ||
      !!(state.user && !state.user.isAnonymous);
  };
  welcomeSignIn.onclick = async () => {
    welcomeSignIn.disabled = true;
    welcomeStatus.textContent = "";
    try {
      await services.session.signIn();
    } catch {
      welcomeStatus.textContent = "Sign-in could not finish. Please try again.";
    } finally {
      welcomeSignIn.disabled = false;
    }
  };
  welcomeLater.onclick = () => {
    welcomeDismissed = true;
    welcome.hidden = true;
  };
  function renderFresh(data) {
    if (disposed) return;
    freshList.replaceChildren();
    for (const [kind, fallback] of [
      ["Article", "/v2/articles/"],
      ["Summary", "/v2/summaries/"],
    ]) {
      const row = (data?.publications || [])
          .filter((item) => {
            if (
              item.kind !== kind ||
              typeof item.title !== "string" ||
              typeof item.url !== "string"
            )
              return false;
            try {
              return (
                new URL(item.url, document.location.origin).origin ===
                document.location.origin
              );
            } catch {
              return false;
            }
          })
          .sort((a, b) =>
            String(b.date || b.publishedAt || "").localeCompare(
              String(a.date || a.publishedAt || ""),
            ),
          )[0],
        a = document.createElement("a"),
        eyebrow = document.createElement("small"),
        title = document.createElement("strong");
      a.className = "lc-v2-publication";
      a.href = row ? "/v2/read/?url=" + encodeURIComponent(row.url) : fallback;
      eyebrow.textContent = "LATEST " + kind.toUpperCase();
      title.textContent =
        row?.title || "Explore our " + kind.toLowerCase() + "s";
      const copy = document.createElement("span"),
        icon = document.createElement("span"),
        arrow = document.createElement("span");
      copy.className = "lc-v2-publication-copy";
      copy.append(eyebrow, title);
      icon.className = "lc-v2-publication-icon";
      icon.setAttribute("aria-hidden", "true");
      icon.innerHTML =
        kind === "Article"
          ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="5" y="2" width="15" height="20" rx="3"/><path d="M9 7h7M9 11h7M9 15h4"/></svg>'
          : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 5C9 2 4 2 2 3v17c3-1 7-1 10 2 3-3 7-3 10-2V3c-2-1-7-1-10 2Zm0 0v17"/></svg>';
      arrow.className = "lc-v2-publication-arrow";
      arrow.setAttribute("aria-hidden", "true");
      arrow.textContent = "→";
      a.append(copy, icon, arrow);
      freshList.append(a);
    }
  }
  let disposed = false,
    unsubscribe,
    selected = null,
    continuing = null,
    idleTask = null,
    publicationScope = null,
    publicationRevision = 0;
  function update(state) {
    if (disposed) return;
    const rows =
      newestVideos(accountVideos(api,state));
    selected =
      rows.find((item) => /^[A-Za-z0-9_-]{11}$/.test(item.id || "")) || null;
    title.textContent = selected?.title || "Latest video unavailable";
    watch.disabled = !selected;
    videoMenu.hidden = !selected;
    videoMenu.open = false;
    if (selected)
      videoToggle.setAttribute(
        "aria-label",
        "More actions for " + selected.title,
      );
    if (selected) {
      art.dataset.lcDurationId = selected.id;
      const duration = selected.durationSeconds || selected.duration;
      if (duration) art.dataset.lcDurationSeconds = duration;
      else delete art.dataset.lcDurationSeconds;
      const href = "/Watch/?v=" + encodeURIComponent(selected.id);
      imageLink.href = titleLink.href = href;
      if (image.dataset.videoId !== selected.id) {
        image.dataset.videoId = selected.id;
        image.dataset.fallback = "";
        image.src =
          "https://i.ytimg.com/vi/" + selected.id + "/maxresdefault.jpg";
      }
    } else {
      delete art.dataset.lcDurationId;
      delete art.dataset.lcDurationSeconds;
      art.querySelector(".lc-app-duration")?.remove();
      image.removeAttribute("src");
      delete image.dataset.videoId;
      imageLink.removeAttribute("href");
      titleLink.removeAttribute("href");
    }
    badge.hidden =
      !selected || !window.LightCityLiveStatus?.isLive(selected.id);
  }
  const videoAction = (name, icon, fn) =>
    videoActions.append(
      menuButton(document, name, icon, async () => {
        videoMenu.open = false;
        const item = selected;
        if (!item) return;
        try {
          await fn(item);
        } catch {
          status.textContent =
            "Unable to complete that action. Please try again.";
        }
      }),
    );
  videoAction("Save video for later", "save", async (item) => {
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
  const shareUrl = (item) =>
    "https://lightcityfellowship.com/Watch/?v=" + encodeURIComponent(item.id);
  videoAction("Share", "share", async (item) => {
    if (navigator.share)
      await navigator.share({ title: item.title, url: shareUrl(item) });
    else {
      await navigator.clipboard.writeText(shareUrl(item));
      status.textContent = "Link copied.";
    }
  });
  videoAction("Copy link", "copy", async (item) => {
    await navigator.clipboard.writeText(shareUrl(item));
    status.textContent = "Link copied.";
  });
  videoAction("Settings", "settings", async () => services.openSettings?.());
  videoAction("Save to playlist", "playlist", async (item) => {
    const hub = await services.getHub();
    if (!hub.canUseCollections) {
      status.textContent = "Playlists are currently unavailable.";
      return;
    }
    await hub.choosePlaylist({ type: "media", id: item.id, mode: "video" });
  });
  async function loadFresh() {
    const ticket = ++publicationRevision;
    try {
      const data = await services.resources.get("publications");
      if (!disposed && ticket === publicationRevision) renderFresh(data);
    } catch {}
  }
  const publicationsChanged = () => void loadFresh();
  const onLive = () => update(services.session.state);
  function fallbackThumbnail() {
    if (image.dataset.videoId && !image.dataset.fallback) {
      image.dataset.fallback = "1";
      image.src =
        "https://i.ytimg.com/vi/" + image.dataset.videoId + "/hqdefault.jpg";
    }
  }
  image.onerror = fallbackThumbnail;
  image.onload = () => {
    if (image.naturalWidth > 0 && image.naturalWidth <= 120)
      fallbackThumbnail();
  };
  function openLatest(event) {
    if (
      event &&
      (event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey)
    )
      return;
    if (event) event.preventDefault();
    if (!selected) return;
    const item = selected;
    watch.disabled = true;
    void services
      .openWatch({ id: item.id })
      .catch(() => {
        if (!disposed)
          status.textContent = "Could not open this video. Please try again.";
      })
      .finally(() => {
        if (!disposed) watch.disabled = false;
      });
  }
  watch.onclick = openLatest;
  imageLink.onclick = titleLink.onclick = openLatest;
  let backgroundObserver;
  const updateBackground = () => {
    const target = window.matchMedia("(min-width: 960px)").matches
      ? fresh
      : art;
    root.style.setProperty(
      "--lc-home-background-height",
      Math.ceil(
        target.getBoundingClientRect().bottom -
          root.getBoundingClientRect().top,
      ) + "px",
    );
  };
  return {
    element: root,
    activate() {
      backgroundObserver = new ResizeObserver(updateBackground);
      backgroundObserver.observe(root);
      backgroundObserver.observe(fresh);
      backgroundObserver.observe(introduction);
      backgroundObserver.observe(art);
      window.addEventListener("resize", updateBackground);
      updateBackground();
      window.dispatchEvent(new Event("lightcity-shell-ready"));
      renderFresh(null);
      unsubscribe = services.session.subscribe((state) => {
        updateWelcome(state);
        update(state);
        const scope =
          state.status === "member"
            ? "member:" + state.user.uid
            : state.user && !state.user.isAnonymous
              ? "user:" + state.user.uid
              : "public";
        if (scope !== publicationScope) {
          publicationScope = scope;
          renderFresh(null);
          void loadFresh();
          void updateNextEvent();
        }
      });
      window.addEventListener(
        "lightcity-publications-updated",
        publicationsChanged,
      );
      window.addEventListener("lightcity-live-status", onLive);
      const load = () =>
        void import("./continue-view.mjs?v=song-progress-3")
          .then(({ createContinueView }) => {
            if (disposed) return;
            continuing = createContinueView({ document, api, services });
            continuingSlot.append(continuing.element);
            continuing.activate();
          })
          .catch(() => {});
      idleTask =
        typeof window.requestIdleCallback === "function"
          ? window.requestIdleCallback(load, { timeout: 4000 })
          : window.setTimeout(load, 300);
    },
    dispose() {
      backgroundObserver?.disconnect();
      window.removeEventListener("resize", updateBackground);
      disposed = true;
      ++publicationRevision;
      unsubscribe?.();
      window.removeEventListener(
        "lightcity-publications-updated",
        publicationsChanged,
      );
      window.removeEventListener("lightcity-live-status", onLive);
      if (idleTask !== null) {
        if (typeof window.cancelIdleCallback === "function")
          window.cancelIdleCallback(idleTask);
        else window.clearTimeout(idleTask);
      }
      continuing?.dispose();
      watch.onclick =
        imageLink.onclick =
        titleLink.onclick =
        image.onload =
        image.onerror =
          null;
    },
  };
}
