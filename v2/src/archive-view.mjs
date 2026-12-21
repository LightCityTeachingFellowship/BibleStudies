import { songStore } from "./song-saved.mjs?v=sync-2";
import { menuButton } from "./content-menu.mjs";
import { archiveRecordings, songRecordings } from "/script/audio-archive-api.mjs?v=song-access-1";
export function createArchiveView({ document, services, collection = "messages" }) {
  const songs = collection === "songs";
  const section = document.createElement("section"),
    heading = document.createElement(songs ? "h1" : "h2"),
    search = document.createElement("input"),
    group = document.createElement("select"),
    series = document.createElement("select"),
    status = document.createElement("p"),
    list = document.createElement("div"),
    more = document.createElement("button");
  section.className = songs ? "lc-v2-audio site-browse lc-songs-library" : "lc-v2-archive";
  list.className = songs ? "lc-songs-list" : "lc-v2-archive-grid";
  heading.textContent = songs ? "LightCity Songs" : "Older messages";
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
  if (songs) {
    const header = document.createElement("div"),
      library = document.createElement("a");
    header.className = "lc-browse-header";
    library.href = "/v2/library/";
    library.textContent = "Saved & history →";
    header.append(heading, library, status);
    search.hidden = true;
    section.append(header, search, list, more);
  } else {
    section.append(heading, search, group, series, status, list, more);
  }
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
          [row.title, row.author, row.group, row.year, row.series]
            .join(" ")
            .toLocaleLowerCase()
            .includes(q),
      );
    list.replaceChildren();
    for (const row of filtered.slice(0, limit)) {
      if (songs) {
        const card = document.createElement("article"), cover = document.createElement("a"), label = document.createElement("strong"), titleRow = document.createElement("div"), heading = document.createElement("h2"), titleLink = document.createElement("a"), menu = document.createElement("details"), toggle = document.createElement("summary"), options = document.createElement("div");
        card.className = "lc-browse-card lc-song-row";
        cover.className = "lc-song-row-art";
        const url = new URL("/v2/watch/", document.location.origin); url.searchParams.set("v", row.id); url.searchParams.set("kind", "archive"); url.searchParams.set("mode", "audio");
        cover.href = titleLink.href = url.href; cover.setAttribute("aria-label", "Listen to " + row.title);
        label.setAttribute("aria-hidden","true"); label.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M9 18V5l12-2v13M9 8l12-2"/><ellipse cx="6" cy="18" rx="3" ry="2.5"/><ellipse cx="18" cy="16" rx="3" ry="2.5"/></svg>'; cover.append(label);
        try {const imageUrl=new URL(row.artworkUrl);if(imageUrl.protocol==='https:' && /^[a-f0-9]{32}\.r2\.cloudflarestorage\.com$/.test(imageUrl.hostname)){const img=document.createElement('img');img.src=imageUrl.href;img.alt='';img.loading='lazy';img.onerror=()=>img.remove();cover.append(img);}} catch {}
        const seconds = Number(row.durationSeconds);
        cover.dataset.lcDurationId = row.id;
        if (Number.isFinite(seconds) && seconds > 0) cover.dataset.lcDurationSeconds = String(seconds);
        titleRow.className = "lc-browse-title-row lc-song-row-content"; heading.className = "video-title"; titleLink.textContent = row.title; heading.append(titleLink);
        const meta=document.createElement("p"),count=songStore(services.session).playCount(row.id);meta.className="lc-song-row-meta";meta.textContent=[row.author||"LightCity",count+" "+(count===1?"play":"plays")].join(" · ");
        const playSong = event => { if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return; event.preventDefault(); void (async()=>{const saved=row.visibility!=="members" && await import("./offline-library.mjs?v=1").then(offline=>offline.openDownloaded("song:"+row.id)).catch(()=>false);if(!saved)await services.openWatch({id:row.id,kind:"archive",mode:"audio"})})().catch(() => { status.textContent = "Unable to play this song. Please try again."; }); };
        cover.onclick = titleLink.onclick = playSong;
        menu.className = "lc-library-menu"; toggle.textContent = "⋮"; toggle.setAttribute("aria-label", "More actions for " + row.title); options.className = "lc-browse-menu-options";
        const publicUrl = new URL(url.pathname + url.search, "https://lightcityfellowship.com").href;
        const add = (text, icon, fn) => options.append(menuButton(document, text, icon, async () => { menu.open = false; try { await fn(); } catch (error) { status.textContent = text.startsWith("Download") ? (error?.message || "Download failed. Try again.") : "Unable to complete that action."; } }));
        if(row.visibility !== "members") add("Download for offline listening", "offline", async () => {
          const offline=await import("./offline-library.mjs?v=1");
          if(!await offline.getDownload("song:"+row.id)) {
            status.textContent="Downloading song…";
            await offline.downloadSong(row);
          }
          await offline.showDownloadState("song:"+row.id, offlineAction, meta, "Download for offline listening");
          status.textContent="Song downloaded. Open My library → Downloads.";
        });
        const offlineAction=row.visibility!=="members"?options.lastElementChild:null;
        if(row.visibility !== "members") add("Download to device", "download", async () => {
          const offline=await import("./offline-library.mjs?v=1");
          await offline.downloadSongToDevice(row);
        });
        const syncDownload=()=>row.visibility==="members"?Promise.resolve():import("./offline-library.mjs?v=1").then(module=>module.showDownloadState("song:"+row.id,offlineAction,meta,"Download for offline listening")).catch(()=>{});
        void syncDownload();
        menu.addEventListener?.("toggle",()=>{if(menu.open)void syncDownload()});
        add("Save song for later", "save", async () => { const store = songStore(services.session); const wanted = !store.saved(row.id); store.set(row.id,row.title,wanted); status.textContent = wanted ? "Song saved for later." : "Song removed from saved items."; });
        add("Share", "share", async () => { if (navigator.share) await navigator.share({title:row.title,url:publicUrl}); else { await navigator.clipboard.writeText(publicUrl); status.textContent="Link copied."; } });
        add("Copy link", "copy", async () => { await navigator.clipboard.writeText(publicUrl); status.textContent="Link copied."; });
        add("Settings", "settings", async () => services.openSettings?.());
        add("Save to playlist", "playlist", async () => { const hub=await services.getHub(); if(!hub.canUseCollections){status.textContent="Sign in to save songs to a playlist.";return;} await hub.choosePlaylist({type:"song",id:row.id}); });
        menu.append(toggle, options); titleRow.append(heading, meta); card.append(cover, titleRow, menu); list.append(card); continue;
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
      if (songs) document.defaultView?.addEventListener("lightcity-song-saved", render);
      void load();
    },
    dispose() {
      disposed = true;
      if (songs) document.defaultView?.removeEventListener("lightcity-song-saved", render);
      search.oninput = group.onchange = series.onchange = more.onclick = null;
    },
  };
}
