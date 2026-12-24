import { createSongShuffle, nextSong } from "./song-queue.mjs?v=3";

const songShuffle = createSongShuffle();
// Archive recordings have their own public endpoint and 32-character IDs.
export async function createArchivePlayer({
  id,
  title,
  mount,
  document,
  request,
  mountControls,
  nativeAudio,
  isAndroid,
  onPlaybackChange = () => {},
  songs = async () => [],
  onTrackChange = () => {},
  songHistory = () => null,
  saveSongProgress = () => {},
  onSongPlay = () => {},
  offlineRecording = null,
}) {
  if (!/^[a-f0-9]{32}$/.test(id)) throw Error("Invalid archive recording");
  const loadRecording = async (recordingId, saved = null) => {
    const offline = saved || await import("./offline-library.mjs?v=6").then(module => module.getDownload("song:" + recordingId)).catch(() => null);
    const localUrl = offline?.blob ? URL.createObjectURL(offline.blob) : null;
    const artworkUrl = offline?.artwork ? URL.createObjectURL(offline.artwork) : null;
    const result = localUrl ? {id:recordingId,collection:"songs",author:offline.author,url:localUrl,artworkUrl} : await request({ id: recordingId });
    const url = new URL(result.url);
    if (!localUrl && (result.id !== recordingId || url.protocol !== "https:" ||
      !/^[a-f0-9]{32}\.r2\.cloudflarestorage\.com$/.test(url.hostname) || !(result.expiresAt > Date.now())))
      throw Error("Invalid archive audio link");
    return { localUrl, artworkUrl, result };
  };
  let { localUrl, artworkUrl, result } = await loadRecording(id, offlineRecording);
  const viewport = document.createElement("div"),
    panel = document.createElement("div"),
    heading = document.createElement("p"),
    audio = document.createElement("audio");
  viewport.className =
    "lc-shared-player-viewport lc-media-viewport lc-audio-mode";
  panel.className = "lc-inline-audio lc-archive-player";
  heading.textContent = title;
  audio.controls = true;
  audio.preload = "metadata";
  panel.append(heading, audio);
  viewport.append(panel);
  mount.append(viewport);
  let engine = null,
    release = () => {},
    disposed = false;
  const webSession = !isAndroid()
    ? document.defaultView?.navigator?.mediaSession
    : null;
  const mediaPlay = () => {
    if (!webSession) return;
    try {
      const Metadata = document.defaultView?.MediaMetadata;
      if (Metadata)
        webSession.metadata = new Metadata({
          title,
          artist: "LightCity Teaching Fellowship",
          album: result.collection === "songs" ? "LightCity songs" : "Older messages",
        });
      webSession.playbackState = "playing";
      webSession.setActionHandler("play", () => void audio.play());
      webSession.setActionHandler("pause", () => audio.pause());
      webSession.setActionHandler("seekto", (event) => {
        if (Number.isFinite(event.seekTime)) audio.currentTime = event.seekTime;
      });
    } catch {}
  };
  const mediaPause = () => {
    if (webSession)
      try {
        webSession.playbackState = "paused";
      } catch {}
  };
  const isSong = result.collection === "songs";
  let lastWrite = 0, lastPosition = -1, changingTrack = false;
  const remember = event => {
    if (changingTrack) return;
    if (isSong) {
      const seconds = Number(audio.currentTime), duration = Number(audio.duration);
      if (!(seconds > 0 && duration > 0 && Number.isFinite(duration))) return;
      if (event?.type === "timeupdate" && Date.now() - lastWrite < 15000) return;
      if (seconds === lastPosition) return;
      try {
        saveSongProgress(seconds, duration, id, title);
        lastPosition = seconds;
        lastWrite = Date.now();
      } catch {}
      return;
    }
    try {
      localStorage.setItem(
        "lc-archive-position:" + id,
        String(audio.currentTime || 0),
      );
    } catch {}
  };
  const restore = () => {
    try {
      const row = isSong ? songHistory(id) : null;
      if (row?.completed) return;
      const time = Number(row?.seconds ?? localStorage.getItem("lc-archive-position:" + id));
      if (
        time > 0 &&
        (!Number.isFinite(audio.duration) || time < audio.duration - (isSong ? Math.min(5, audio.duration * .05) : 5))
      )
        audio.currentTime = time;
    } catch {}
  };
  let songControls, onEnded, previousTrack, nextTrack, countPlay, resetPlayCount, restoreWatchMenu = () => {};
  let switching = null, nativeQueue = false;
  let queueOptions = () => ({repeat:"off",shuffle:false});
  const useDownloadedAudio = () => {
    if (!isSong || disposed || localUrl || changingTrack) return Promise.resolve();
    if (switching) return switching;
    switching = (async () => {
      const stored = await import("./offline-library.mjs?v=6").then(module => module.getDownload("song:" + id));
      if (!stored?.blob || disposed) return;
      const position = audio.currentTime, playing = !audio.paused, rate = audio.playbackRate;
      const volume = audio.volume, muted = audio.muted;
      if (engine) {
        await engine.stop();
        await engine.detach();
        engine = null;
      } else audio.pause();
      if (disposed) return;
      localUrl = URL.createObjectURL(stored.blob);
      audio.addEventListener("loadedmetadata", () => {
        if (disposed) return;
        audio.currentTime = Math.min(position || 0, audio.duration || Infinity);
        audio.playbackRate = rate;
        audio.volume = volume;
        audio.muted = muted;
        if (playing) void audio.play().catch(() => {});
      }, {once:true});
      audio.src = localUrl;
      audio.load();
    })().finally(() => { switching = null; });
    return switching;
  };
  const downloadChanged = () => void useDownloadedAudio().catch(() => {});
  const listenForDownload = () => {
    if(isSong) {
      document.defaultView.addEventListener("lightcity-downloads-changed", downloadChanged);
      document.defaultView.addEventListener("offline", downloadChanged);
    }
  };
  const stopListeningForDownload = () => {
    document.defaultView.removeEventListener("lightcity-downloads-changed", downloadChanged);
    document.defaultView.removeEventListener("offline", downloadChanged);
  };
  if (result.collection === "songs") {
    songControls = document.createElement("details");
    songControls.className = "lc-library-menu lc-song-controls";
    const menuToggle = document.createElement("summary"), menuContent = document.createElement("div");
    menuToggle.textContent = "⋯"; menuToggle.setAttribute("aria-label", "Song playback options");
    menuContent.className = "lc-song-popup"; menuContent.hidden = true; songControls.append(menuToggle); document.body.append(menuContent);
    const positionMenu = () => { const rect = menuToggle.getBoundingClientRect(); const width = Math.min(280, document.defaultView.innerWidth - 32), height = menuContent.offsetHeight; menuContent.style.width = width + "px"; menuContent.style.left = Math.max(10, Math.min(rect.right - width, document.defaultView.innerWidth - width - 10)) + "px"; menuContent.style.top = Math.max(10, Math.min(rect.top - height - 8, document.defaultView.innerHeight - height - 10)) + "px"; };
    songControls.addEventListener("toggle", () => { menuContent.hidden = !songControls.open; if (songControls.open) positionMenu(); });
    const outside = event => { if (songControls.open && !songControls.contains(event.target) && !menuContent.contains(event.target)) songControls.open = false; };
    const escape = event => { if (event.key === "Escape" && songControls.open) { songControls.open = false; menuToggle.focus(); } };
    document.addEventListener("pointerdown", outside); document.addEventListener("keydown", escape);
    document.defaultView.addEventListener("resize", positionMenu);
    songControls._cleanup = () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); document.defaultView.removeEventListener("resize", positionMenu); menuContent.remove(); };
    const previous = document.createElement("button"), shuffle = document.createElement("button"), repeat = document.createElement("button"), next = document.createElement("button"), status = document.createElement("span");
    for (const button of [previous, shuffle, repeat, next]) button.type = "button";
    const icon = (path) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
    const row = (button, path) => { button.className = "lc-content-menu-action"; button.innerHTML = '<span class="lc-content-menu-icon">' + icon(path) + "</span><span></span>"; return button.lastElementChild; };
    const previousLabel = row(previous, '<path d="M6 5v14M19 5 8 12l11 7z"/>'), nextLabel = row(next, '<path d="M18 5v14M5 5l11 7-11 7z"/>'), shuffleLabel = row(shuffle, '<path d="M3 6h3c5 0 6 12 12 12h3M18 15l3 3-3 3M3 18h3c2 0 3-2 4-4M14 8c1-1 2-2 4-2h3M18 3l3 3-3 3"/>'), repeatLabel = row(repeat, '<path d="M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3"/>');
    previousLabel.textContent = "Back 15 seconds"; nextLabel.textContent = "Forward 15 seconds";
    let shuffled = false, repeated = "off", moving = false, singleDownloadedTrack = false;
    const refreshDownloadedQueue = async () => {
      const { downloads } = await import("./offline-library.mjs?v=6");
      const tracks = (await downloads()).filter(row => row.kind === "Song");
      singleDownloadedTrack = !!localUrl && tracks.length === 1 && tracks[0].key === "song:" + id;
      if (!disposed) update();
    };
    try { shuffled = localStorage.getItem("lc-song-shuffle") === "1"; repeated = localStorage.getItem("lc-song-repeat") || "off"; } catch {}
    if (!["off", "all", "one"].includes(repeated)) repeated = "off";
    queueOptions = () => ({repeat:repeated,shuffle:shuffled});
    const update = () => { if (nativeQueue) void engine.setOfflineQueueOptions(queueOptions()); audio.loop = repeated === "one" || (repeated === "all" && singleDownloadedTrack); shuffleLabel.textContent = `Shuffle: ${shuffled ? "On" : "Off"}`; shuffle.setAttribute("aria-pressed", String(shuffled)); repeatLabel.textContent = `Repeat: ${repeated === "one" ? "One" : repeated === "all" ? "All" : "Off"}`; };
    const move = async direction => {
      if (moving || disposed) return;
      if (nativeQueue) { await engine.moveOfflineQueue(direction); return; }
      moving = true;
      try {
        const rows = localUrl
          ? (await import("./offline-library.mjs?v=6").then(module => module.downloads())).filter(row => row.kind === "Song").map(row => ({id:row.key.slice(5),title:row.title}))
          : await songs();
        const options = { repeat: repeated, direction };
        const row = shuffled ? songShuffle.next(rows, id, options) : nextSong(rows, id, options);
        if (row?.id === id) {
          audio.currentTime = 0;
          await audio.play();
        } else if (row) {
          await changeTrack(row);
        }
        else status.textContent = direction > 0 ? "End of songs." : "Beginning of songs.";
      }
      catch { status.textContent = "Unable to play the next song."; }
      finally { moving = false; }
    };
    shuffle.onclick = () => { shuffled = !shuffled; songShuffle.reset(); try { localStorage.setItem("lc-song-shuffle", shuffled ? "1" : "0"); } catch {} update(); };
    repeat.onclick = () => { repeated = repeated === "off" ? "all" : repeated === "all" ? "one" : "off"; try { localStorage.setItem("lc-song-repeat", repeated); } catch {} update(); };
    previousTrack = () => void move(-1); nextTrack = () => void move(1);
    previous.onclick = () => {audio.currentTime=Math.max(0,audio.currentTime-15);}; next.onclick = () => {audio.currentTime=Math.min(audio.duration||Infinity,audio.currentTime+15);};
    let counted=false, lastTime=null, listened=0; resetPlayCount=()=>{counted=false;lastTime=null;listened=0;}; countPlay=()=>{if(changingTrack)return;const now=audio.currentTime;if(!audio.paused && lastTime!==null && now>=lastTime && now-lastTime<2.5)listened+=now-lastTime;lastTime=now;if(!counted&&listened>=5){counted=true;onSongPlay(id,title);} }; audio.addEventListener("timeupdate",countPlay);
    onEnded = () => { remember(); if (nativeQueue) return; if (repeated === "one") { counted=false;listened=0;lastTime=null; audio.currentTime = 0; void audio.play().catch(() => { status.textContent = "Press play to repeat."; }); } else void move(1); };
    audio.addEventListener("ended", onEnded);
    const speed = document.createElement("select"); speed.setAttribute("aria-label", "Playback speed");
    for (const rate of [0.75, 1, 1.25, 1.5, 2]) { const option = document.createElement("option"); option.value = String(rate); option.textContent = `${rate}× speed`; speed.append(option); }
    speed.value = "1"; speed.onchange = () => { audio.playbackRate = Number(speed.value); };
    status.setAttribute("role", "status"); const speedRow = document.createElement("label"); speedRow.className = "lc-song-speed lc-content-menu-action"; speedRow.innerHTML = icon('<path d="M4 15a8 8 0 1 1 16 0M12 15l4-5M8 19h8"/>'); speedRow.append(speed);
    menuContent.append(previous, next, shuffle, repeat, speedRow, status); update();
    const refreshLoop = () => void refreshDownloadedQueue().catch(() => {});
    refreshLoop();
    audio.addEventListener("loadedmetadata", refreshLoop);
  }
  const changeTrack = async row => {
    remember();
    changingTrack = true;
    try {
      if (switching) await switching;
      const next = await loadRecording(row.id);
      if (disposed) {
        if (next.localUrl) URL.revokeObjectURL(next.localUrl);
        if (next.artworkUrl) URL.revokeObjectURL(next.artworkUrl);
        return;
      }
      const rate = audio.playbackRate, volume = audio.volume, muted = audio.muted;
      if (engine) { await engine.stop(); await engine.detach(); engine = null; }
      if (disposed) {
        if(next.localUrl) URL.revokeObjectURL(next.localUrl);
        if(next.artworkUrl) URL.revokeObjectURL(next.artworkUrl);
        return;
      }
      if (localUrl) URL.revokeObjectURL(localUrl);
      if (artworkUrl) URL.revokeObjectURL(artworkUrl);
      ({localUrl, artworkUrl, result} = next);
      updateTrackDisplay(row);
      if (isAndroid() && !localUrl) {
        engine = await nativeAudio(audio);
        if (!engine) throw Error("Android audio service unavailable");
        await engine.load({url: result.url, title, videoId:id, callable:"getChurchAudioArchive", accountUid:result.visibility === "members" ? globalThis.LightCityMembers?.user?.uid : undefined, expiresAt:result.expiresAt});
      } else {
        audio.src = result.url;
      }
      audio.playbackRate = rate;
      audio.volume = volume;
      audio.muted = muted;
      const starting = audio.play();
      onTrackChange(id, title);
      await starting;
    } finally { changingTrack = false; }
  };
  const updateTrackDisplay = row => {
      id = row.id;
      title = row.title;
      lastWrite = 0;
      lastPosition = -1;
      resetPlayCount?.();
      heading.textContent = title;
      const identity = panel.querySelector(".lc-song-player-copy");
      identity.querySelector("h2").textContent = title;
      identity.querySelector("p").textContent = result.author || "LightCity";
      identity.querySelector(".lc-offline-indicator")?.remove();
      if (localUrl) {
        const badge = document.createElement("p");
        badge.className = "lc-offline-indicator";
        badge.textContent = "✓ Downloaded · Available offline";
        identity.append(badge);
      }
      void import("./offline-library.mjs?v=6").then(module => module.showDownloadState("song:" + row.id, null, identity)).catch(() => {});
      const art = panel.querySelector(".lc-audio-cover");
      art.style.backgroundImage = "";
      art.classList.remove("lc-song-artwork");
      try {
        const image = new URL(result.artworkUrl);
        if (artworkUrl || (image.protocol === "https:" && /^[a-f0-9]{32}\.r2\.cloudflarestorage\.com$/.test(image.hostname))) {
          art.style.backgroundImage = `url("${image.href}")`;
          art.classList.add("lc-song-artwork");
        }
      } catch {}
      const download = panel.querySelector(".lc-audio-download");
      if (download) download.hidden = result.visibility === "members";
      document.defaultView.dispatchEvent(new Event("lightcity-downloads-changed"));
  };
  const useNativeQueue = async () => {
    const {downloads} = await import("./offline-library.mjs?v=6");
    const rows = (await downloads()).filter(row => row.kind === "Song" && row.blob)
      .map(row => ({...row, id:row.key.slice(5)}));
    const index = rows.findIndex(row => row.id === id);
    if (index < 0) throw Error("Downloaded song is unavailable");
    engine = await nativeAudio(audio);
    nativeQueue = true;
    try {
      await engine.loadOfflineQueue(rows, index, queueOptions(), nextId => {
        const row = rows.find(entry => entry.id === nextId);
        if (disposed || !row || nextId === id) return;
        URL.revokeObjectURL(localUrl);
        if (artworkUrl) URL.revokeObjectURL(artworkUrl);
        localUrl = URL.createObjectURL(row.blob);
        artworkUrl = row.artwork ? URL.createObjectURL(row.artwork) : null;
        result = {...result,id:nextId,url:localUrl,artworkUrl,author:row.author};
        updateTrackDisplay(row);
        onTrackChange(id,title);
      });
    } catch (error) {
      nativeQueue = false;
      await engine.detach();
      engine = null;
      throw error;
    }
  };
  try {
    release = mountControls(audio, {
      title,
      ...(isSong ? {offlineSaved:!!localUrl, checkOfflineSaved:()=>import("./offline-library.mjs?v=6").then(module=>module.getDownload("song:"+id)), downloadOffline:async()=>{
        if (result.visibility === "members") throw Error("Members-only songs are available for streaming.");
        const module=await import("./offline-library.mjs?v=6");
        if(!await module.getDownload("song:"+id))await module.downloadSong({id,title});
        await useDownloadedAudio();
        const identity=panel.querySelector(".lc-song-player-copy");
        if(identity&&!identity.querySelector(".lc-offline-indicator")){
          const badge=document.createElement("p");badge.className="lc-offline-indicator";badge.textContent="✓ Downloaded · Available offline";identity.append(badge);
        }
      }} : {}),
      downloadAudio: result.visibility === "members" ? undefined : () => localUrl ? Promise.resolve({url:localUrl,title}) : request({ id, download: true }),
      previousTrack, nextTrack,
    });
    if (result.collection === "songs") {panel.classList.add("lc-song-player");try {const imageUrl=new URL(result.artworkUrl);if(artworkUrl || (imageUrl.protocol==='https:'&&/^[a-f0-9]{32}\.r2\.cloudflarestorage\.com$/.test(imageUrl.hostname))){const art=panel.querySelector('.lc-audio-cover');if(art){art.style.backgroundImage=`url("${imageUrl.href}")`;art.classList.add('lc-song-artwork');}}}catch{}}
    if (songControls) {
      const download = panel.querySelector(".lc-audio-download");
      if (download) download.hidden = result.visibility === "members";
      const art = panel.querySelector(".lc-audio-cover"), controls = panel.querySelector(".lc-audio-controls"), identity = document.createElement("div"), text = document.createElement("div"), songTitle = document.createElement("h2"), artist = document.createElement("p");
      identity.className = "lc-song-player-identity"; text.className = "lc-song-player-copy"; songTitle.textContent = title; artist.textContent = result.author || "LightCity"; text.append(songTitle, artist);
      if (localUrl) {
        const badge = document.createElement("p");
        badge.className = "lc-offline-indicator";
        badge.textContent = "✓ Downloaded · Available offline";
        text.append(badge);
      }
      identity.append(text);
      const watchMenu = document.querySelector(".lc-v2-watch-title-row .watch-menu");
      if (watchMenu && watchMenu.parentNode) { const originalParent = watchMenu.parentNode; identity.append(watchMenu); restoreWatchMenu = () => { if(originalParent.isConnected) originalParent.append(watchMenu); }; }
      if (controls) panel.insertBefore(identity, controls); else panel.append(identity);
      (panel.querySelector(".lc-audio-controls-utility") || panel).append(songControls);
      void import("./offline-library.mjs?v=6").then(module => module.showDownloadState("song:" + id, null, text)).catch(() => {});
    }
    audio.addEventListener("loadedmetadata", restore, { once: true });
    audio.addEventListener("timeupdate", remember);
    audio.addEventListener("pause", remember);
    if (isSong) document.addEventListener("visibilitychange", remember);
    audio.addEventListener("play", onPlaybackChange);
    audio.addEventListener("pause", onPlaybackChange);
    audio.addEventListener("play", mediaPlay);
    audio.addEventListener("pause", mediaPause);
    if (isAndroid() && isSong && localUrl) {
      try { await useNativeQueue(); }
      catch (error) { console.warn("Android offline queue:", error?.message);
        audio.src = result.url;
        audio.load();
      }
    } else if (isAndroid() && !localUrl) {
      engine = await nativeAudio(audio);
      if (!engine) throw Error("Android audio service unavailable");
      await engine.load({
        url: result.url,
        title,
        videoId: id,
        callable: "getChurchAudioArchive",
        accountUid: result.visibility === "members" ? globalThis.LightCityMembers?.user?.uid : undefined,
        expiresAt: result.expiresAt,
      });
      restore();
    } else {
      audio.src = result.url;
      audio.load();
    }
    try {
      await audio.play();
    } catch (error) {
      if (error?.name !== "NotAllowedError") throw error;
    }
    listenForDownload();
    return {
      isPlaying: () => !audio.paused,
      toggle: async () => {
        if (audio.paused) await audio.play();
        else audio.pause();
      },
      seek: (seconds) => {
        audio.currentTime = seconds;
      },
      switchTo: async (mode) => {
        if (mode !== "audio") throw Error("This recording has no video");
      },
      dispose(options = {}) {
        if (disposed) return;
        disposed = true;
        stopListeningForDownload();
        remember();
        if(countPlay)audio.removeEventListener("timeupdate",countPlay);
        restoreWatchMenu();
        songControls?._cleanup?.();
        if (onEnded) audio.removeEventListener("ended", onEnded);
        audio.removeEventListener("timeupdate", remember);
        audio.removeEventListener("pause", remember);
        if (isSong) document.removeEventListener("visibilitychange", remember);
        audio.removeEventListener("play", onPlaybackChange);
        audio.removeEventListener("pause", onPlaybackChange);
        audio.removeEventListener("play", mediaPlay);
        audio.removeEventListener("pause", mediaPause);
        audio.pause();
        if (webSession)
          try {
            webSession.metadata = null;
            webSession.playbackState = "none";
          } catch {}
        release();
        viewport.remove();
        if(localUrl) URL.revokeObjectURL(localUrl);
        if(artworkUrl) URL.revokeObjectURL(artworkUrl);
        if (engine && options.stopNative)
          void engine
            .restore()
            .then((state) => {
              if (state.videoId === id && options.shouldStop?.())
                return engine.stop();
            })
            .catch(() => {}).finally(() => engine.dispose());
        else if (engine) void engine.dispose();
      },
    };
  } catch (error) {
    stopListeningForDownload();
    restoreWatchMenu();
    songControls?._cleanup?.();
    audio.pause();
    release();
    viewport.remove();
    if(localUrl) URL.revokeObjectURL(localUrl);
    if(artworkUrl) URL.revokeObjectURL(artworkUrl);
    throw error;
  }
}
