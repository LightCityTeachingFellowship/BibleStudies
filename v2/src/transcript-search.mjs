// Search timestamped captions without sending the user's query to another service.
const words = (text) =>
  String(text || "")
    .toLocaleLowerCase()
    .normalize("NFKC")
    .match(/[\p{L}\p{N}]+/gu) || [];
// Automatic captions may repeat the end of one cue at the start of the next.
function joinCues(group) {
  const combined = [];
  const normalize = (token) =>
    token
      .toLocaleLowerCase()
      .normalize("NFKC")
      .replace(/[^\p{L}\p{N}]/gu, "");
  for (const cue of group) {
    const next = cue.text.trim().split(/\s+/);
    let overlap = Math.min(combined.length, next.length);
    while (overlap > 0) {
      let match = true;
      for (let i = 0; i < overlap; i++)
        if (
          normalize(combined[combined.length - overlap + i]) !==
            normalize(next[i]) ||
          !normalize(next[i])
        ) {
          match = false;
          break;
        }
      if (match) break;
      overlap--;
    }
    combined.push(...next.slice(overlap));
  }
  return combined.join(" ");
}
export function searchTranscript(cues, query) {
  if (!Array.isArray(cues)) return [];
  const rows = cues
    .filter(
      (c) =>
        Number.isFinite(c.start) &&
        c.start >= 0 &&
        typeof c.text === "string" &&
        c.text.trim(),
    )
    .sort((a, b) => a.start - b.start);
  const value = String(query || "").trim();
  if (/^\d+$/.test(value)) {
    const start = Number(value) * 60;
    if (!Number.isSafeInteger(start) || start > 172800) return [];
    const within = rows.filter(
      (row, i) =>
        row.start < start + 60 &&
        (Number.isFinite(row.end)
          ? row.end
          : (rows[i + 1]?.start ?? row.start + 1)) > start,
    );
    const results = [];
    for (let i = 0; i < within.length; ) {
      const group = [within[i++]];
      while (
        i < within.length &&
        group.length < 4 &&
        within[i].start - group[0].start <= 20
      )
        group.push(within[i++]);
      results.push({
        start: Math.max(start, group[0].start),
        text: joinCues(group),
        score: 2,
      });
    }
    return results;
  }
  if (/^[\d:]+$/.test(value) && value.includes(":")) {
    const parts = value.split(":");
    if (
      parts.length < 2 ||
      parts.length > 3 ||
      parts.some((p) => !/^\d+$/.test(p))
    )
      return [];
    const nums = parts.map(Number);
    if (nums.at(-1) > 59 || (nums.length === 3 && nums[1] > 59)) return [];
    const start =
      nums.length === 2
        ? nums[0] * 60 + nums[1]
        : nums[0] * 3600 + nums[1] * 60 + nums[2];
    if (!Number.isSafeInteger(start) || start > 172800) return [];
    const index = rows.findIndex(
      (row, i) =>
        row.start <= start &&
        (Number.isFinite(row.end)
          ? row.end
          : (rows[i + 1]?.start ?? row.start + 1)) > start,
    );
    const next =
      index < 0
        ? rows.findIndex((row) => row.start >= start && row.start - start <= 15)
        : index;
    if (next < 0) return [];
    const group = [rows[next]];
    while (
      next + group.length < rows.length &&
      group.length < 4 &&
      rows[next + group.length].start - rows[next].start <= 20
    )
      group.push(rows[next + group.length]);
    return [{ start, text: joinCues(group), score: 2 }];
  }
  const wanted = words(value).slice(0, 20);
  if (!wanted.length) return [];
  const matches = [];
  for (let i = 0; i < rows.length; i++) {
    const group = [rows[i]];
    while (
      i + group.length < rows.length &&
      group.length < 4 &&
      rows[i + group.length].start - rows[i].start <= 20
    )
      group.push(rows[i + group.length]);
    const tokens = words(group.map((c) => c.text).join(" "));
    const target = wanted.join(" "),
      text = tokens.join(" ");
    const phrase = text.includes(target);
    const hits = wanted.filter((w) => tokens.includes(w)).length;
    if (!phrase && (wanted.length < 2 || hits / wanted.length < 0.75)) continue;
    const score = phrase ? 2 : hits / wanted.length;
    const first = wanted.find((w) => words(rows[i].text).includes(w));
    if (!first) continue;
    matches.push({ start: rows[i].start, text: joinCues(group), score });
  }
  const ranked = matches.sort((a, b) => b.score - a.score || a.start - b.start),
    selected = [];
  for (const match of ranked) {
    let low = 0,
      high = selected.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (selected[middle].start < match.start) low = middle + 1;
      else high = middle;
    }
    if (
      (low > 0 && match.start - selected[low - 1].start < 8) ||
      (low < selected.length && selected[low].start - match.start < 8)
    )
      continue;
    selected.splice(low, 0, match);
  }
  return selected;
}
