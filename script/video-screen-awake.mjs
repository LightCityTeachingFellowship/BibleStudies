import { setNativeVideoScreenAwake, isAndroidApp } from "./native-app.mjs?v=screen-awake-1";

// A player holds the screen only while it is visible and actively playing.
export function keepVideoScreenAwake(frame, doc = document) {
  let playing = false, disposed = false, lock = null, version = 0, nativeQueue = Promise.resolve();
  const update = async () => {
    const current = ++version;
    const awake = !disposed && playing && frame.isConnected !== false && doc.visibilityState === "visible";
    if (isAndroidApp()) {
      nativeQueue = nativeQueue.then(() => setNativeVideoScreenAwake(
        !disposed && playing && frame.isConnected !== false && doc.visibilityState === "visible"
      ));
      await nativeQueue;
      return;
    }
    if (!awake) {
      const held = lock;
      lock = null;
      try { await held?.release(); } catch {}
      return;
    }
    if (lock || !doc.defaultView?.navigator?.wakeLock) return;
    try {
      const next = await doc.defaultView.navigator.wakeLock.request("screen");
      if (current !== version || disposed) await next.release();
      else { lock = next; next.addEventListener("release", () => { if (lock === next) lock = null; }); }
    } catch {}
  };
  const visibility = () => { void update(); };
  doc.addEventListener("visibilitychange", visibility);
  doc.defaultView?.addEventListener("lightcity-app-resumed", visibility);
  return {
    setPlaying(value) { playing = value; void update(); },
    dispose() { disposed = true; doc.removeEventListener("visibilitychange", visibility); doc.defaultView?.removeEventListener("lightcity-app-resumed", visibility); void update(); },
  };
}
