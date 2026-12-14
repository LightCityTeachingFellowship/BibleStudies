const api = () => globalThis.LightCityMembers,
  el = (tag, text, cls) => {
    const n = document.createElement(tag);
    if (text) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };
let data = null,
  owner = "",
  generation = 0,
  flight = false;
function badge() {
  if (!data?.self.group) return null;
  const n = el("a", "", "lc-prayer-badge");
  n.href = "/Calendar/";
  const img = el("img");
  img.src = "/images/prayer-groups/" + data.self.group.toLowerCase() + ".png";
  img.alt = "";
  n.append(
    img,
    el(
      "span",
      data.self.group +
        " prayer group" +
        (data.self.leader ? " · ★ Leader" : ""),
    ),
  );
  return n;
}
function paint() {
  const verified = Array.isArray(api()?.library) && api()?.user?.uid === owner;
  for (const host of document.querySelectorAll(
    ".lc-hub-account-summary,.lc-hub-profile-name",
  )) {
    const old = host.querySelector(".lc-prayer-badge"),
      key =
        verified && data?.self.group
          ? data.self.group + ":" + data.self.leader
          : "";
    if (old?.dataset.prayerBadge === key) continue;
    old?.remove();
    const n = verified ? badge() : null;
    if (n) {
      n.dataset.prayerBadge = key;
      host.append(n);
    }
  }
  const home = document.getElementById("app-home-main");
  if (!home) return;
  let banner = document.getElementById("prayer-now");
  const now = Date.now() + (data?.clockOffset || 0),
    event =
      verified &&
      data?.events?.find((e) => !e.paused && e.startAt <= now && e.endAt > now);
  if (!event) {
    banner?.remove();
    return;
  }
  if (banner?.dataset.session === event.id) return;
  banner?.remove();
  banner = el("section", "", "lc-prayer-banner");
  banner.id = "prayer-now";
  banner.dataset.session = event.id;
  const img = el("img");
  img.src = "/images/prayer-groups/" + event.group.toLowerCase() + ".png";
  img.alt = event.group + " insignia";
  const body = el("div");
  body.append(
    el("h2", event.group + " prayer time"),
    el(
      "p",
      data.self.group === event.group
        ? "It’s time for your group to pray on WhatsApp."
        : event.group + " group is scheduled to pray now.",
    ),
    el(
      "p",
      (data.leaders?.[event.group]
        ? "Leader: " + data.leaders[event.group] + " · "
        : "") +
        data.weekOwner +
        " owns this week.",
    ),
  );
  if (event.family) body.append(el("p", "Family to pray for: " + event.family));
  const calendar = el("a", "Prayer calendar →");
  calendar.href = "/Calendar/";
  body.append(calendar);
  if (data.self.group !== event.group) {
    const join = el("button", "Ask to join");
    join.type = "button";
    join.onclick = async () => {
      join.disabled = true;
      try {
        const result = await api().preparePrayerJoin({
          date: event.date,
          group: event.group,
        });
        if (owner !== api()?.user?.uid) return;
        const link = el("a", "Open WhatsApp message");
        link.href = result.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        body.append(link);
        link.click();
      } catch (error) {
        body.append(el("p", error.message || "Could not prepare the message."));
      } finally {
        join.disabled = false;
      }
    };
    body.append(join);
  }
  banner.append(img, body);
  home.prepend(banner);
}
async function refresh() {
  if (flight) return;
  const uid = api()?.user?.uid;
  if (!uid || !Array.isArray(api()?.library)) {
    owner = "";
    data = null;
    paint();
    return;
  }
  flight = true;
  const ticket = generation;
  try {
    const result = await api().getPrayerGroup();
    if (ticket !== generation || uid !== api()?.user?.uid) return;
    owner = uid;
    data = { ...result, clockOffset: result.serverNow - Date.now() };
    paint();
  } catch {
    if (uid !== owner) {
      data = null;
      paint();
    }
  } finally {
    flight = false;
    if (ticket !== generation) void refresh();
  }
}
function changed() {
  ++generation;
  owner = "";
  data = null;
  paint();
  void Promise.resolve(api()?.ready).then(refresh);
}
window.addEventListener("lightcity-members-changed", changed);
window.addEventListener("lightcity-shell-ready", paint);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) void refresh();
});
new MutationObserver((records) => {
  if (
    records.some(
      (r) =>
        r.target.closest?.(".lc-hub-account-summary,[data-hub-profile]") ||
        [...r.addedNodes].some(
          (n) =>
            n.nodeType === 1 &&
            (n.matches?.(".lc-hub-account-summary,[data-hub-profile]") ||
              n.querySelector?.(".lc-hub-account-summary,[data-hub-profile]")),
        ),
    )
  )
    paint();
}).observe(document.body, { childList: true, subtree: true });
setInterval(() => {
  if (!document.hidden) void refresh();
}, 60000);
setInterval(() => {
  if (!document.hidden) paint();
}, 15000);
await api()?.ready;
void refresh();
