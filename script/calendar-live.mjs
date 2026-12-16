// A stream marks the nearest scheduled church meeting only when it began near that meeting.
export function liveMeetingId(events, recordings, isLive, toleranceMs=3*60*60*1000) {
  let best=null;
  for (const stream of recordings || []) {
    if (!stream || !isLive(stream.videoId) || !/^session-\d{13}$/.test(stream.session || "")) continue;
    const started=Number(stream.session.slice(8));
    for (const event of events || []) {
      if (event.kind!=="Service" || !Number.isFinite(event.startAt)) continue;
      const distance=Math.abs(event.startAt-started);
      if (distance<=toleranceMs && (!best || distance<best.distance)) best={id:event.id,distance};
    }
  }
  return best?.id || null;
}
