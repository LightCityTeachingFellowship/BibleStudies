// Cold-start gate: a resumed page is already past this one-time gate.
export function installStartupGate({
  document,
  window,
  session,
  api,
  applicationReady,
}) {
  const overlay = document.getElementById("app-startup"),
    message = document.getElementById("app-startup-message"),
    spinner = document.getElementById("app-startup-spinner"),
    retry = document.getElementById("app-startup-retry");
  if (!overlay) return () => {};
  const openOffline = () => {
    const url = new URL(window.location.href), path = url.pathname.toLowerCase();
    let key;
    if(path === "/v2/watch/") {const id=url.searchParams.get("v");if(id)key=(url.searchParams.get("kind")==="archive"?"song:":"audio:")+id;}
    if(path === "/v2/read/" && url.searchParams.get("url")){try{const reading=new URL(url.searchParams.get("url"),url.origin);if(reading.origin===url.origin)key="reading:"+reading.pathname;}catch{}}
    window.location.replace("/v2/downloads/"+(key?"?open="+encodeURIComponent(key):""));
  };
  if (!window.navigator.onLine) {
    openOffline();
    return () => {};
  }
  const downloads = document.createElement("a");
  downloads.className = "lc-startup-downloads";
  downloads.href = "/v2/downloads/";
  downloads.textContent = "Open offline downloads";
  overlay.append(downloads);
  downloads.hidden = true;
  const goOffline = () => {
    if (!done) openOffline();
  };
  let done = false,
    revision = 0,
    unsubscribe = () => {};
  window.addEventListener("offline", goOffline);
  retry.onclick = () => window.location.reload();
  const changed = (state) => {
    if (done) return;
    const ticket = ++revision;
    if (state.status === "loading" || state.status === "verifying") {
      message.textContent = "Preparing your library…";
      spinner.hidden = false;
      retry.hidden = true;
      return;
    }
    if (api.error) {
      message.textContent =
        "We could not confirm your account access. Check your connection and try again.";
      spinner.hidden = true;
      retry.hidden = false;
      downloads.hidden = false;
      return;
    }
    if (!["member","public","authenticated"].includes(state.status)) return;
    message.textContent = "Preparing your library…";
    spinner.hidden = false;
    retry.hidden = true;
    Promise.resolve(applicationReady)
      .then(
        () =>
          new Promise((resolve) =>
            window.requestAnimationFrame(() =>
              window.requestAnimationFrame(resolve),
            ),
          ),
      )
      .then(() => {
        if (done || ticket !== revision || api.error) return;
        done = true;
        overlay.hidden = true;
        unsubscribe();
        window.removeEventListener("offline", goOffline);
      })
      .catch(() => {
        if (done || ticket !== revision) return;
        message.textContent =
          "The app could not finish loading. Please try again.";
        spinner.hidden = true;
        retry.hidden = false;
        downloads.hidden = false;
      });
  };
  unsubscribe = session.subscribe(changed);
  const delay = window.setTimeout(() => { if (!done) downloads.hidden = false; }, 5000);
  return () => {
    done = true;
    window.clearTimeout(delay);
    unsubscribe();
    retry.onclick = null;
    window.removeEventListener("offline", goOffline);
  };
}
