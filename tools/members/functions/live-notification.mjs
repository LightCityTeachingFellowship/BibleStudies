// Only mark a broadcast while the live feed is active and unexpired.
export function liveNotification(data, videoId, live = [], now = Date.now()) {
  const active = Array.isArray(live) && live.some(item => item?.videoId === videoId && item.active === true && item.replay !== true && Number.isFinite(item.expiresAt) && item.expiresAt > now);
  if (!active) return data;
  return { ...data, title: /^🔴(?:\s|$)/u.test(data.title || '') ? data.title : `🔴 ${data.title}` };
}
