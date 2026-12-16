import { mountCalendarSearch } from "/script/calendar-search.mjs?v=calendar-wording-1";
import { offsetAt } from "/script/service-countdown-core.mjs";
import { calendarThumbnail, previewCalendar, previewFamilySearch } from "/script/calendar-display.mjs";
import { calendarVideoMenu } from "/script/calendar-video-menu.mjs";
import { liveMeetingId } from "/script/calendar-live.mjs?v=1";
import { calendarScope, createCalendarCache } from "./calendar-cache.mjs?v=calendar-fast-1";
import {
  dateKey,
  addDays,
  monthBounds,
  weekday,
  validDate,
} from "/script/prayer-calendar-core.mjs";
// A route-owned version of the existing calendar; it shares the app session.
export function createCalendarView({ document, url, services, api }) {
  const root = document.createElement("section");
  root.className = "lc-calendar";
  root.innerHTML =
    '<div class="lc-cal-heading"><div><p class="lc-cal-eyebrow">OUR DAYS TOGETHER</p><h1>LightCity Calendar</h1><p data-cal-zone></p></div></div><section data-cal-prayer hidden></section><section class="lc-cal-panel lc-cal-agenda" aria-labelledby="v2-calendar-day-title"><h2 id="v2-calendar-day-title" data-cal-day-title></h2><div data-cal-agenda></div></section><section class="lc-cal-panel lc-cal-month-panel"><div class="lc-cal-tools"><button type="button" data-cal-prev aria-label="Previous month">←</button><h2 data-cal-month></h2><button type="button" data-cal-next aria-label="Next month">→</button><button type="button" data-cal-today>Today</button><label>Jump to month<input data-cal-jump type="month" min="1900-01" max="2100-12"></label></div><p data-cal-status role="status" aria-live="polite">Loading calendar…</p><div class="lc-cal-legend"><span class="lc-cal-content">Published resources</span><span class="lc-cal-service">Church service</span><span class="lc-cal-prayer">Group prayer</span><span class="lc-cal-event-mark">Events</span></div><div class="lc-cal-weekdays" aria-hidden="true"><span>Sun</span><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span></div><div data-cal-grid class="lc-cal-grid" role="group" aria-label="Choose a date"></div><button data-cal-retry type="button" hidden>Retry loading</button></section>';
  const get = (name) => root.querySelector("[data-cal-" + name + "]"),
    el = (tag, text, cls) => {
      const n = document.createElement(tag);
      if (text) n.textContent = text;
      if (cls) n.className = cls;
      return n;
    },
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Africa/Lagos";
  let today = dateKey(Date.now(), zone),
    selected = url.searchParams.get("date");
  if (
    url.searchParams.has("at") &&
    Number.isFinite(Number(url.searchParams.get("at"))) &&
    Math.abs(Number(url.searchParams.get("at"))) < 8640000000000000
  )
    selected = dateKey(Number(url.searchParams.get("at")), zone);
  if (!validDate(selected)) selected = today;
  let month = selected.slice(0, 7),
    payload = null,
    generation = 0,
    disposed = false,
    unsubscribe,
    owner,
    clockOffset = 0, activeSignature = "", prayerTimer, liveTimer, liveModule;
  const cache = services.calendarCache || createCalendarCache({api,session:services.session});
  const ownsCache = !services.calendarCache;
  const liveWindow = document.defaultView;
  const isLive = id => !!liveWindow.LightCityLiveStatus?.isLive(id);
  function syncLive() {
    if (disposed) return;
    const live = liveWindow.LightCityLiveStatus;
    const meeting = liveMeetingId(payload?.events, live?.getSnapshot?.() || [], isLive);
    for (const badge of root.querySelectorAll("[data-cal-live-video]")) badge.hidden = !isLive(badge.dataset.calLiveVideo);
    for (const badge of root.querySelectorAll("[data-cal-live-service]")) badge.hidden = badge.dataset.calLiveService !== meeting;
  }
  const refreshLive = () => { if (!document.hidden && liveModule) void liveModule.getLiveRecordings().catch(()=>{}); };
  const search = mountCalendarSearch({
    document,
    host: root.querySelector(".lc-cal-month-panel"),
    previewResults: query => previewFamilySearch(query, payload, document.location.hostname),
    api: () => api,
    onChoose: (date) => {
      selected = date;
      month = date.slice(0, 7);
      payload = null;
      paint();
      root.querySelector(".lc-cal-agenda").scrollIntoView({behavior:"smooth",block:"start"});
      void load();
    },
  });
  const time = (t) =>
      new Intl.DateTimeFormat(undefined, {
        timeZone: zone,
        hour: "numeric",
        minute: "2-digit",
        timeZoneName: "short",
      }).format(new Date(t)),
    localDate = (event) =>
      event.startAt ? dateKey(event.startAt, zone) : event.date,
    filtered = (date) =>
      (payload?.events || [])
        .filter((e) => localDate(e) === date)
        .sort(
          (a, b) =>
            (a.startAt || Infinity) - (b.startAt || Infinity) ||
            String(a.title).localeCompare(String(b.title)),
        );
  const prayerActive = event => event.kind === "Prayer" && !event.paused && Number.isFinite(event.startAt) && Number.isFinite(event.endAt) && Date.now() + clockOffset >= event.startAt && Date.now() + clockOffset < event.endAt;
  const activeKey = () => (payload?.events || []).filter(prayerActive).map(e => e.id).join("|");
  function paint() {
    if (disposed) return;
    activeSignature = activeKey();
    get("month").textContent = new Intl.DateTimeFormat(undefined, {
      month: "long",
      year: "numeric",
    }).format(new Date(month + "-15T12:00:00"));
    get("jump").value = month;
    get("zone").textContent =
      "Meeting times shown in " +
      zone.replaceAll("_", " ") +
      ". Resources use the date on the recording or publication.";
    const { start, end } = monthBounds(month),
      grid = get("grid");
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
        )
          marks.append(el("i", "", "lc-cal-" + cls));
      b.append(marks);
      b.setAttribute("aria-label", d + ", " + rows.length + " items");
      b.onclick = () => {
        selected = d;
        const next = new URL(document.defaultView.location.href);
        next.searchParams.set("date", d);
        document.defaultView.history.replaceState(
          document.defaultView.history.state,
          "",
          next,
        );
        paint();
        root.querySelector(".lc-cal-agenda").scrollIntoView({behavior:"smooth",block:"start"});
      };
      grid.append(b);
    }
    get("day-title").textContent = new Intl.DateTimeFormat(undefined, {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    }).format(new Date(selected + "T12:00:00"));
    const list = get("agenda");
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
      const row = el(
        "article",
        "",
        "lc-cal-event " + String(event.kind || "").toLowerCase(),
      );
      const thumbnail = calendarThumbnail(event);
      if (thumbnail) { const img=el("img"); img.src=thumbnail; img.alt=""; img.loading="lazy"; img.className="lc-cal-thumbnail"; if(videoHref){const cover=el("a", "", "lc-cal-video-cover");cover.href=videoHref;cover.tabIndex=-1;cover.setAttribute("aria-hidden","true");const videoId=new URL(videoHref,document.location.origin).searchParams.get("v");cover.dataset.lcDurationId=videoId;if(event.durationSeconds)cover.dataset.lcDurationSeconds=String(event.durationSeconds);const badge=el("span","● LIVE","lc-cal-live-badge");badge.dataset.calLiveVideo=videoId;badge.hidden=!isLive(videoId);cover.append(img,badge);row.append(cover);}else row.append(img); }
      const body = el("div");
      const heading=el("h3", event.title);
      if(videoHref){ const link=el("a",event.title,"lc-cal-video-link");link.href=videoHref;heading.replaceChildren(link); }
      body.append(el("span", ({Service:"Church meeting",Prayer:"Group prayer",Family:"Family prayer"})[event.kind] || event.kind, "lc-cal-kind"));
      if (event.group) { const img=el("img"); img.src="/images/prayer-groups/"+String(event.group).toLowerCase()+".png"; img.alt=""; img.className="lc-cal-prayer-image"; body.append(img); }
      body.append(heading);
      if (event.kind === "Service") {const badge=el("span","Live now","lc-cal-praying-now lc-cal-service-live");badge.dataset.calLiveService=event.id;badge.hidden=true;body.append(badge);}
      if (event.group && prayerActive(event)) body.append(el("span", "Praying now", "lc-cal-praying-now"));
      if(videoHref){const feedback=el("p","","lc-calendar-action-status");feedback.setAttribute("role","status");const menu=calendarVideoMenu({document,services,event,status:feedback});if(menu)body.append(menu,feedback);}
      if (event.kind === "Family") body.append(el("p", "Is the family prayed for this week."));
      else if (event.description) body.append(el("p", event.description));
      if (event.startAt) {
        body.append(
          el(
            "p",
            time(event.startAt) + (event.paused ? " · Prayer paused" : ""),
          ),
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
              (payload.prayer?.self.group === event.group
                ? " · Your group"
                : ""),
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
            const ticket = generation;
            try {
              const result = await api.preparePrayerJoin({
                date: event.date,
                group: event.group,
              });
              if (disposed || ticket !== generation) return;
              const a = el("a", "Open WhatsApp message");
              a.href = result.url;
              a.target = "_blank";
              a.rel = "noopener noreferrer";
              body.append(a);
              a.click();
            } catch (error) {
              if (!disposed && ticket === generation)
                body.append(el("p", error.message || "Please try again."));
            } finally {
              join.disabled = false;
            }
          };
          body.append(join);
        }
      }
      for (const [href, label] of [
        [
          event.url,
          event.kind === "Video"
            ? "Watch video →"
            : "Read " + String(event.kind || "").toLowerCase() + " →",
        ],
        [event.audioUrl, "Listen →"],
      ]) {
        if (!href || videoHref) continue;
        try {
          const parsed = new URL(href, document.location.origin);
          if (
            parsed.origin !== document.location.origin ||
            !/^https?:$/.test(parsed.protocol)
          )
            continue;
          const a = el("a", label);
          a.href = parsed.href;
          body.append(a);
        } catch {}
      }
      row.append(body);
      list.append(row);
    }
    syncLive();
    const summary = get("prayer");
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
  async function load({force=false}={}) {
    today = dateKey(Date.now(), zone);
    const ticket = ++generation, activeOwner=calendarScope(services.session.state);
    get("retry").hidden = true;
    if (!activeOwner) { payload=null; get("status").textContent="Loading calendar…"; paint(); return; }
    const cached=cache.peek(month);
    if (cached) {
      clockOffset=Number.isFinite(cached.result.serverNow)?cached.result.serverNow-cached.receivedAt:0;
      payload=previewCalendar(cached.result,document.location.hostname);
      paint();
      get("status").textContent=cached.result.issues?.join(" ")||"";
    } else {payload=null;get("status").textContent="Loading calendar…";paint();}
    try {
      const entry=await cache.load(month,{force});
      if (disposed || ticket!==generation || calendarScope(services.session.state)!==activeOwner) return;
      clockOffset=Number.isFinite(entry.result.serverNow)?entry.result.serverNow-entry.receivedAt:0;
      payload=previewCalendar(entry.result,document.location.hostname);
      paint();get("status").textContent=entry.result.issues?.join(" ")||"";
    } catch {
      if (!disposed && ticket===generation && calendarScope(services.session.state)===activeOwner) {
        if (!cached) payload=null;
        paint();get("status").textContent=cached?"Showing saved calendar. Could not refresh.":"Calendar could not load. Please retry.";
        get("retry").hidden=false;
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
  const visible = () => {
    if (!document.hidden) void load();
  };
  return {
    element: root,
    activate() {
      prayerTimer = setInterval(() => { if (!document.hidden && activeKey() !== activeSignature) paint(); }, 30000);
      if (!document.querySelector("link[data-v2-calendar-styles]")) {
        const css = document.createElement("link");
        css.rel = "stylesheet";
        css.href = "/style/calendar.css?v=calendar-live-fast-1";
        css.dataset.v2CalendarStyles = "";
        document.head.append(css);
      }
      get("prev").onclick = () => move(-1);
      get("next").onclick = () => move(1);
      get("today").onclick = () => {
        selected = today;
        month = today.slice(0, 7);
        void load();
      };
      get("jump").onchange = (e) => {
        if (/^(?:19|20)\d{2}-(?:0[1-9]|1[0-2])$/.test(e.target.value)) {
          month = e.target.value;
          selected = month + "-01";
          void load();
        }
      };
      get("retry").onclick = () => void load({force:true});
      unsubscribe = services.session.subscribe((state) => {
        const next=calendarScope(state);
        if (next===owner) return;
        owner=next;search.clear();++generation;payload=null;paint();
        if (next) void load();
      });
      liveWindow.addEventListener("lightcity-live-status",syncLive);
      void import("/script/live-status.mjs").then(module=>{if(!disposed){liveModule=module;refreshLive();}}).catch(()=>{});
      liveTimer=setInterval(refreshLive,60000);
      document.addEventListener("visibilitychange", visible);
      paint();
    },
    dispose() {
      clearInterval(prayerTimer);clearInterval(liveTimer);
      liveWindow.removeEventListener("lightcity-live-status",syncLive);
      if (ownsCache) cache.dispose();
      search.destroy();
      disposed = true;
      ++generation;
      unsubscribe?.();
      document.removeEventListener("visibilitychange", visible);
    },
  };
}
