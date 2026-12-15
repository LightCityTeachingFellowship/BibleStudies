export const GROUPS = ["MAN", "OX", "LION", "EAGLE"];
export const DAY = 86400000,
  ZONE = "Africa/Lagos";
export const DEFAULT_PRAYER_SETTINGS = {
  revision: "initial",
  anchorSunday: "2026-11-01",
  anchorGroup: "MAN",
  times: { MAN: "20:00", OX: "18:00", LION: "20:00", EAGLE: "16:00" },
  durationMinutes: 60,
  weeklyReminderTime: "18:00",
  paused: false,
  pauseUntil: "2026-11-06",
  serviceReminders: true,
  forceDates: [],
};
export function dateKey(instant, zone = ZONE) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(instant));
}
export function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const t = Date.parse(value + "T12:00:00Z");
  return (
    Number.isFinite(t) &&
    new Date(t).toISOString().slice(0, 10) === value &&
    value >= "1900-01-01" &&
    value <= "2100-12-31"
  );
}
export const instant = (date, time) =>
  Date.parse(date + "T" + time + ":00+01:00");
export const addDays = (date, days) =>
  new Date(Date.parse(date + "T12:00:00Z") + days * DAY)
    .toISOString()
    .slice(0, 10);
export const weekday = (date) => new Date(date + "T12:00:00Z").getUTCDay();
// First known week; the second round began on 6 December 2026.
export const FAMILY_PRAYER_START = "2026-08-02";
export const FAMILY_PRAYER_ROTATION = Object.freeze([
  "The Aharone Family", "The Richard Akinwale Family", "The Cyril Benjamin Family",
  "The Elisha Olulerewa Family", "The Daniel Oliseh Family", "The Michael Sydney Family",
  "The Lukman Belo-Osagie Family", "The Chris Bute Family", "The Adekunle Adeniran Family",
  "The Stanislaus Ogunowo Family", "The Wilson Obeto Family", "The Innocent Offiong Family",
  "The Victor Samuel Family", "The Samuel Elyah Family", "The Liveth Ambrose Family",
  "Sister Kellie Eliab", "Sister Diane Nduonofit", "Sister Ayo Sunmola",
]);
export function familyPrayerForDate(date, schedule = {}) {
  if (!validDate(date) || date < FAMILY_PRAYER_START) return null;
  const sunday = addDays(date, -weekday(date));
  const weeks = Math.round((Date.parse(sunday + "T12:00:00Z") - Date.parse(FAMILY_PRAYER_START + "T12:00:00Z")) / (7 * DAY));
  const revision = (Array.isArray(schedule?.revisions) ? schedule.revisions : []).filter(r => validDate(r.effectiveDate) && r.effectiveDate <= sunday && Array.isArray(r.families) && r.families.length).sort((a,b) => b.effectiveDate.localeCompare(a.effectiveDate))[0];
  let family = FAMILY_PRAYER_ROTATION[weeks % FAMILY_PRAYER_ROTATION.length];
  if (revision) {
    const elapsed = Math.round((Date.parse(sunday + "T12:00:00Z") - Date.parse(revision.effectiveDate + "T12:00:00Z")) / (7 * DAY));
    const index = ((Number(revision.anchorIndex || 0) + elapsed) % revision.families.length + revision.families.length) % revision.families.length;
    family = revision.families[index];
  }
  const override = schedule?.overrides?.[sunday];
  const families = Array.isArray(override) && override.length ? override : [family];
  return {family: families.join(" and "), families, startDate: sunday, endDate: addDays(sunday, 6), round: Math.floor(weeks / FAMILY_PRAYER_ROTATION.length) + 1};
}
export function searchFamilyPrayers(query, today = dateKey(Date.now()), schedule = {}) {
  const q = String(query || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const tokens = q.split(/\s+/).filter(Boolean);
  const isStart = /\b(start|started|starting|begin|began|beginning|first|kick|kicked)\b/.test(q);
  const familyWords = /\b(family|families|prayer|prayers)\b/.test(q);
  const names = new Set([...FAMILY_PRAYER_ROTATION, ...(schedule?.revisions || []).flatMap(r => r.families || []), ...Object.values(schedule?.overrides || {}).flat()]);
  const matched = [...names].filter(family => typeof family === 'string' && family.toLowerCase().split(/[^a-z]+/).filter(w => w.length > 2 && !['the','family','sister'].includes(w)).some(w => tokens.includes(w)));
  if (familyWords && isStart && !matched.length) return [{id:'family-start',kind:'Family',title:FAMILY_PRAYER_ROTATION[0],date:FAMILY_PRAYER_START,description:'First recorded family prayer week (calculated from the current rotation).'}];
  if (!matched.length) return [];
  const limit = Math.max(0,Math.floor((Date.parse(addDays(today,126)+'T12:00:00Z')-Date.parse(FAMILY_PRAYER_START+'T12:00:00Z'))/(7*DAY)));
  const found=[]; for(let n=0;n<=limit;n++){const date=addDays(FAMILY_PRAYER_START,n*7),item=familyPrayerForDate(date,schedule);if(item.families.some(f=>matched.includes(f)))found.push({id:'family-week-'+n,kind:'Family',title:item.family,date,description:'Family prayer week'});} return found.slice(-30);
}
export const PRAYER_START = "2024-01-28",
  PRAYER_ROTATION_CHANGE = "2025-07-13";
export function weekOwner(date, settings) {
  const historical = date < PRAYER_ROTATION_CHANGE,
    anchor = historical ? "2024-01-28" : settings.anchorSunday,
    group = historical ? "MAN" : settings.anchorGroup,
    sunday = addDays(date, -weekday(date)),
    weeks = Math.round(
      (Date.parse(sunday + "T12:00:00Z") - Date.parse(anchor + "T12:00:00Z")) /
        (7 * DAY),
    );
  return GROUPS[(((GROUPS.indexOf(group) + weeks) % 4) + 4) % 4];
}
export function prayerForDate(date, settings) {
  const day = weekday(date);
  if (date < PRAYER_START || day === 1 || day === 3) return null;
  const owner = weekOwner(date, settings),
    offset =
      date < PRAYER_ROTATION_CHANGE ? 0 : day === 0 || day === 2 ? 0 : day - 3,
    group = GROUPS[(GROUPS.indexOf(owner) + offset) % 4],
    startAt = instant(date, settings.times[group]);
  return {
    id: "prayer-" + date,
    kind: "Prayer",
    title: group + " group prayer",
    date,
    group,
    owner,
    family: familyPrayerForDate(date, settings.familySchedule)?.family || null,
    startAt,
    endAt: startAt + settings.durationMinutes * 60000,
    paused: prayerPaused(date, settings),
  };
}
export function prayerPaused(date, settings) {
  return (
    !settings.forceDates?.includes(date) &&
    (settings.paused || (!!settings.pauseUntil && date <= settings.pauseUntil))
  );
}
export function prayerRange(start, end, settings) {
  const result = [];
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const event = prayerForDate(d, settings);
    if (event) result.push(event);
  }
  return result;
}
export function validatePrayerSettings(value) {
  const time = (v) =>
    typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
  if (
    !value ||
    !validDate(value.anchorSunday) ||
    weekday(value.anchorSunday) !== 0 ||
    !GROUPS.includes(value.anchorGroup)
  )
    throw Error("Choose a Sunday and the group owning that week.");
  if (
    !value.times ||
    GROUPS.some((g) => !time(value.times[g])) ||
    !time(value.weeklyReminderTime)
  )
    throw Error("Check the Nigeria prayer times and Saturday reminder time.");
  if (
    !Number.isInteger(value.durationMinutes) ||
    value.durationMinutes < 15 ||
    value.durationMinutes > 360
  )
    throw Error("Choose a prayer duration from 15 to 360 minutes.");
  if (
    typeof value.paused !== "boolean" ||
    typeof value.serviceReminders !== "boolean" ||
    (value.pauseUntil && !validDate(value.pauseUntil))
  )
    throw Error("Check the reminder pause settings.");
  return {
    anchorSunday: value.anchorSunday,
    anchorGroup: value.anchorGroup,
    times: Object.fromEntries(GROUPS.map((g) => [g, value.times[g]])),
    durationMinutes: value.durationMinutes,
    weeklyReminderTime: value.weeklyReminderTime,
    paused: value.paused,
    pauseUntil: value.pauseUntil || "",
    serviceReminders: value.serviceReminders,
  };
}
export function contentDates(...values) {
  const dates = new Set();
  const add = (year, month, day) => {
    year = Number(year);
    month = Number(month);
    day = Number(day);
    if (
      year < 1000 ||
      year > 2999 ||
      month < 1 ||
      month > 12 ||
      day < 1 ||
      day > 31
    )
      return;
    const value = new Date(Date.UTC(year, month - 1, day));
    if (
      value.getUTCFullYear() === year &&
      value.getUTCMonth() === month - 1 &&
      value.getUTCDate() === day
    )
      dates.add(
        `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
      );
  };
  const months = [
    "jan",
    "feb",
    "mar",
    "apr",
    "may",
    "jun",
    "jul",
    "aug",
    "sep",
    "oct",
    "nov",
    "dec",
  ];
  const month =
    "(January|Jan|February|Feb|March|Mar|April|Apr|May|June|Jun|July|Jul|August|Aug|September|Sept|Sep|October|Oct|November|Nov|December|Dec)\\.?";
  for (const value of values) {
    if (typeof value !== "string") continue;
    for (const match of value.matchAll(
      /\b([12]\d{3})-(\d{2})-(\d{2})(?=T\d{2}:|\b)/g,
    ))
      add(match[1], match[2], match[3]);
    for (const match of value.matchAll(
      new RegExp(
        "\\b" +
          month +
          "\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+)([12]\\d{3})\\b",
        "gi",
      ),
    ))
      add(
        match[3],
        months.indexOf(match[1].slice(0, 3).toLowerCase()) + 1,
        match[2],
      );
    for (const match of value.matchAll(
      new RegExp(
        "\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+" +
          month +
          "(?:,?\\s+)([12]\\d{3})\\b",
        "gi",
      ),
    ))
      add(
        match[3],
        months.indexOf(match[2].slice(0, 3).toLowerCase()) + 1,
        match[1],
      );
  }
  return dates;
}
export function contentDate(value) {
  return [...contentDates(value)].find(validDate) || null;
}
export function monthBounds(month) {
  if (!/^(?:19|20)\d{2}-\d{2}$/.test(month || "") || !validDate(month + "-01"))
    throw Error("Choose a valid month.");
  const [y, m] = month.split("-").map(Number);
  return {
    start: month + "-01",
    end: new Date(Date.UTC(y, m, 0, 12)).toISOString().slice(0, 10),
  };
}
