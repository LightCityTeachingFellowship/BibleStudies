// The preference applies only when leaving the app, never to page navigation.
export function installBackgroundSwitch({ document, storage, player }) {
  let pending = null,
    disposed = false;
  async function changed(forceHidden = false) {
    if (disposed) return;
    if (forceHidden || document.visibilityState === "hidden") {
      let enabled = false;
      try {
        enabled = storage.getItem("lc-minimize-audio") === "1";
      } catch {}
      const item = player.current;
      if (
        !enabled ||
        !item ||
        item.mode !== "video" ||
        !player.videoPlaying() ||
        pending?.id === item.id
      )
        return;
      const attempt = { id: item.id, task: null };
      pending = attempt;
      attempt.task = player
        .open({ ...item, mode: "audio", preservePlaying: true })
        .catch(() => false);
      await attempt.task;
    } else {
      const attempt = pending;
      if (!attempt) return;
      pending = null;
      await attempt.task;
      const item = player.current;
      if (
        !disposed &&
        document.visibilityState !== "hidden" &&
        item?.id === attempt.id &&
        item.mode === "audio"
      )
        await player.open({ ...item, mode: "video" }).catch(() => false);
    }
  }
  const visibilityChanged = () => void changed(),
    nativeLeaving = () => void changed(true);
  document.addEventListener("visibilitychange", visibilityChanged);
  document.defaultView?.addEventListener(
    "lightcity-app-leaving",
    nativeLeaving,
  );
  const dispose = () => {
    disposed = true;
    pending = null;
    document.removeEventListener("visibilitychange", visibilityChanged);
    document.defaultView?.removeEventListener(
      "lightcity-app-leaving",
      nativeLeaving,
    );
  };
  dispose.check = changed;
  return dispose;
}
