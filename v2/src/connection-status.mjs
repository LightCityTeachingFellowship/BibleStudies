// The same connection indicator is used by the regular app and its offline shell.
export function installConnectionStatus(document, window) {
  if (document.getElementById("lc-connection-status")) return;
  const notice = document.createElement("div");
  notice.id = "lc-connection-status";
  notice.setAttribute("role", "status");
  notice.setAttribute("aria-live", "polite");
  notice.hidden = true;
  document.body.append(notice);
  let timer;
  function update(online, initial = false) {
    window.clearTimeout(timer);
    if (online && initial) return;
    notice.textContent = online ? "Back online" : "No internet connection";
    notice.dataset.connected = String(online);
    notice.hidden = false;
    if (online) timer = window.setTimeout(() => { notice.hidden = true; }, 3000);
  }
  window.addEventListener("online", () => update(true));
  window.addEventListener("offline", () => update(false));
  let returned = false;
  try {
    returned = window.sessionStorage.getItem("lc-back-online") === "1";
    window.sessionStorage.removeItem("lc-back-online");
  } catch {}
  update(window.navigator.onLine, !returned);
}
