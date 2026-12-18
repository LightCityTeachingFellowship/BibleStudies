export function mountAudioControls(
  audio,
  { videoId, title, live = false, downloadAudio, downloadOffline, offlineSaved, checkOfflineSaved, previousTrack, nextTrack } = {},
) {
  const make = (tag, text) => {
      const n = document.createElement(tag);
      if (text) n.textContent = text;
      return n;
    },
    box = make("div"),
    actions = make("div"),
    play = make("button", "Play"),
    back = make("button", "−15"),
    forward = make("button", "+15"),
    mute = make("button", "Mute"),
    time = make("div"),
    elapsed = make("span"),
    total = make("span"),
    range = make("input"),
    status = make("span");
  box.className = "lc-audio-controls";
  actions.className = "lc-audio-controls-actions";
  time.className = "lc-audio-controls-time";
  time.append(elapsed, total);
  range.type = "range";
  range.min = "0";
  range.max = "1";
  range.step = "0.1";
  range.value = "0";
  range.setAttribute("aria-label", "Audio playback position");
  back.setAttribute("aria-label", "Back 15 seconds");
  forward.setAttribute("aria-label", "Forward 15 seconds");
  status.setAttribute("role", "status");
  for (const b of [back, play, forward, mute]) b.type = "button";
  actions.append(back, play, forward);
  const utility = make("div"),
    volume = make("input");
  utility.className = "lc-audio-controls-utility";
  volume.type = "range";
  volume.min = "0";
  volume.max = "1";
  volume.step = "0.01";
  volume.setAttribute("aria-label", "Audio volume");
  volume.oninput = () => {
    audio.volume = Number(volume.value);
    audio.muted = audio.volume === 0;
  };
  const volumeToggle = make("button"),
    volumePanel = make("div");
  volumeToggle.type = "button";
  volumeToggle.className = "lc-audio-volume-toggle";
  volumeToggle.setAttribute("aria-label", "Volume controls");
  volumeToggle.setAttribute("aria-expanded", "false");
  volumeToggle.title = "Volume controls";
  volumePanel.className = "lc-audio-volume-panel";
  volumePanel.hidden = true;
  volumePanel.append(mute, volume);
  utility.append(volumeToggle, volumePanel);
  const closeVolume = () => {
    volumePanel.hidden = true;
    volumeToggle.setAttribute("aria-expanded", "false");
  };
  volumeToggle.onclick = () => {
    volumePanel.hidden = !volumePanel.hidden;
    volumeToggle.setAttribute("aria-expanded", String(!volumePanel.hidden));
  };
  const outsideVolume = (e) => {
    if (!utility.contains(e.target)) closeVolume();
  };
  const escapeVolume = (e) => {
    if (e.key === "Escape" && !volumePanel.hidden) {
      closeVolume();
      volumeToggle.focus();
    }
  };
  document.addEventListener?.("pointerdown", outsideVolume);
  box.addEventListener("keydown", escapeVolume);
  if (/^[\w-]{11}$/.test(videoId || ""))
    audio.parentElement.style.setProperty(
      "--lc-audio-art",
      `url("https://i.ytimg.com/vi/${videoId}/hqdefault.jpg")`,
    );
  audio.parentElement.classList.add("lc-audio-artwork");
  const artwork = make("div");
  artwork.className = "lc-audio-cover";
  artwork.setAttribute("aria-hidden", "true");
  artwork.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M9 18V5l12-2v13M9 8l12-2"/><ellipse cx="6" cy="18" rx="3" ry="2.5"/><ellipse cx="18" cy="16" rx="3" ry="2.5"/></svg>';
  audio.parentElement.appendChild(artwork);
  const icons = {
    play: '<path d="M8 4.5v15l12-7.5z" fill="currentColor" stroke="none"/>',
    pause: '<path d="M8 5v14M16 5v14" stroke-width="3"/>',
    back: '<path d="M4 7v-4M4 7h4M4.5 7.1A8.5 8.5 0 1 1 4 14"/><text x="12" y="15.2" text-anchor="middle" font-size="7" font-family="system-ui,sans-serif" font-weight="700" fill="currentColor" stroke="none">15</text>',
    forward:
      '<path d="M20 7v-4M20 7h-4M19.5 7.1A8.5 8.5 0 1 0 20 14"/><text x="12" y="15.2" text-anchor="middle" font-size="7" font-family="system-ui,sans-serif" font-weight="700" fill="currentColor" stroke="none">15</text>',
    previous: '<path d="M6 5v14M19 5 8 12l11 7z"/>',
    next: '<path d="M18 5v14M5 5l11 7-11 7z"/>',
    sound:
      '<path d="M4 10v4h3l4 3V7l-4 3H4zM15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12"/>',
    muted: '<path d="M4 10v4h3l4 3V7l-4 3H4zM15 9l5 6m0-6-5 6"/>',
  };
  const icon = (button, name) => {
    button.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      icons[name] +
      "</svg>";
  };
  icon(back, previousTrack ? "previous" : "back");
  icon(forward, nextTrack ? "next" : "forward");
  if(previousTrack)back.setAttribute("aria-label","Previous song");
  if(nextTrack)forward.setAttribute("aria-label","Next song");
  play.className = "lc-audio-play";
  back.title = previousTrack ? "Previous song" : "Back 15 seconds";
  forward.title = nextTrack ? "Next song" : "Forward 15 seconds";
  let stopDownloadUpdates=()=>{};
  if ((videoId || downloadAudio || downloadOffline) && !live) {
    const download = make("button");
    download.type = "button";
    download.className = "lc-audio-download";
    download.setAttribute("aria-label", "Download audio");
    download.title = "Download audio";
    download.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="M12 3v11m-4-4 4 4 4-4M5 16v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3"/></svg>';
    if(downloadOffline){
      const update=()=>{download.setAttribute("aria-label",offlineSaved?"Downloaded for offline":"Download for offline listening");download.title=download.getAttribute("aria-label");download.setAttribute("aria-pressed",String(!!offlineSaved));};
      download.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 6v9m-4-4 4 4 4-4"/></svg>';
      update();
      if(checkOfflineSaved){
        const sync=()=>Promise.resolve(checkOfflineSaved()).then(saved=>{offlineSaved=!!saved;update()}).catch(()=>{});
        window.addEventListener("lightcity-downloads-changed",sync);
        stopDownloadUpdates=()=>window.removeEventListener("lightcity-downloads-changed",sync);
      }
      download.onclick=async()=>{if(offlineSaved)return;download.disabled=true;status.textContent="Downloading…";try{await downloadOffline();offlineSaved=true;update();status.textContent="Downloaded for offline";}catch(error){status.textContent=error.message||"Download failed."}finally{download.disabled=false}};
      utility.append(download);
    } else {
    download.onclick = async () => {
      download.disabled = true;
      status.textContent = "Preparing download…";
      try {
        const result = await (downloadAudio
          ? downloadAudio()
          : globalThis.LightCityMembers.getAudio(videoId, false, true));
        const link = make("a");
        link.href = result.url;
        link.download =
          (result.title || title || "LightCity audio") +
          (downloadAudio ? ".mp3" : ".m4a");
        document.body.append(link);
        link.click();
        link.remove();
        status.textContent = "Download ready.";
      } catch {
        status.textContent = "Download could not start. Please retry.";
      } finally {
        download.disabled = false;
      }
    };
    utility.append(download);
    }
  }
  box.append(range, time, actions, utility, status);
  audio.after(box);
  audio.controls = false;
  audio.hidden = true;
  const stamp = (value) => {
    const s = Math.max(0, Math.floor(value || 0));
    return (
      (s >= 3600 ? Math.floor(s / 3600) + ":" : "") +
      String(Math.floor(s / 60) % 60).padStart(s >= 3600 ? 2 : 1, "0") +
      ":" +
      String(s % 60).padStart(2, "0")
    );
  };
  let dragging = false;
  const bounds = () =>
    Number.isFinite(audio.duration) && audio.duration > 0
      ? [0, audio.duration]
      : audio.seekable?.length
        ? [
            audio.seekable.start(0),
            audio.seekable.end(audio.seekable.length - 1),
          ]
        : [0, 0];
  function render() {
    const [start, end] = bounds();
    icon(mute, audio.muted ? "muted" : "sound");
    icon(volumeToggle, audio.muted ? "muted" : "sound");
    volume.value = String(audio.muted ? 0 : audio.volume);
    mute.setAttribute(
      "aria-label",
      audio.muted ? "Unmute audio" : "Mute audio",
    );
    icon(play, audio.paused ? "play" : "pause");
    play.setAttribute(
      "aria-label",
      audio.paused ? "Play audio" : "Pause audio",
    );
    elapsed.textContent = stamp(audio.currentTime);
    total.textContent = Number.isFinite(audio.duration)
      ? stamp(audio.duration)
      : end
        ? "Live"
        : "0:00";
    range.disabled = end <= start;
    range.min = String(start);
    range.max = String(Math.max(start + 0.1, end));
    if (!dragging)
      range.value = String(
        Math.max(start, Math.min(end, audio.currentTime || 0)),
      );
    range.setAttribute("aria-valuetext", stamp(Number(range.value)));
    range.style.setProperty(
      "--lc-progress",
      ((Number(range.value) - start) / Math.max(0.1, end - start)) * 100 + "%",
    );
  }
  const seek = (value) => {
    const [start, end] = bounds();
    if (end > start)
      audio.currentTime = Math.max(start, Math.min(end - 0.01, value));
  };
  play.onclick = async () => {
    status.textContent = "";
    if (!audio.paused) {
      audio.pause();
      return;
    }
    try {
      await audio.play();
    } catch {
      status.textContent = "Playback could not start. Please retry.";
    }
  };
  mute.onclick = () => {
    audio.muted = !audio.muted;
    render();
  };
  back.onclick = () => previousTrack ? previousTrack() : seek(audio.currentTime - 15);
  forward.onclick = () => nextTrack ? nextTrack() : seek(audio.currentTime + 15);
  range.oninput = () => {
    const [start, end] = bounds();
    dragging = true;
    range.setAttribute("aria-valuetext", stamp(Number(range.value)));
    range.style.setProperty(
      "--lc-progress",
      ((Number(range.value) - start) / Math.max(0.1, end - start)) * 100 + "%",
    );
  };
  range.onchange = () => {
    seek(Number(range.value));
    dragging = false;
    render();
  };
  range.onblur = () => {
    dragging = false;
    render();
  };
  const events = [
    "timeupdate",
    "durationchange",
    "loadedmetadata",
    "progress",
    "play",
    "pause",
    "ended",
    "emptied",
    "volumechange",
  ];
  events.forEach((e) => audio.addEventListener(e, render));
  render();
  return () => {
    stopDownloadUpdates();
    document.removeEventListener?.("pointerdown", outsideVolume);
    box.removeEventListener("keydown", escapeVolume);
    events.forEach((e) => audio.removeEventListener(e, render));
    box.remove();
    artwork.remove();
    audio.parentElement.classList.remove("lc-audio-artwork");
    audio.parentElement.style.removeProperty("--lc-audio-art");
    audio.hidden = false;
    audio.controls = true;
  };
}
