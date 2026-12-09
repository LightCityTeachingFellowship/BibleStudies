import { getLiveRecordings, isLive } from "/script/live-status.mjs";
import { setupStreamInbox } from "/script/stream-messages.mjs?v=reply-1";
// One feedback instance belongs to one Watch view and follows the current player.
export function createStreamFeedback({ document, window, services }) {
  const root = document.createElement("section");
  root.className = "lc-watch-feedback";
  root.innerHTML = `<div class="lc-watch-live-row"><span class="lc-watch-live" hidden>● LIVE</span><span class="lc-watch-viewers" hidden><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="7" r="3.5"/><path d="M5 21v-2.5a7 7 0 0 1 14 0V21"/></svg><span></span></span></div><button type="button" class="lc-stream-open" hidden>Stream feedback &amp; questions</button><section class="stream-admin-messages" hidden aria-label="Messages from LightCity" aria-live="polite" aria-relevant="additions"><div></div></section><dialog class="lc-stream-dialog" aria-labelledby="lc-stream-title"><div class="lc-stream-heading"><h2 id="lc-stream-title">Stream feedback &amp; questions</h2><button type="button" class="lc-stream-close" aria-label="Close feedback">×</button></div><form><label>What is happening?<select name="issue"><option value="ended">The stream has ended</option><option value="volume">The speaker volume is too low</option><option value="no-sound">No sound</option><option value="message">Question, answer or other message</option></select></label><p class="lc-stream-identity"></p><label class="lc-stream-name">Your name<input name="sender" type="text" autocomplete="name" maxlength="80" required></label><label class="lc-stream-message" hidden>Your question, answer or message<textarea name="message" rows="5" maxlength="2000"></textarea><small>Only the admin can read your message. Replies and messages to everyone watching appear below the player.</small></label><p>For an ended-stream report, we check the broadcast before alerting the admin. For audio problems, please check your device volume and mute setting first.</p><button type="submit" class="lc-stream-send">Send report</button></form><p class="lc-stream-status" role="status" aria-live="polite"></p><button type="button" class="lc-stream-recheck" hidden>Check again</button><button type="button" class="lc-stream-refresh" hidden>Refresh page</button></dialog>`;
  const q = (selector) => root.querySelector(selector),
    badge = q(".lc-watch-live"),
    viewers = q(".lc-watch-viewers"),
    viewerNumber = q(".lc-watch-viewers span"),
    open = q(".lc-stream-open"),
    dialog = q("dialog"),
    close = q(".lc-stream-close"),
    form = q("form"),
    issue = q("[name=issue]"),
    sender = q("[name=sender]"),
    note = q("[name=message]"),
    nameRow = q(".lc-stream-name"),
    textRow = q(".lc-stream-message"),
    identity = q(".lc-stream-identity"),
    status = q(".lc-stream-status"),
    submit = q(".lc-stream-send"),
    refresh = q(".lc-stream-refresh"),
    recheck = q(".lc-stream-recheck"),
    panel = q(".stream-admin-messages"),
    list = panel.firstElementChild;
  let id = "",
    inbox = null,
    owner = "",
    revision = 0,
    busy = false,
    disposed = false,
    seen = 0,
    confirmed = false,
    viewerFlight = null;
  const api = () => window.LightCityMembers || services.api;
  const currentOwner = () => {
    const a = api();
    return (a?.user?.uid || "public") + ":" + !!a?.library;
  };
  function fields() {
    const user = api()?.user,
      accountName =
        !user?.isAnonymous && user?.emailVerified && user?.displayName?.trim();
    nameRow.hidden = !!accountName;
    sender.required = !accountName;
    sender.disabled = !!accountName || busy;
    identity.textContent = accountName
      ? "Sending as " + accountName + "."
      : "Your name will be shown to the admin as a visitor-provided name.";
    textRow.hidden = issue.value !== "message";
    note.required = issue.value === "message";
    note.disabled = issue.disabled = busy;
    submit.disabled = busy;
    submit.textContent =
      issue.value === "message" ? "Send message" : "Send report";
  }
  function availability() {
    if (disposed || !id) return;
    const current = currentOwner();
    if (owner !== current) {
      owner = current;
      ++revision;
      seen = 0;
      dialog.close();
      status.textContent = "";
      sender.value = note.value = "";
      try {
        const saved = JSON.parse(
          window.sessionStorage.getItem("lc-recent-live-" + id) || "null",
        );
        if (saved?.owner === owner) seen = saved.at || 0;
      } catch {}
    }
    const state = services.session.state,
      a = api(),
      visible =
        state.status === "member" && Array.isArray(state.library)
          ? state.library
          : a?.publicLibrary || [],
      allowed = visible.some((item) => item.id === id);
    const live = allowed && isLive(id);
    if (live) {
      seen = Date.now();
      try {
        window.sessionStorage.setItem(
          "lc-recent-live-" + id,
          JSON.stringify({ at: seen, owner }),
        );
      } catch {}
    }
    const eligible = allowed && (live || confirmed || !!seen);
    badge.hidden = !live;
    if (!live) viewers.hidden = true;
    open.hidden = !eligible;
    inbox?.setEnabled(eligible);
    if (!eligible && dialog.open) dialog.close();
    fields();
  }
  async function refreshViewers() {
    if (
      disposed ||
      !id ||
      document.visibilityState === "hidden" ||
      viewerFlight
    )
      return;
    const target = id,
      account = currentOwner();
    viewerFlight = (async () => {
      try {
        await getLiveRecordings();
        if (disposed || id !== target || account !== currentOwner()) return;
        availability();
        if (!isLive(target)) return;
        const result = await api()?.getStreamStatus?.(target),
          count = result?.concurrentViewers;
        if (
          disposed ||
          id !== target ||
          account !== currentOwner() ||
          !isLive(target)
        )
          return;
        if (Number.isSafeInteger(count) && count >= 0) {
          viewerNumber.textContent = count.toLocaleString();
          viewers.setAttribute(
            "aria-label",
            count.toLocaleString() + " watching on YouTube",
          );
          viewers.hidden = false;
        } else viewers.hidden = true;
      } catch {
        if (!disposed && id === target) viewers.hidden = true;
      }
    })();
    try {
      await viewerFlight;
    } finally {
      viewerFlight = null;
    }
  }
  function setVideo(item) {
    const next = item?.kind === "archive" ? "" : item?.id || "";
    if (next === id) return;
    id = next;
    ++revision;
    owner = "";
    seen = 0;
    confirmed = false;
    inbox?.destroy();
    inbox = null;
    dialog.close();
    panel.hidden = true;
    list.replaceChildren();
    badge.hidden = viewers.hidden = open.hidden = true;
    if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return;
    inbox = setupStreamInbox({
      document,
      window,
      api,
      videoId: id,
      panel,
      list,
    });
    availability();
    void Promise.resolve(api()?.ready)
      .then(async () => {
        await getLiveRecordings().catch(() => {});
        const target = id;
        const result = await api()?.getStreamStatus?.(target);
        if (!disposed && id === target && result?.stream === true)
          confirmed = true;
        if (
          !disposed &&
          id === target &&
          isLive(target) &&
          Number.isSafeInteger(result?.concurrentViewers) &&
          result.concurrentViewers >= 0
        ) {
          viewerNumber.textContent = result.concurrentViewers.toLocaleString();
          viewers.setAttribute(
            "aria-label",
            result.concurrentViewers.toLocaleString() + " watching on YouTube",
          );
          viewers.hidden = false;
        }
      })
      .then(availability)
      .catch(() => availability());
  }
  async function report() {
    availability();
    if (busy || open.hidden) return;
    if (!form.reportValidity()) return;
    busy = true;
    const ticket = ++revision,
      account = currentOwner(),
      videoId = id;
    fields();
    recheck.hidden = refresh.hidden = true;
    status.textContent =
      issue.value === "message"
        ? "Sending your message…"
        : issue.value === "ended"
          ? "Checking whether the stream has ended…"
          : "Sending your report…";
    try {
      const result = await api().reportStreamIssue({
        videoId,
        issue: issue.value,
        senderName: sender.value.trim(),
        ...(issue.value === "message" ? { message: note.value.trim() } : {}),
      });
      if (
        disposed ||
        ticket !== revision ||
        account !== currentOwner() ||
        videoId !== id
      )
        return;
      status.textContent = result.message || "Your report was sent.";
      refresh.hidden = !result.refresh;
      recheck.hidden = !result.recheck;
      if (issue.value === "message" && result.state === "reported")
        note.value = "";
    } catch (error) {
      if (!disposed && ticket === revision && account === currentOwner())
        status.textContent =
          error?.message || "Your message could not be sent. Please try again.";
    } finally {
      busy = false;
      if (!disposed) fields();
    }
  }
  open.onclick = () => {
    fields();
    if (!dialog.open) dialog.showModal();
  };
  close.onclick = () => dialog.close();
  issue.onchange = () => {
    fields();
    status.textContent = "";
    refresh.hidden = recheck.hidden = true;
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    void report();
  };
  recheck.onclick = () => void report();
  refresh.onclick = () =>
    window.LightCityNavigationShell?.refresh?.() || window.location.reload();
  let outside = false;
  dialog.onpointerdown = (e) => {
    const r = dialog.getBoundingClientRect();
    outside =
      e.target === dialog &&
      (e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom);
  };
  dialog.onclick = (e) => {
    if (outside && e.target === dialog) dialog.close();
    outside = false;
  };
  window.addEventListener("lightcity-live-status", availability);
  window.addEventListener("lightcity-members-changed", availability);
  const viewerTimer = window.setInterval(() => void refreshViewers(), 30000);
  const unsub = services.session.subscribe(availability);
  return {
    element: root,
    setVideo,
    dispose() {
      disposed = true;
      ++revision;
      window.clearInterval(viewerTimer);
      unsub?.();
      inbox?.destroy();
      window.removeEventListener("lightcity-live-status", availability);
      window.removeEventListener("lightcity-members-changed", availability);
      if (dialog.open) dialog.close();
    },
  };
}
