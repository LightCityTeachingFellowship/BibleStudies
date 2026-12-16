import { mountCalendarSearch } from "./calendar-search.mjs?v=calendar-prayer-layout-1";
import { offsetAt } from "./service-countdown-core.mjs";
import { calendarThumbnail, previewCalendar, previewFamilySearch } from "./calendar-display.mjs";
import { calendarVideoMenu } from "./calendar-video-menu.mjs";
import { liveMeetingId } from "./calendar-live.mjs?v=1";
import {
  dateKey,
  addDays,
  monthBounds,
  weekday,
  validDate,
} from "./prayer-calendar-core.mjs";
const get = (id) => document.getElementById(id),
  api = () => globalThis.LightCityMembers,
  el = (tag, text, cls) => {
    const n = document.createElement(tag);
    if (text) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };
const root = get("calendar-root"),
  params = new URLSearchParams(location.search),
  zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Africa/Lagos";
let selected = params.get("date"),
  today = dateKey(Date.now(), zone);
if (
  params.has("at") &&
  Number.isFinite(Number(params.get("at"))) &&
  Math.abs(Number(params.get("at"))) < 8640000000000000
)
  selected = dateKey(Number(params.get("at")), zone);
if (!validDate(selected)) selected = today;
let month = selected.slice(0, 7),
  payload = null,
  generation = 0,
  owner = "",
  cache = new Map(),
  clockOffset = 0, activeSignature = "", liveModule, durations = new Map();
const isLive = id => !!window.LightCityLiveStatus?.isLive(id);
function syncLive() {
  const live=window.LightCityLiveStatus;
  const meeting=liveMeetingId(payload?.events,live?.getSnapshot?.()||[],isLive);
  for(const badge of root.querySelectorAll("[data-cal-live-video]")) badge.hidden=!isLive(badge.dataset.calLiveVideo);
  for(const badge of root.querySelectorAll("[data-cal-live-service]")) badge.hidden=badge.dataset.calLiveService!==meeting;
  for(const cover of root.querySelectorAll("[data-lc-duration-id]")) window.LightCityDurations?.set(cover, durations.get(cover.dataset.lcDurationId)||Number(cover.dataset.lcDurationSeconds)||0,{live:isLive(cover.dataset.lcDurationId)});
}
async function loadDurations() {
  const ticket=generation;
  try {await api()?.ready;const result=await api()?.getAudio?.();if(ticket!==generation)return;durations=new Map((result?.recordings||[]).filter(row=>Number(row.durationSeconds)>0).map(row=>[row.videoId,Number(row.durationSeconds)]));syncLive();} catch {}
}
const refreshLive=()=>{if(!document.hidden&&liveModule)void liveModule.getLiveRecordings().catch(()=>{});};
const time = (t) =>
  new Intl.DateTimeFormat(undefined, {
    timeZone: zone,
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(t));
function localDate(event) {
  return event.startAt ? dateKey(event.startAt, zone) : event.date;
}
function filtered(date) {
  return (payload?.events || [])
    .filter((e) => localDate(e) === date)
    .sort(
      (a, b) =>
        (a.startAt || Infinity) - (b.startAt || Infinity) ||
        a.title.localeCompare(b.title),
    );
}
const prayerActive = event => event.kind === "Prayer" && !event.paused && Number.isFinite(event.startAt) && Number.isFinite(event.endAt) && Date.now() + clockOffset >= event.startAt && Date.now() + clockOffset < event.endAt;
const activeKey = () => (payload?.events || []).filter(prayerActive).map(e => e.id).join("|");
function paint() {
  activeSignature = activeKey();
  get("calendar-month").textContent = new Intl.DateTimeFormat(undefined, {
    month: "long",
    year: "numeric",
  }).format(new Date(month + "-15T12:00:00"));
  get("calendar-jump").value = month;
  get("calendar-zone").textContent =
    "Meeting times shown in " +
    zone.replaceAll("_", " ") +
    ". Resources use the date on the recording or publication.";
  const { start, end } = monthBounds(month),
    grid = get("calendar-grid");
  grid.replaceChildren();
  for (let i = 0; i < weekday(start); i++)
    grid.append(el("span", "", "lc-cal-empty"));
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const rows = filtered(d),
      b = el("button", "", "lc-cal-day");
    b.type = "button";
    b.dataset.date = d;
    b.dataset.hasContent = String(
      rows.some((r) => ["Video", "Article", "Summary"].includes(r.kind)),
    );
    b.dataset.hasPrayer = String(rows.some((r) => r.kind === "Prayer"));
    b.dataset.hasService = String(rows.some((r) => r.kind === "Service"));
    b.dataset.hasEvent = String(rows.some((r) => r.kind === "Event"));
    b.setAttribute("aria-pressed", String(selected === d));
    if (d === today) b.setAttribute("aria-current", "date");
    b.append(el("strong", String(Number(d.slice(-2)))));
    const marks = el("span", "", "lc-cal-marks");
    for (const [kind, cls] of [
      ["content", "content"],
      ["Service", "service"],
      ["Prayer", "prayer"],
      ["Event", "custom"],
    ])
      if (
        rows.some((r) =>
          kind === "content"
            ? ["Video", "Article", "Summary"].includes(r.kind)
            : r.kind === kind,
        )
      ) {
        const mark = el("i", "", "lc-cal-" + cls);
        marks.append(mark);
      }
    b.append(marks);
    b.setAttribute("aria-label", d + ", " + rows.length + " items");
    b.onclick = () => {
      selected = d;
      history.replaceState(null, "", "?date=" + d);
      paint();
      root.querySelector(".lc-cal-agenda").scrollIntoView({behavior:"smooth",block:"start"});
    };
    grid.append(b);
  }
  get("calendar-day-title").textContent = new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(new Date(selected + "T12:00:00"));
  const list = get("calendar-agenda");
  list.replaceChildren();
  const rows = filtered(selected);
  if (!rows.length)
    list.append(
      el(
        "p",
        payload ? "No published resources or scheduled meetings for this date." : "Loading calendar…",
        "lc-cal-muted",
      ),
    );
  for (const event of rows) {
    const videoHref = event.kind === "Video" && /^\/Watch\/\?v=[A-Za-z0-9_-]{11}$/.test(event.url || "") ? event.url : "";
    const row = el("article", "", "lc-cal-event " + event.kind.toLowerCase());
    const thumbnail = calendarThumbnail(event);
    if (thumbnail) { const img=el("img"); img.src=thumbnail; img.alt=""; img.loading="lazy"; img.className="lc-cal-thumbnail"; if(videoHref){const cover=el("a", "", "lc-cal-video-cover");cover.href=videoHref;cover.tabIndex=-1;cover.setAttribute("aria-hidden","true");const videoId=new URL(videoHref,location.origin).searchParams.get("v");cover.dataset.lcDurationId=videoId;if(event.durationSeconds)cover.dataset.lcDurationSeconds=String(event.durationSeconds);const badge=el("span","● LIVE","lc-cal-live-badge");badge.dataset.calLiveVideo=videoId;badge.hidden=!isLive(videoId);cover.append(img,badge);row.append(cover);}else row.append(img); }
    const body = el("div");
    const heading=el("h3", event.title);
    if(videoHref){const link=el("a",event.title,"lc-cal-video-link");link.href=videoHref;heading.replaceChildren(link);}
    body.append(el("span", ({Service:"Church meeting",Prayer:"Group prayer",Family:"Family prayer"})[event.kind] || event.kind, "lc-cal-kind"));
      if (event.group) { const img=el("img"); img.src="/images/prayer-groups/"+String(event.group).toLowerCase()+".png"; img.alt=""; img.className="lc-cal-prayer-image"; body.append(img); }
      body.append(heading);
    if (event.kind === "Service") {const badge=el("span","Live now","lc-cal-praying-now lc-cal-service-live");badge.dataset.calLiveService=event.id;badge.hidden=true;body.append(badge);}
    if (event.group && prayerActive(event)) body.append(el("span", "Praying now", "lc-cal-praying-now"));
    if(videoHref){const feedback=el("p","","lc-calendar-action-status");feedback.setAttribute("role","status");const menu=calendarVideoMenu({document,event,status:feedback});if(menu)body.append(menu,feedback);}
    if (event.kind === "Family") body.append(el("p", "Is the family prayed for this week."));
      else if (event.description) body.append(el("p", event.description));
    if (event.startAt) {
      body.append(
        el("p", time(event.startAt) + (event.paused ? " · Prayer paused" : "")),
      );
      if (
        offsetAt(event.startAt, zone) !==
        offsetAt(event.startAt, "Africa/Lagos")
      )
        body.append(
          el(
            "small",
            "Nigeria: " +
              new Intl.DateTimeFormat(undefined, {
                timeZone: "Africa/Lagos",
                weekday: "short",
                hour: "numeric",
                minute: "2-digit",
              }).format(new Date(event.startAt)),
          ),
        );
    }
    if (event.group) {
      body.append(
        el(
          "p",
          event.owner +
            " owns this week" +
            (payload.prayer?.self.group === event.group ? " · Your group" : ""),
          "lc-cal-muted",
        ),
      );
      if (
        prayerActive(event) &&
        payload.prayer?.self.group !== event.group
      ) {
        const join = el("button", "Ask to join on WhatsApp");
        join.type = "button";
        join.onclick = async () => {
          join.disabled = true;
          try {
            const result = await api().preparePrayerJoin({
              date: event.date,
              group: event.group,
            });
            if (!root.isConnected) return;
            const a = el("a", "Open WhatsApp message");
            a.href = result.url;
            a.target = "_blank";
            a.rel = "noopener noreferrer";
            body.append(a);
            a.click();
          } catch (error) {
            body.append(el("p", error.message || "Please try again."));
          } finally {
            join.disabled = false;
          }
        };
        body.append(join);
      }
    }
    if (event.url && !videoHref) {
      const a = el(
        "a",
        event.kind === "Video"
          ? "Watch video →"
          : "Read " + event.kind.toLowerCase() + " →",
      );
      a.href = event.url;
      body.append(a);
    }
    if (event.audioUrl && !videoHref) {
      const a = el("a", "Listen →");
      a.href = event.audioUrl;
      body.append(a);
    }
    row.append(body);
    list.append(row);
  }
  syncLive();
  const summary = get("calendar-prayer");
  summary.hidden = !payload?.prayer;
  summary.replaceChildren();
  if (payload?.prayer) {
    const p = payload.prayer;
    summary.append(
      el(
        "strong",
        p.self.group
          ? "Your prayer group: " +
              p.self.group +
              (p.self.leader ? " · Leader" : "")
          : "Your group has not been assigned yet.",
      ),
      el(
        "p",
        "MAN → OX → LION → EAGLE · Weeks begin on Sunday.",
        "lc-cal-muted",
      ),
    );
  }
}
async function load() {
  today = dateKey(Date.now(), zone);
  const ticket = ++generation;
  get("calendar-status").textContent = "Loading calendar…";
  get("calendar-retry").hidden = true;
  try {
    await api()?.ready;
    const uid = Array.isArray(api()?.library) ? api().user?.uid : "public",
      key = uid + ":" + month;
    owner = uid;
    const previous=cache.get(key);
    if(previous){payload=previewCalendar(previous,location.hostname);paint();get("calendar-status").textContent=previous.issues?.join(" ")||"";}
    const result = await api().getCalendar(month);
    if (ticket !== generation) return;
    clockOffset = Number.isFinite(result.serverNow) ? result.serverNow - Date.now() : 0;
    payload = previewCalendar(result, location.hostname);
    cache.set(key, result);
    paint();
    get("calendar-status").textContent = result.issues?.join(" ") || "";
  } catch {
    if (ticket === generation) {
      payload = cache.get(owner + ":" + month) || null;
      paint();
      get("calendar-status").textContent =
        "Calendar could not refresh. Please retry.";
      get("calendar-retry").hidden = false;
    }
  }
}
function move(delta) {
  const [y, m] = month.split("-").map(Number),
    next = new Date(Date.UTC(y, m - 1 + delta, 15)).toISOString().slice(0, 7);
  if (next < "1900-01" || next > "2100-12") return;
  month = next;
  selected = month + "-01";
  payload = null;
  paint();
  void load();
}
if (root) {
  setInterval(() => { if (!document.hidden && activeKey() !== activeSignature) paint(); }, 30000);
  window.addEventListener("lightcity-live-status",syncLive);
  window.addEventListener("lightcity-durations-ready",syncLive);
  void import("./live-status.mjs").then(module=>{liveModule=module;refreshLive();}).catch(()=>{});
  setInterval(refreshLive,60000);
  const search = mountCalendarSearch({
    document,
    host: root.querySelector(".lc-cal-month-panel"),
    previewResults: query => previewFamilySearch(query, payload, location.hostname),
    api,
    onChoose: (date) => {
      selected = date;
      month = date.slice(0, 7);
      payload = null;
      paint();
      root.querySelector(".lc-cal-agenda").scrollIntoView({behavior:"smooth",block:"start"});
      void load();
    },
  });
  get("calendar-prev").onclick = () => move(-1);
  get("calendar-next").onclick = () => move(1);
  get("calendar-today").onclick = () => {
    selected = today;
    month = today.slice(0, 7);
    void load();
  };
  get("calendar-jump").onchange = (e) => {
    if (/^(?:19|20)\d{2}-\d{2}$/.test(e.target.value)) {
      month = e.target.value;
      selected = month + "-01";
      void load();
    }
  };
  get("calendar-retry").onclick = () => void load();
  window.addEventListener("lightcity-members-changed", () => {
    search.clear();
    ++generation;
    payload = null;
    cache.clear();durations.clear();
    paint();
    void load().then(loadDurations);
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {void load();refreshLive();}
  });
  paint();
  void load().then(loadDurations);
}
