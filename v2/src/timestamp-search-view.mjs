import { searchTranscript } from "./transcript-search.mjs?v=time-search-5";
const time = (value) => {
  const n = Math.floor(value),
    h = Math.floor(n / 3600),
    m = Math.floor(n / 60) % 60,
    s = n % 60;
  return h
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
};
export function createTimestampSearch({ document, services }) {
  const root = document.createElement("section"),
    trigger = document.createElement("button"),
    label = document.createElement("span"),
    icon = document.createElement("span"),
    dialog = document.createElement("dialog"),
    heading = document.createElement("h2"),
    close = document.createElement("button"),
    description = document.createElement("p"),
    form = document.createElement("form"),
    input = document.createElement("input"),
    status = document.createElement("p"),
    list = document.createElement("div"),
    help = document.createElement("details"),
    helpToggle = document.createElement("summary"),
    helpText = document.createElement("div");
  root.className = "lc-timestamp-search";
  trigger.className = "lc-timestamp-trigger";
  trigger.type = "button";
  trigger.setAttribute("aria-label", "search this video");
  label.textContent = "search this video...";
  icon.className = "lc-timestamp-trigger-icon";
  icon.setAttribute("aria-hidden", "true");
  icon.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>';
  trigger.append(label, icon);
  dialog.className = "lc-timestamp-dialog";
  heading.textContent = "search this video";
  heading.id = "lc-timestamp-heading";
  dialog.setAttribute("aria-labelledby", heading.id);
  close.type = "button";
  close.className = "lc-timestamp-close";
  close.textContent = "×";
  close.setAttribute("aria-label", "Close search");
  description.className = "lc-timestamp-description";
  description.textContent =
    "Search spoken words or enter a time, such as 47 or 35:40";
  input.type = "search";
  input.placeholder = "search this video...";
  input.setAttribute(
    "aria-label",
    "Search words or a timestamp in this recording",
  );
  input.autocomplete = "off";
  status.setAttribute("role", "status");
  list.className = "lc-timestamp-results";
  form.append(input);
  dialog.append(heading, close, description, form, status, list);
  help.className = "lc-timestamp-help";
  helpToggle.setAttribute("aria-label", "About recording search");
  helpToggle.textContent = "?";
  helpText.className = "lc-timestamp-help-popover";
  helpText.innerHTML =
    "<p>Search words spoken in this recording to find matching positions.</p><p>Enter a minute, such as 47, to find captions in that minute, or a time, such as 35:40, to find that position.</p><p>Tap a result to jump to it. Search is available when captions are available after the live stream ends.</p>";
  help.append(helpToggle, helpText);
  root.append(trigger, help, dialog);
  root.hidden = true;
  const closeHelp = (event) => {
    if (help.open && !help.contains(event.target)) help.open = false;
  };
  document.addEventListener("click", closeHelp);
  trigger.onclick = () => {
    help.open = false;
    if (!dialog.open) {
      dialog.showModal();
      if (!input.disabled) input.focus();
    }
  };
  close.onclick = () => dialog.close();
  dialog.onclick = (event) => {
    if (event.target === dialog) {
      const bounds = dialog.getBoundingClientRect();
      if (
        event.clientX < bounds.left ||
        event.clientX > bounds.right ||
        event.clientY < bounds.top ||
        event.clientY > bounds.bottom
      )
        dialog.close();
    }
  };
  let id = "",
    cues = null,
    sequence = 0,
    disposed = false,
    timer = null;
  async function setVideo(item, { live = false } = {}) {
    const next = item?.kind === "video" && !live ? item.id : "";
    if (next === id) return;
    clearTimeout(timer);
    help.open = false;
    if (dialog.open) dialog.close();
    id = next;
    cues = null;
    const ticket = ++sequence;
    list.replaceChildren();
    input.value = "";
    root.hidden = true;
    input.disabled = true;
    if (!id) return;
    status.textContent = "Checking for captions…";
    try {
      let result;
      if (["localhost", "127.0.0.1"].includes(document.location.hostname)) {
        try {
          const local = await fetch(
            "/__preview/captions/" + encodeURIComponent(id),
            { cache: "no-store" },
          );
          if (local.ok) result = await local.json();
        } catch {}
      }
      if (!result) result = await services.api.getVideoCaptions(id);
      if (disposed || ticket !== sequence) return;
      cues =
        result?.available && Array.isArray(result.cues) && result.cues.length ? result.cues : null;
      root.hidden = !cues;
      input.disabled = !cues;
      status.textContent = cues
        ? "Search the available captions."
        : "Captions are not available for this recording.";
      if (cues && dialog.open) input.focus();
    } catch {
      if (!disposed && ticket === sequence)
        status.textContent = "Captions could not be loaded right now.";
    }
  }
  const render = () => {
    list.replaceChildren();
    if (!cues) return;
    const query = input.value.trim();
    if (!query) {
      status.textContent = "Search the available captions.";
      return;
    }
    const found = searchTranscript(cues, query);
    status.textContent = found.length
      ? `${found.length} matching ${found.length === 1 ? "position" : "positions"}.`
      : "No matching positions found.";
    for (const result of found) {
      const row = document.createElement("button"),
        stamp = document.createElement("span"),
        text = document.createElement("span");
      row.type = "button";
      row.className = "lc-timestamp-result";
      stamp.className = "lc-timestamp-time";
      stamp.textContent = time(result.start);
      text.textContent = result.text;
      row.setAttribute(
        "aria-label",
        `Play from ${time(result.start)}: ${result.text}`,
      );
      row.onclick = async () => {
        const current = services.player.current;
        if (!current || current.id !== id) return;
        try {
          await services.player.open({
            ...current,
            startSeconds: result.start,
          });
          if (dialog.open) dialog.close();
          status.textContent = `Moved to ${time(result.start)}.`;
        } catch {
          status.textContent = "Could not move playback to that position.";
        }
      };
      row.append(stamp, text);
      list.append(row);
    }
  };
  input.oninput = () => {
    clearTimeout(timer);
    timer = setTimeout(render, 120);
  };
  form.onsubmit = (event) => {
    event.preventDefault();
    clearTimeout(timer);
    render();
  };
  return {
    element: root,
    setVideo,
    dispose() {
      document.removeEventListener("click", closeHelp);
      disposed = true;
      ++sequence;
      clearTimeout(timer);
      if (dialog.open) dialog.close();
      input.oninput = form.onsubmit = null;
    },
  };
}
