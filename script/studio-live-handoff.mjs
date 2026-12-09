import { streamId } from "./admin-core.mjs?v=previews-1";
// Desktop-only bridge: no clipboard monitoring, publishing or audience changes.
const desktop = window.LightCityDesktop,
  input = document.getElementById("admin-quick"),
  form = document.getElementById("admin-quick-form");
if (desktop?.getLiveBroadcast && input && form) {
  if (desktop.connectYouTube) {
    const connection = document.createElement("p"),
      connect = document.createElement("button"),
      disconnect = document.createElement("button"),
      note = document.createElement("span");
    connect.type = disconnect.type = "button";
    connect.textContent = "Connect YouTube channel";
    disconnect.textContent = "Disconnect YouTube";
    disconnect.hidden = true;
    connection.append(connect, disconnect, note);
    form.after(connection);
    connect.onclick = async () => {
      connect.disabled = true;
      note.textContent =
        "Choose your downloaded Desktop OAuth JSON file, then approve the church channel in your browser.";
      try {
        const result = await desktop.connectYouTube();
        if (!result?.cancelled) {
          note.textContent =
            "Connected to " +
            result.channelTitle +
            ". Unlisted live streams can now be detected.";
          disconnect.hidden = false;
        } else note.textContent = "Connection cancelled.";
      } catch (error) {
        note.textContent = error.message || "YouTube could not connect.";
      } finally {
        connect.disabled = false;
      }
    };
    disconnect.onclick = async () => {
      try {
        await desktop.disconnectYouTube();
        note.textContent = "YouTube disconnected on this computer.";
        disconnect.hidden = true;
      } catch {
        note.textContent = "Could not disconnect. Please retry.";
      }
    };
  }

  const banner = document.createElement("p"),
    use = document.createElement("button"),
    message = document.createElement("span");
  banner.setAttribute("role", "status");
  use.type = "button";
  use.textContent = "Use detected stream";
  banner.hidden = true;
  banner.append(message, use);
  form.after(banner);
  let last = null,
    pending = null,
    polling = false;
  function fill() {
    if (!pending) return;
    input.value = pending.url;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    message.textContent =
      "Livestream link filled in. Choose the audience, then Publish. ";
    use.hidden = true;
  }
  use.onclick = fill;
  window.addEventListener("lightcity-studio-published", (event) => {
    if (pending && streamId(pending.url) === event.detail.videoId) {
      pending = null;
      banner.hidden = true;
    }
  });
  async function poll() {
    if (polling) return;
    const api = window.LightCityMembers;
    if (!api?.user || document.getElementById("admin-content")?.hidden) return;
    polling = true;
    try {
      const b = await desktop.getLiveBroadcast();
      if (!b) {
        pending = null;
        banner.hidden = true;
        return;
      }
      if (b.session === last) return;
      try {
        if (
          window.localStorage.getItem("lc-studio-published-" + api.user.uid) ===
          streamId(b.url)
        ) {
          last = b.session;
          pending = null;
          banner.hidden = true;
          return;
        }
      } catch {}
      last = b.session;
      pending = b;
      banner.hidden = false;
      message.textContent = "Livestream detected. ";
      use.hidden = false;
      if (
        !input.value.trim() &&
        !document.getElementById("admin-publish")?.disabled
      )
        fill();
    } catch {
      banner.hidden = false;
      message.textContent =
        "YouTube detection needs attention. Check the channel connection and try Connect YouTube again. ";
      use.hidden = true;
    } finally {
      polling = false;
    }
  }
  const timer = setInterval(() => void poll(), 5000);
  window.addEventListener("pagehide", () => clearInterval(timer), {
    once: true,
  });
  window.addEventListener("lightcity-members-changed", () => {
    last = null;
    pending = null;
    banner.hidden = true;
    void poll();
  });
  void poll();
}
