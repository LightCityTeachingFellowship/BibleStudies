import {
  element as el,
  icon,
  safeUrl,
  sitePath,
  isMemberAccount,
} from "./hub-core.mjs";
const api = () => globalThis.LightCityMembers;
let playlists = [],
  playlistUntil = 0,
  playlistFlight = null,
  inboxFlight = null,
  inboxData = { items: [], unread: 0 },
  revision = 0,
  dialog = null,
  lastFocus = null;
const signal = () =>
  window.dispatchEvent(new Event("lightcity-playlists-changed"));
const signed = () => api()?.user && !api().user.isAnonymous;
const key = () => (signed() ? api().user.uid : "device");
const friendly = (e) =>
  e?.code?.includes("unauthenticated")
    ? "Please refresh the page and try again."
    : e?.code?.includes("permission-denied")
      ? "Your access changed. Please refresh the page."
      : e?.code?.includes("not-found")
        ? "This resource is no longer available."
        : e?.code?.includes("resource-exhausted")
          ? e.message
          : "Could not connect. Please try again.";
function action(text, fn, cls = "") {
  const b = el("button", text, "lc-hub-button " + cls);
  b.type = "button";
  b.onclick = fn;
  return b;
}
function dismiss() {
  if (dialog?.open) dialog.close();
}
function modal(title) {
  dismiss();
  const d = el("dialog", "", "lc-hub-dialog"),
    head = el("div", "", "lc-hub-dialog-head"),
    h = el("h2", title),
    close = action("", () => d.close(), "lc-hub-icon");
  close.innerHTML = icon("close");
  close.setAttribute("aria-label", "Close " + title);
  head.append(h, close);
  d.append(head);
  document.body.append(d);
  lastFocus = document.activeElement;
  d.setAttribute("aria-label", title);
  d.addEventListener("click", (e) => {
    if (e.target !== d) return;
    const r = d.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      d.close();
  });
  d.addEventListener("close", () => {
    d.remove();
    if (dialog === d) dialog = null;
    lastFocus?.isConnected && lastFocus.focus();
  });
  dialog = d;
  d.showModal();
  return d;
}
async function signIn() {
  try {
    await api()?.signInForVideos();
    dismiss();
  } catch (e) {
    if (
      e?.code !== "auth/popup-closed-by-user" &&
      e?.code !== "auth/cancelled-popup-request"
    )
      alert("Sign-in could not finish. Please try again.");
  }
}
function account() {
  if (!isMemberAccount()) return;
  const d = modal("Your account"),
    user = signed() ? api().user : null;
  if (user) {
    const card = el("div", "", "lc-hub-account-summary");
    card.append(
      avatar(user),
      el("h3", user.displayName || "Your account"),
      el("p", user.email || ""),
      el(
        "span",
        Array.isArray(api().library) ? "Church member" : "Signed in",
        "lc-hub-label",
      ),
    );
    d.append(
      card,
      action("Switch account", signIn),
      action("Sign out", async () => {
        try {
          await api().signOut();
          dismiss();
        } catch {
          d.append(el("p", "Could not sign out. Please try again."));
        }
      }),
    );
  }
  const link = el("a", "My study library", "lc-hub-button");
  link.href = sitePath("/MyLibrary/");
  d.append(link, action("Settings", settings));
}
export function avatar(user) {
  const node = el(
    "span",
    (user?.displayName || user?.email || "L").trim().slice(0, 1).toUpperCase(),
    "lc-hub-avatar",
  );
  try {
    const url = new URL(user?.photoURL);
    if (
      url.protocol === "https:" &&
      /(^|\.)googleusercontent\.com$|(^|\.)ggpht\.com$/.test(url.hostname)
    ) {
      const img = el("img");
      img.src = url.href;
      img.alt = "";
      img.referrerPolicy = "no-referrer";
      img.decoding = "async";
      img.onerror = () => img.remove();
      node.append(img);
    }
  } catch {}
  return node;
}
const isNativeApp = () =>
  Boolean(
    globalThis.Capacitor?.isNativePlatform?.() ||
      (globalThis.androidBridge && globalThis.Capacitor?.nativePromise),
  );
function installSetting() {
  const section = el("section", "", "lc-hub-setting"),
    status = el("p", "", "lc-hub-muted");
  status.setAttribute("role", "status");
  const ua = navigator.userAgent || "",
    ios =
      /iPad|iPhone|iPod/.test(ua) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1),
    android = /Android/i.test(ua);
  const install = action(
    ios
      ? "Add to Home Screen"
      : android
        ? "Install Android App"
        : "Install as an app",
    async () => {
      if (ios) {
        status.textContent = "Open Share, then choose Add to Home Screen.";
        return;
      }
      if (android) {
        window.location.assign(sitePath("/downloads/"));
        return;
      }
      try {
        const prompt = window.LightCityDeferredInstallPrompt;
        if (prompt) {
          await prompt.prompt();
          await prompt.userChoice;
          window.LightCityDeferredInstallPrompt = null;
          return;
        }
        if (globalThis.LightCityInstall?.request) {
          status.textContent = await globalThis.LightCityInstall.request();
          return;
        }
        status.textContent =
          "Open your browser menu and choose Install app or Add to Home Screen.";
      } catch {
        status.textContent =
          "Open your browser menu and choose Install app or Add to Home Screen.";
      }
    },
  );
  section.append(el("h3", "App"), install, status);
  return section;
}
function nativeAppInfo() {
  const section = el("section", "", "lc-hub-setting lc-native-app-info"),
    version = el("p", "Current version: loading…", "lc-hub-muted"),
    status = el("p", "Checking for updates…", "lc-hub-muted");
  status.setAttribute("role", "status");
  const check = action("Check for updates", () => void inspect()),
    update = action("Update app", async () => {
      update.disabled = true;
      status.textContent = "Downloading the update…";
      try {
        await plugin.download();
        status.textContent =
          "The app will prompt you when the update is ready.";
      } catch {
        status.textContent = "Could not start the update. Please try again.";
        update.disabled = false;
      }
    });
  check.hidden = true;
  update.hidden = true;
  section.append(el("h3", "App information"), version, status, check, update);
  let plugin;
  async function inspect() {
    check.disabled = true;
    status.textContent = "Checking for updates…";
    try {
      const result = await plugin.check();
      if (!section.isConnected) return;
      update.hidden = !result.available;
      check.hidden = result.available;
      status.textContent = result.available
        ? "Version " + result.latestVersion + " is available."
        : "LightCity is up to date.";
    } catch {
      if (section.isConnected) {
        status.textContent = "Could not check for updates. Please try again.";
        check.hidden = false;
      }
    } finally {
      check.disabled = false;
    }
  }
  void import("/script/native/capacitor-core.mjs")
    .then(async ({ registerPlugin }) => {
      plugin = registerPlugin("LightCityUpdate");
      const info = await plugin.getVersion();
      if (!section.isConnected) return;
      version.textContent = "Current version: " + info.version;
      await inspect();
    })
    .catch(() => {
      if (section.isConnected) {
        version.textContent = "Current version unavailable.";
        status.textContent =
          "Update information is unavailable in this app version.";
      }
    });
  return section;
}
function settingHeading(title, explanation) {
  const row = el("div", "", "lc-setting-heading"),
    heading = el("h3", title),
    help = el("details", "", "lc-setting-help"),
    trigger = el("summary", "?"),
    text = el("div", "", "lc-setting-help-popover");
  for (const paragraph of Array.isArray(explanation)
    ? explanation
    : [explanation])
    text.append(el("p", paragraph));
  trigger.setAttribute("aria-label", "About " + title.toLowerCase());
  help.append(trigger, text);
  row.append(heading, help);
  return row;
}
function settings() {
  const d = modal("Settings");
  d.classList.add("lc-hub-settings");
  d.addEventListener("click", (event) => {
    for (const help of d.querySelectorAll(".lc-setting-help[open]"))
      if (!help.contains(event.target)) help.open = false;
  });
  const appearance = el("section", "", "lc-hub-setting"),
    themeLabel = el("label", "", "lc-hub-theme-choice"),
    themeSelect = el("select");
  themeSelect.setAttribute("aria-label", "App theme");
  for (const [value, label] of [
    ["system", "System default"],
    ["light", "Light"],
    ["dark", "Dark"],
  ]) {
    const option = el("option", label);
    option.value = value;
    themeSelect.append(option);
  }
  function paintTheme() {
    let saved;
    try {
      saved = localStorage.getItem("theme");
    } catch {}
    themeSelect.value =
      saved === "darkMODE"
        ? "dark"
        : saved === "lightMODE"
          ? "light"
          : "system";
  }
  themeSelect.addEventListener("change", () => {
    const choice = themeSelect.value,
      dark =
        choice === "dark" ||
        (choice === "system" &&
          matchMedia("(prefers-color-scheme: dark)").matches),
      sheet = document.getElementById("theme-stylesheet");
    try {
      localStorage.setItem(
        "theme",
        choice === "system" ? "systemMODE" : dark ? "darkMODE" : "lightMODE",
      );
    } catch {}
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.body.classList.toggle("darkmode", dark);
    if (sheet)
      sheet.href = new URL(
        "style/" + (dark ? "darkMODE" : "lightMODE") + ".css",
        new URL(sitePath("/"), location.origin),
      ).href;
  });
  themeLabel.append(el("span", "App theme"), themeSelect);
  appearance.append(el("h3", "Appearance"), themeLabel);
  d.append(appearance);
  if (!isNativeApp()) d.append(installSetting());
  const playback = el("section", "", "lc-hub-setting"),
    playbackLabel = el("label", "", "lc-hub-setting-toggle"),
    autoAudio = el("input");
  autoAudio.type = "checkbox";
  autoAudio.setAttribute("role", "switch");
  try {
    autoAudio.checked = localStorage.getItem("lc-minimize-audio") === "1";
  } catch {}
  autoAudio.addEventListener("change", () => {
    try {
      localStorage.setItem("lc-minimize-audio", autoAudio.checked ? "1" : "0");
    } catch {}
    window.dispatchEvent(new Event("lightcity-playback-settings-changed"));
  });
  playbackLabel.append(
    el("span", "Switch video to audio when I minimise"),
    autoAudio,
  );
  const miniLabel = el("label", "", "lc-hub-setting-toggle"),
    mini = el("input");
  mini.type = "checkbox";
  mini.setAttribute("role", "switch");
  mini.checked = true;
  try {
    mini.checked = localStorage.getItem("lc-mini-player") !== "0";
  } catch {}
  mini.addEventListener("change", () => {
    try {
      localStorage.setItem("lc-mini-player", mini.checked ? "1" : "0");
    } catch {}
    window.dispatchEvent(new Event("lightcity-playback-settings-changed"));
  });
  miniLabel.append(el("span", "In App Mini-player"), mini);
  playback.append(
    settingHeading("Playback", [
      "When audio is available, continue listening after you leave the app or lock your screen. If Do Not Disturb is on, playback may not start automatically.",
      "When In App Mini-player is off, playback stops when you leave the video or audio page.",
    ]),
    playbackLabel,
    miniLabel,
  );
  d.append(playback);
  paintTheme();
  const observer = new MutationObserver(paintTheme);
  observer.observe(document.body, {
    attributes: true,
    attributeFilter: ["class"],
  });
  d.addEventListener("close", () => observer.disconnect(), { once: true });
  const box = el("section", "", "lc-hub-setting"),
    title = settingHeading(
      "Notifications",
      "The bell keeps recent announcements here even when push notifications are off.",
    ),
    status = el("p", "", "lc-hub-muted");
  status.setAttribute("role", "status");
  let busy = false,
    message = "";
  const toggleLabel = el("label", "", "lc-hub-setting-toggle"),
    toggle = el("input");
  toggle.type = "checkbox";
  toggle.setAttribute("role", "switch");
  toggleLabel.append(el("span", "Notifications on this device"), toggle);
  toggle.addEventListener("change", async () => {
    const desired = toggle.checked,
      controls = globalThis.LightCityNotificationSettings;
    if (!controls || busy) return;
    busy = true;
    message = "";
    paint();
    try {
      message =
        (await (desired ? controls.enable() : controls.disable())) || "";
    } catch {
      message = "Could not change notifications. Please try again.";
    } finally {
      busy = false;
      paint();
    }
  });
  function paint() {
    if (!d.isConnected) return;
    const state = globalThis.LightCityNotificationSettings?.getState();
    toggle.disabled = busy || !state?.supported;
    toggle.checked = Boolean(state?.enabled);
    status.textContent = busy
      ? "Updating notifications…"
      : !state
        ? "Notification controls are loading…"
        : !state.supported
          ? /iPad|iPhone|iPod/.test(navigator.userAgent) ||
            (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
            ? "On iPhone or iPad, add LightCity to your home screen to enable notifications."
            : window.isSecureContext === false
              ? "Open LightCity over HTTPS or on localhost to enable notifications."
              : "Push notifications are unavailable in this browser or device. Check browser notification settings."
          : state.permission === "denied"
            ? "Notifications are blocked. Allow notifications for LightCity in your phone or browser settings, then try again here."
            : message ||
              (state.enabled
                ? "Notifications are enabled on this device."
                : "Notifications are off on this device.");
  }
  box.append(
    title,
    status,
    toggleLabel,
    action("Open notification inbox", inbox),
  );
  d.append(box);
  paint();
  window.addEventListener("lightcity-notification-settings-ready", paint, {
    once: true,
  });
  window.addEventListener("focus", paint);
  document.addEventListener("visibilitychange", paint);
  d.addEventListener(
    "close",
    () => {
      window.removeEventListener(
        "lightcity-notification-settings-ready",
        paint,
      );
      window.removeEventListener("focus", paint);
      document.removeEventListener("visibilitychange", paint);
    },
    { once: true },
  );
  const historyActions = [
    [
      "Clear reading history",
      "reading",
      globalThis.LightCityClearReadingHistory,
    ],
    [
      "Clear video and audio history",
      "video and audio",
      globalThis.LightCityClearMediaHistory,
    ],
    ["Clear quiz history", "quiz", globalThis.LightCityClearQuizHistory],
  ];
  if (historyActions.some(([, , fn]) => typeof fn === "function")) {
    const section = el("section", "", "lc-hub-setting lc-history-settings"),
      message = el("p", "", "lc-hub-small");
    message.setAttribute("role", "status");
    section.append(
      settingHeading("History", [
        "Clearing history keeps your saved resources and playlists.",
        "Clearing quiz history also removes quiz progress and previous attempts.",
      ]),
    );
    for (const [label, kind, fn] of historyActions) {
      if (typeof fn !== "function") continue;
      const button = action(label, async () => {
        if (
          !confirm(
            kind === "quiz"
              ? "Clear your quiz history, including progress and previous attempts? Saved quizzes will be kept."
              : "Clear your " + kind + " history? Saved items will be kept.",
          )
        )
          return;
        button.disabled = true;
        message.textContent = "Clearing " + kind + " history…";
        try {
          await fn();
          message.textContent =
            kind.charAt(0).toUpperCase() + kind.slice(1) + " history cleared.";
        } catch {
          message.textContent =
            "Could not clear " + kind + " history. Please try again.";
        } finally {
          button.disabled = false;
        }
      });
      section.append(button);
    }
    section.append(message);
    d.append(section);
  }
  if (isNativeApp()) d.append(nativeAppInfo());
}
async function loadPlaylists(force = false) {
  await api()?.ready;
  if (!isMemberAccount()) {
    playlists = [];
    return [];
  }
  if (!force && playlistUntil > Date.now()) return playlists;
  if (playlistFlight) {
    if (!force) return playlistFlight;
    await playlistFlight.catch(() => {});
    return loadPlaylists(true);
  }
  const owner = key(),
    ticket = revision;
  playlistFlight = (async () => {
    const result = await api().getStudyCollections();
    if (ticket !== revision || owner !== key()) return [];
    playlists = result.playlists || [];
    playlistUntil = Date.now() + 30000;
    signal();
    return playlists;
  })();
  const flight = playlistFlight;
  try {
    return await flight;
  } finally {
    if (playlistFlight === flight) playlistFlight = null;
  }
}
async function mutate(data) {
  const owner = key(),
    ticket = revision;
  const result = await api().updateStudyCollection(data);
  if (owner !== key() || ticket !== revision) return null;
  playlistUntil = 0;
  await loadPlaylists(true);
  return result;
}
function createForm(d, item) {
  const form = el("form", "", "lc-hub-create"),
    label = el("label", "New playlist"),
    input = el("input"),
    submit = el("button", "Create playlist", "lc-hub-button lc-hub-primary"),
    feedback = el("p", "", "lc-hub-small");
  input.maxLength = 80;
  input.required = true;
  input.placeholder = "e.g. Prayer, Family study";
  input.id = "lc-playlist-name";
  label.htmlFor = input.id;
  submit.type = "submit";
  form.append(label, input, submit, feedback);
  form.onsubmit = async (e) => {
    e.preventDefault();
    submit.disabled = true;
    feedback.textContent = "Creating…";
    try {
      const result = await mutate({ action: "create", name: input.value });
      if (!result || !d.isConnected) return;
      if (item) await mutate({ action: "add", playlistId: result.id, item });
      if (d.isConnected) {
        feedback.textContent = item
          ? "Saved to your new playlist."
          : "Playlist created.";
        input.value = "";
      }
    } catch (error) {
      if (d.isConnected) feedback.textContent = friendly(error);
    } finally {
      submit.disabled = false;
    }
  };
  d.append(form);
}
async function choosePlaylist(item) {
  if (!isMemberAccount()) return;
  const d = modal(item ? "Save to playlist" : "Create a playlist");
  const list = el("div", "", "lc-hub-picker"),
    status = el("p", "Loading your playlists…", "lc-hub-muted");
  d.append(status, list);
  createForm(d, item);
  const paint = () => {
    if (!d.isConnected) return;
    status.textContent = playlists.length
      ? "Private to your account."
      : "Create your first playlist below.";
    list.replaceChildren(
      ...playlists.map((p) =>
        action(p.name + " · " + p.items.length, async (e) => {
          if (!item) {
            showPlaylist(p.id);
            return;
          }
          const b = e.currentTarget;
          b.disabled = true;
          try {
            await mutate({ action: "add", playlistId: p.id, item });
            if (d.isConnected) status.textContent = "Saved to " + p.name + ".";
          } catch (error) {
            if (d.isConnected) status.textContent = friendly(error);
          } finally {
            b.disabled = false;
          }
        }),
      ),
    );
  };
  const changed = () => paint();
  window.addEventListener("lightcity-playlists-changed", changed);
  d.addEventListener(
    "close",
    () => window.removeEventListener("lightcity-playlists-changed", changed),
    { once: true },
  );
  try {
    await loadPlaylists();
    paint();
  } catch (error) {
    status.textContent = friendly(error);
  }
}
function showPlaylist(id) {
  const p = playlists.find((p) => p.id === id);
  if (!p) return;
  const d = modal(p.name),
    status = el("p", p.items.length + " resources · Private", "lc-hub-muted"),
    tools = el("div", "", "lc-hub-actions"),
    list = el("div", "", "lc-hub-playlist-items");
  d.append(status, tools, list);
  tools.append(
    action("Rename", () => {
      const form = el("form", "", "lc-hub-create"),
        input = el("input"),
        save = el("button", "Save name", "lc-hub-button lc-hub-primary");
      input.value = p.name;
      input.maxLength = 80;
      input.required = true;
      input.setAttribute("aria-label", "Playlist name");
      save.type = "submit";
      form.append(input, save);
      form.onsubmit = async (e) => {
        e.preventDefault();
        save.disabled = true;
        try {
          if (
            await mutate({
              action: "rename",
              playlistId: id,
              name: input.value,
            })
          )
            showPlaylist(id);
        } catch (error) {
          status.textContent = friendly(error);
          save.disabled = false;
        }
      };
      tools.replaceChildren(form);
      input.focus();
    }),
    action("Delete playlist", async () => {
      if (
        !confirm(
          "Delete “" +
            p.name +
            "”? Your saved resources and history will be kept.",
        )
      )
        return;
      try {
        await mutate({ action: "delete", playlistId: id });
        dismiss();
      } catch (error) {
        status.textContent = friendly(error);
      }
    }),
  );
  if (p.unavailableCount)
    d.append(
      el(
        "p",
        "Some resources are no longer available to your account.",
        "lc-hub-small",
      ),
    );
  if (!p.items.length)
    list.append(
      el("p", "Use “Save to playlist” on any resource to add it here."),
    );
  for (const item of p.items) {
    const row = el("div", "", "lc-hub-inbox-row"),
      link = el("a", item.title),
      kind = el(
        "span",
        item.mode === "audio" ? "Audio" : item.kind,
        "lc-hub-label",
      );
    link.href = safeUrl(item.url) || sitePath("/MyLibrary/");
    link.prepend(kind);
    const remove = action("Remove", async () => {
      remove.disabled = true;
      try {
        if (
          await mutate({
            action: "remove",
            playlistId: id,
            item: {
              type: item.type,
              id: item.id,
              ...(item.mode ? { mode: item.mode } : {}),
            },
          })
        )
          showPlaylist(id);
      } catch (error) {
        status.textContent = friendly(error);
        remove.disabled = false;
      }
    });
    row.append(link, remove);
    list.append(row);
  }
}
function paintBells() {
  for (const b of document.querySelectorAll("[data-hub-bell]")) {
    const count = inboxData.unread;
    b.setAttribute(
      "aria-label",
      count ? `Notifications, ${count} unread` : "Notifications",
    );
    const badge = b.querySelector("span");
    badge.textContent = count > 99 ? "99+" : String(count);
    badge.hidden = !count;
  }
}
async function loadInbox(force = false) {
  if (inboxFlight) {
    if (!force) return inboxFlight;
    await inboxFlight.catch(() => {});
    return loadInbox(true);
  }
  const owner = key(),
    ticket = revision;
  inboxFlight = (async () => {
    await api()?.ready;
    const data = await api().getNotificationInbox();
    if (owner !== key() || ticket !== revision) return null;
    inboxData = data;
    if (document.visibilityState === "visible")
      for (const item of data.items.filter((item) => !item.read)) {
        const target = new URL(item.url, location.origin),
          current = new URL(location.href);
        const matches =
          item.type === "media"
            ? /\/Watch\/?$/i.test(current.pathname) &&
              current.searchParams.get("v") === item.id
            : decodeURI(current.pathname) === decodeURI(target.pathname);
        if (matches)
          try {
            await api().updateNotificationInbox({
              action: "read",
              notificationId: item.notificationId,
            });
            if (ticket !== revision || owner !== key()) return null;
            item.read = true;
          } catch {}
      }
    data.unread = data.items.filter((item) => !item.read).length;
    paintBells();
    return data;
  })();
  const flight = inboxFlight;
  try {
    return await flight;
  } finally {
    if (inboxFlight === flight) inboxFlight = null;
  }
}
async function inbox() {
  const d = modal("Notifications"),
    status = el("p", "Loading announcements…", "lc-hub-muted"),
    list = el("div", "", "lc-hub-inbox"),
    mark = action("Mark all read", async () => {
      mark.disabled = true;
      try {
        await api().updateNotificationInbox({ action: "readAll" });
        await loadInbox(true);
        paint();
      } catch (error) {
        status.textContent = friendly(error);
      } finally {
        mark.disabled = false;
      }
    });
  d.append(status, mark, action("Notification settings", settings), list);
  function paint() {
    if (!d.isConnected) return;
    status.textContent = inboxData.items.length
      ? "Recent announcements for your account."
      : "No recent announcements. New ones will appear here.";
    list.replaceChildren(
      ...inboxData.items.map((item) => {
        const row = el(
            "div",
            "",
            "lc-hub-inbox-row" + (item.read ? "" : " lc-hub-unread"),
          ),
          a = el("a"),
          kind = el("span", item.kind, "lc-hub-label");
        a.href = safeUrl(item.url) || sitePath("/MyLibrary/");
        a.append(
          kind,
          el("strong", item.title),
          el("small", new Date(item.sentAt).toLocaleString()),
        );
        a.onclick = (e) => {
          e.preventDefault();
          const owner = key(),
            ticket = revision;
          void api()
            .updateNotificationInbox({
              action: "read",
              notificationId: item.notificationId,
            })
            .then(() => {
              if (owner !== key() || ticket !== revision) return;
              item.read = true;
              inboxData.unread = inboxData.items.filter((i) => !i.read).length;
              paintBells();
            })
            .catch(() => {});
          if (globalThis.LightCityNavigationShell?.openURL?.(a.href)) dismiss();
          else location.assign(a.href);
        };
        row.append(a);
        return row;
      }),
    );
  }
  try {
    if (await loadInbox(true)) paint();
  } catch (error) {
    status.textContent = friendly(error);
    d.append(action("Retry", inbox));
  }
}
function mount() {
  const restoring =
    api()?.loading ??
    document.documentElement.classList.contains("lc-member-restoring");
  function pending(host) {
    let n = host.querySelector(".lc-hub-account-pending");
    if (!n) {
      n = el("span", "", "lc-hub-account-pending lc-hub-icon");
      n.setAttribute("role", "status");
      n.setAttribute("aria-label", "Loading your account");
      n.append(el("span", "", "lc-hub-avatar"));
      host.append(n);
    }
    n.hidden = !restoring;
  }
  const allowed = isMemberAccount();
  document.body.classList.toggle("lc-member-tools", allowed);
  const modern = document.querySelector(".lc-shell-tools"),
    hosts = modern
      ? [modern]
      : [
          ...document.querySelectorAll(
            ".mobileControls, #desktopHeader .homeHeaderNav, .home-header-controls",
          ),
        ];
  for (const host of hosts) {
    let bar = host.querySelector(".lc-hub-header-tools");
    if (!bar) {
      bar = el("div", "", "lc-hub-header-tools");
      const bell = action("", inbox, "lc-hub-icon");
      bell.innerHTML = icon("bell");
      bell.dataset.hubBell = "";
      bell.setAttribute("aria-label", "Notifications");
      const badge = el("span", "", "lc-hub-count");
      badge.hidden = true;
      bell.append(badge);
      bar.append(bell);
      if (host.classList.contains("mobileControls")) host.prepend(bar);
      else host.append(bar);
    }
    let user = bar.querySelector("[data-hub-account]");
    if (!user) {
      user = action("", account, "lc-hub-icon lc-hub-profile-button");
      user.dataset.hubAccount = "";
      user.setAttribute("aria-label", "Your account and settings");
      bar.append(user);
    }
    user.hidden = restoring || !allowed;
    user.replaceChildren(avatar(allowed ? api().user : null));
    let library = bar.querySelector("[data-hub-library]");
    if (!library) {
      library = el("a", "", "lc-hub-icon lc-hub-library-link");
      library.dataset.hubLibrary = "";
      library.href = sitePath("/MyLibrary/");
      library.title = "My library";
      library.setAttribute("aria-label", "My library");
      library.innerHTML = icon("bookmark");
      bar.append(library);
    }
    library.hidden = restoring || allowed;
    pending(bar);
  }
  const bottom = document.querySelector(".home-bottom-nav");
  if (bottom) {
    let b = bottom.querySelector("[data-hub-mobile-account]");
    if (!b) {
      b = el("a", "", "lc-hub-mobile-account");
      b.href = sitePath("/MyLibrary/");
      b.title = "My library";
      b.dataset.hubMobileAccount = "";
      b.setAttribute("aria-label", "My library");
      bottom.append(b);
    }
    b.hidden = restoring || !allowed;
    b.replaceChildren(avatar(allowed ? api().user : null), el("span", "You"));
    bottom.classList.toggle("lc-has-account", allowed);
    let library = bottom.querySelector("[data-hub-mobile-library]");
    if (!library) {
      library = el("a", "", "lc-hub-mobile-library");
      library.dataset.hubMobileLibrary = "";
      library.href = sitePath("/MyLibrary/");
      library.title = "My library";
      library.setAttribute("aria-label", "My library");
      library.innerHTML = icon("bookmark");
      bottom.append(library);
    }
    library.hidden = restoring || allowed;
    pending(bottom);
    bottom.classList.toggle("lc-has-library", !allowed);
  }
  document.body.classList.add("lc-account-hub-ready");
  paintBells();
  const watch = document.querySelector(".watch-menu-panel");
  if (watch && !watch.querySelector("[data-hub-watch-settings]")) {
    const b = action("Settings", () => {
      document.getElementById("watch-menu").open = false;
      settings();
    });
    b.dataset.hubWatchSettings = "";
    const i = el("span");
    i.innerHTML = icon("settings");
    b.prepend(i);
    watch.append(b);
  }
  if (watch && !watch.querySelector("[data-hub-playlist]")) {
    const b = action("Save to playlist", () => {
      document.getElementById("watch-menu").open = false;
      choosePlaylist({
        type: "media",
        id: new URLSearchParams(location.search).get("v"),
        mode:
          document.querySelector(".lc-media-viewport.lc-audio-mode") ||
          new URLSearchParams(location.search).get("mode") === "audio"
            ? "audio"
            : "video",
      });
    });
    b.dataset.hubPlaylist = "";
    b.prepend(el("span", ""));
    b.firstChild.innerHTML = icon("playlist");
    watch.append(b);
  }
}
function changeAccount() {
  revision++;
  playlists = [];
  playlistUntil = 0;
  playlistFlight = null;
  inboxData = { items: [], unread: 0 };
  inboxFlight = null;
  dismiss();
  mount();
  paintBells();
  signal();
  void loadInbox().catch(() => {});
}
export const hub = {
  refreshChrome: mount,
  openAccount: account,
  openSettings: settings,
  openInbox: inbox,
  choosePlaylist,
  loadPlaylists,
  showPlaylist,
  get canUseCollections() {
    return isMemberAccount();
  },
  get playlists() {
    return playlists;
  },
  get signedIn() {
    return Boolean(signed());
  },
};
globalThis.LightCityHub = hub;
window.addEventListener(
  "lightcity-add-to-playlist",
  (e) => void choosePlaylist(e.detail),
);
window.addEventListener("lightcity-members-changed", changeAccount);
window.addEventListener("lightcity-notification-arrived", () => {
  if (document.visibilityState === "visible")
    void loadInbox(true).catch(() => {});
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible")
    void loadInbox(true).catch(() => {});
});
const poll = setInterval(() => {
  if (document.visibilityState === "visible")
    void loadInbox(true).catch(() => {});
}, 60000);
poll.unref?.();
mount();
void loadInbox().catch(() => {});
