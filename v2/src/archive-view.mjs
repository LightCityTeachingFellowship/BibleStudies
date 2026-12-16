import { songStore } from "./song-saved.mjs?v=1";
import { menuButton } from "./content-menu.mjs";
import { archiveRecordings, songRecordings } from "/script/audio-archive-api.mjs?v=songs-1";
export function createArchiveView({ document, services, collection = "messages" }) {
  const songs = collection === "songs";
  const section = document.createElement("section"),
    heading = document.createElement("h2"),
    search = document.createElement("input"),
    group = document.createElement("select"),
    series = document.createElement("select"),
    status = document.createElement("p"),
    list = document.createElement("div"),
    more = document.createElement("button");
  section.className = songs ? "lc-v2-audio site-browse lc-songs-library" : "lc-v2-archive";
  list.className = songs ? "lc-v2-audio-grid videotab-content videotab-content--active" : "lc-v2-archive-grid";
  heading.textContent = songs ? "LightCity songs" : "Older messages";
  search.type = "search";
  search.placeholder = songs ? "Search songs" : "Search older messages";
  search.setAttribute("aria-label", songs ? "Search songs" : "Search older messages");
  group.setAttribute("aria-label", "Archive collection");
  series.setAttribute("aria-label", "Archive series");
  status.setAttribute("role", "status");
  status.textContent = songs ? "Loading songs…" : "Loading older messages…";
  more.type = "button";
  more.textContent = "Show more";
  more.hidden = true;
  if (songs) { group.hidden = true; series.hidden = true; }
  section.append(heading, search, group, series, status, list, more);
  let rows = [],
    limit = 24,
    disposed = false;
  function render() {
    if (disposed) return;
    const q = search.value.trim().toLocaleLowerCase(),
      filtered = rows.filter(
        (row) =>
          (!group.value || row.group === group.value) &&
          (!series.value || row.series === series.value) &&
          [row.title, row.group, row.year, row.series]
            .join(" ")
            .toLocaleLowerCase()
            .includes(q),
      );
    list.replaceChildren();
    for (const row of filtered.slice(0, limit)) {
      if (songs) {
        const card = document.createElement("article"), cover = document.createElement("a"), label = document.createElement("strong"), duration = document.createElement("span"), titleRow = document.createElement("div"), heading = document.createElement("h2"), titleLink = document.createElement("a"), menu = document.createElement("details"), toggle = document.createElement("summary"), options = document.createElement("div");
        card.className = "video-box lc-browse-card homeResources-grid-containter bg-color";
        cover.className = "lc-browse-viewport lc-song-cover";
        const url = new URL("/v2/watch/", document.location.origin); url.searchParams.set("v", row.id); url.searchParams.set("kind", "archive"); url.searchParams.set("mode", "audio");
        cover.href = titleLink.href = url.href; cover.setAttribute("aria-label", "Listen to " + row.title);
        label.textContent = "LIGHTCITY SONGS"; cover.append(label);
        const seconds = Number(row.durationSeconds);
        if (Number.isFinite(seconds) && seconds > 0) { duration.className = "lc-browse-duration"; duration.textContent = (seconds >= 3600 ? Math.floor(seconds / 3600) + ":" : "") + String(Math.floor(seconds / 60) % 60).padStart(seconds >= 3600 ? 2 : 1, "0") + ":" + String(Math.floor(seconds % 60)).padStart(2, "0"); cover.append(duration); }
        titleRow.className = "lc-browse-title-row"; heading.className = "video-title"; titleLink.textContent = row.title; heading.append(titleLink);
        const playSong = event => { if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return; event.preventDefault(); void services.openWatch({id:row.id,kind:"archive",mode:"audio"}).catch(() => { status.textContent = "Unable to play this song. Please try again."; }); };
        cover.onclick = titleLink.onclick = playSong;
        menu.className = "lc-library-menu"; toggle.textContent = "⋮"; toggle.setAttribute("aria-label", "More actions for " + row.title); options.className = "lc-browse-menu-options";
        const publicUrl = new URL(url.pathname + url.search, "https://lightcityfellowship.com").href;
        const add = (text, icon, fn) => options.append(menuButton(document, text, icon, async () => { menu.open = false; try { await fn(); } catch { status.textContent = "Unable to complete that action."; } }));
        add("Save song for later", "save", async () => { const store = songStore(services.session); const wanted = !store.saved(row.id); store.set(row.id,row.title,wanted); status.textContent = wanted ? "Song saved for later." : "Song removed from saved items."; });
        add("Share", "share", async () => { if (navigator.share) await navigator.share({title:row.title,url:publicUrl}); else { await navigator.clipboard.writeText(publicUrl); status.textContent="Link copied."; } });
        add("Copy link", "copy", async () => { await navigator.clipboard.writeText(publicUrl); status.textContent="Link copied."; });
        add("Settings", "settings", async () => services.openSettings?.());
        menu.append(toggle, options); titleRow.append(heading, menu); card.append(cover, titleRow); list.append(card); continue;
      }
      const card = document.createElement("article"),
        cover = document.createElement("button"),
        coverLabel = document.createElement("span"),
        coverTitle = document.createElement("strong"),
        coverMeta = document.createElement("span"),
        actions = document.createElement("div"),
        title = document.createElement("h3"),
        detail = document.createElement("p"),
        play = document.createElement("button"),
        copy = document.createElement("button");
      card.className = "lc-archive-card";
      cover.className = "lc-archive-cover";
      cover.type = "button";
      cover.setAttribute("aria-label", "Listen to " + row.title);
      coverLabel.textContent = songs ? "LIGHTCITY · SONGS" : "LIGHTCITY · MESSAGE ARCHIVE";
      coverTitle.textContent = row.series || row.group || (songs ? "LightCity songs" : "Older messages");
      const seconds = Number(row.durationSeconds),
        stamp =
          Number.isFinite(seconds) && seconds > 0
            ? (seconds >= 3600 ? Math.floor(seconds / 3600) + ":" : "") +
              String(Math.floor(seconds / 60) % 60).padStart(
                seconds >= 3600 ? 2 : 1,
                "0",
              ) +
              ":" +
              String(Math.floor(seconds % 60)).padStart(2, "0")
            : "";
      coverMeta.textContent = [row.year, stamp].filter(Boolean).join(" · ");
      cover.append(coverLabel, coverTitle, coverMeta);
      actions.className = "lc-archive-actions";
      title.textContent = row.title;
      detail.textContent = [row.group, row.year, row.series]
        .filter(Boolean)
        .join(" · ");
      play.type = "button";
      play.textContent = "Listen";
      play.onclick = () => {
        play.disabled = true;
        void services
          .openWatch({ id: row.id, kind: "archive", mode: "audio" })
          .catch(() => {
            status.textContent =
              songs ? "Unable to play this song. Please try again." : "Unable to play this message. Please try again.";
          })
          .finally(() => {
            play.disabled = false;
          });
      };
      cover.onclick = () => play.click();
      copy.type = "button";
      copy.textContent = "Copy link";
      copy.onclick = async () => {
        const link = new URL(songs ? "/v2/watch/" : "/Listen/", document.location.origin);
        if (songs) { link.searchParams.set("v", row.id); link.searchParams.set("kind", "archive"); link.searchParams.set("mode", "audio"); }
        else link.searchParams.set("archive", row.id);
        try {
          await navigator.clipboard.writeText(link.href);
          copy.textContent = "Copied";
        } catch {
          status.textContent = link.href;
        }
      };
      actions.append(play, copy);
      card.append(cover, title, detail, actions);
      list.append(card);
    }
    more.hidden = filtered.length <= limit;
    status.textContent = filtered.length
      ? filtered.length + (songs ? " songs" : " older messages")
      : (songs ? "No songs found." : "No older messages found.");
  }
  function choices(select, values, label) {
    const previous = select.value;
    select.replaceChildren();
    for (const value of ["", ...values]) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = value || label;
      select.append(option);
    }
    if (values.includes(previous)) select.value = previous;
  }
  function updateSeries() {
    choices(
      series,
      [
        ...new Set(
          rows
            .filter((row) => !group.value || row.group === group.value)
            .map((row) => row.series)
            .filter(Boolean),
        ),
      ].sort(),
      "All series",
    );
  }
  async function load() {
    try {
      rows = await (songs ? songRecordings() : archiveRecordings());
      if (!disposed) {
        choices(
          group,
          [...new Set(rows.map((row) => row.group).filter(Boolean))].sort(),
          "All collections",
        );
        updateSeries();
        render();
      }
    } catch {
      if (!disposed)
        status.textContent = songs ? "Unable to load songs. Please try again." : "Unable to load older messages. Please try again.";
    }
  }
  search.oninput = () => {
    limit = 24;
    render();
  };
  group.onchange = () => {
    limit = 24;
    updateSeries();
    render();
  };
  series.onchange = () => {
    limit = 24;
    render();
  };
  more.onclick = () => {
    limit += 24;
    render();
  };
  return {
    element: section,
    activate() {
      void load();
    },
    dispose() {
      disposed = true;
      search.oninput = group.onchange = series.onchange = more.onclick = null;
    },
  };
}
