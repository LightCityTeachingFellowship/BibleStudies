export function navKind(label) {
  const s = String(label).trim().toLowerCase();
  if (s === "home") return "home";
  if (/^(video|videos)$/.test(s)) return "video";
  if (/^(audio|listen)$/.test(s)) return "audio";
  if (/^articles?$/.test(s)) return "Article";
  if (/^summar(y|ies)$/.test(s)) return "Summary";
  if (/categor/.test(s)) return "categories";
  if (/quiz/.test(s)) return "quiz";
  if (/bible app/.test(s)) return "bible";
  if (/doctrine/.test(s)) return "doctrine";
  if (/meeting/.test(s)) return "meeting";
  if (/about/.test(s)) return "about";
  return "bookmark";
}
export function orderedLinks(rows, origin) {
  const seen = new Set(),
    result = [];
  for (const r of rows) {
    try {
      const label = String(r.label || "")
          .replace(/\s+/g, " ")
          .trim(),
        url = new URL(r.url, origin);
      if (
        !label ||
        !["http:", "https:"].includes(url.protocol) ||
        /\/(members|admin)(\/|$)/i.test(url.pathname)
      )
        continue;
      if (
        url.origin !== origin &&
        url.hostname !== "lightcitybiblestudyapp.netlify.app"
      )
        continue;
      const key = url.href;
      if (seen.has(key)) continue;
      seen.add(key);
      result.push({
        label,
        url: url.href,
        kind: navKind(label),
        active: r.active === true,
      });
    } catch {}
  }
  return result;
}
export function latestReadings(rows, kind, origin, limit = 5) {
  const seen = new Set();
  return rows
    .filter((r) => r.kind === kind && typeof r.title === "string")
    .flatMap((r) => {
      try {
        const u = new URL(r.url, origin);
        if (
          u.origin !== origin ||
          seen.has(u.href) ||
          !["http:", "https:"].includes(u.protocol)
        )
          return [];
        seen.add(u.href);
        return [
          {
            title: r.title,
            url: u.href,
            date: Number.isFinite(Date.parse(r.date)) ? Date.parse(r.date) : 0,
          },
        ];
      } catch {
        return [];
      }
    })
    .sort((a, b) => b.date - a.date)
    .slice(0, limit);
}
