import { contentDate } from "../../script/prayer-calendar-core.mjs";

export function newestVideos(rows) {
  return rows.map(video => {
    const created = [video.createdAt, video.publishedAt, video.date]
      .map(value => typeof value === "number" ? value : Date.parse(value || ""))
      .find(Number.isFinite);
    const day = contentDate(video.title) || contentDate(video.date) ||
      (Number.isFinite(created) ? new Date(created).toISOString().slice(0, 10) : "");
    return { video, day, created: created ?? -Infinity };
  }).sort((a, b) => b.day.localeCompare(a.day) || b.created - a.created)
    .map(({ video }) => video);
}
