(() => {
  "use strict";
  async function start() {
    if (!document.getElementById("audio-pilot-page")) return;
    const el = (id) => document.getElementById(id);
    const player = el("pilot-audio"),
      status = el("audio-status"),
      panel = el("audio-player-panel");
    const list = el("audio-recordings"),
      retry = el("audio-retry"),
      speed = el("audio-speed");
    let generation = 0,
      selection = 0,
      current = null,
      expiresAt = 0,
      lastSaved = 0;
    const requestedId = new URL(
      globalThis.location?.href || "https://example.invalid/",
    ).searchParams.get("v");
    let requestedApplied = false;
    let inlinePlayer;
    let diagnosing = 0;
    async function playbackFailure(ticket) {
      if (ticket !== selection || !current) return;
      retry.hidden = false;
      status.textContent =
        "The audio file could not be loaded. Checking the storage connection…";
      if (diagnosing === ticket) return;
      diagnosing = ticket;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        // Read only one byte. Never display or persist the signed URL or response body.
        const response = await fetch(player.src, {
          headers: { Range: "bytes=0-0" },
          signal: controller.signal,
          credentials: "omit",
        });
        let detail = "";
        if (!response.ok) {
          const reader = response.body?.getReader();
          if (reader) {
            const chunk = await reader.read();
            const code = new TextDecoder()
              .decode(chunk.value?.slice(0, 4096))
              .match(/<Code>([A-Za-z0-9]+)<\/Code>/)?.[1];
            await reader.cancel();
            if (code) detail = ", " + code;
          }
        } else await response.body?.cancel();
        if (ticket !== selection) return;
        status.textContent = response.ok
          ? "Storage is reachable, but the browser could not play the audio. Please report this message so we can check the file and format."
          : "Storage rejected the audio request (HTTP " +
            response.status +
            detail +
            "). Please report this message so we can correct the connection.";
      } catch {
        if (ticket !== selection) return;
        status.textContent =
          "The browser could not read the storage response. Checking from the server…";
        try {
          const { diagnostic } = await window.LightCityMembers.getAudio(
            current.videoId,
            true,
          );
          if (ticket !== selection) return;
          if (!diagnostic || typeof diagnostic.ok !== "boolean")
            throw Error("Diagnostic unavailable");
          const code = /^[A-Za-z0-9]{1,80}$/.test(diagnostic.code)
            ? diagnostic.code
            : "";
          const credentials = /^[A-Za-z0-9]{1,80}$/.test(diagnostic.credentials)
            ? " Direct credential check: " + diagnostic.credentials + "."
            : "";
          status.textContent = diagnostic.ok
            ? "The server can read the audio, but the browser cannot. Please check the bucket CORS policy and any browser or network blocking."
            : "Audio storage check: HTTP " +
              Number(diagnostic.status || 0) +
              (code ? " (" + code + ")" : "") +
              "." +
              credentials +
              " Please report this message.";
        } catch {
          if (ticket === selection)
            status.textContent =
              "The storage check could not finish. Please confirm the latest getChurchAudio function is deployed, then retry.";
        }
      } finally {
        clearTimeout(timeout);
        if (diagnosing === ticket) diagnosing = 0;
      }
    }
    const stored = (id) => {
      try {
        return (
          JSON.parse(localStorage.getItem("lc-audio-progress:" + id)) || {}
        );
      } catch {
        return {};
      }
    };
    function save() {
      if (!current || !Number.isFinite(player.currentTime)) return;
      try {
        localStorage.setItem(
          "lc-audio-progress:" + current.videoId,
          JSON.stringify({
            seconds: player.currentTime,
            rate: player.playbackRate,
          }),
        );
      } catch {}
    }
    function position() {
      try {
        if (
          navigator.mediaSession &&
          Number.isFinite(player.duration) &&
          player.duration > 0
        )
          navigator.mediaSession.setPositionState({
            duration: player.duration,
            playbackRate: player.playbackRate,
            position: Math.min(player.currentTime, player.duration),
          });
      } catch {}
    }
    function clear() {
      save();
      ++selection;
      current = null;
      expiresAt = 0;
      inlinePlayer?.dispose();
      inlinePlayer = null;
      player.pause();
      player.removeAttribute("src");
      player.load();
      list.replaceChildren();
      panel.hidden = true;
      retry.hidden = true;
      el("audio-now-playing").textContent = "Choose a recording below";
      const watchLink = el("audio-watch");
      if (watchLink) {
        watchLink.hidden = true;
        watchLink.removeAttribute("href");
        watchLink.onclick = null;
      }
      if (navigator.mediaSession) {
        navigator.mediaSession.metadata = null;
        navigator.mediaSession.playbackState = "none";
      }
    }
    async function choose(recording, resume) {
      save();
      const ticket = ++selection,
        access = generation;
      inlinePlayer?.dispose();
      inlinePlayer = null;
      player.pause();
      player.removeAttribute("src");
      player.load();
      current = recording;
      retry.hidden = true;
      status.textContent = "Preparing your audio…";
      const progress = stored(recording.videoId);
      try {
        const result = await window.LightCityMembers.getAudio(
          recording.videoId,
        );
        if (ticket !== selection || access !== generation) return;
        const url = new URL(result.url);
        if (
          url.protocol !== "https:" ||
          !/^[a-f0-9]{32}\.r2\.cloudflarestorage\.com$/.test(url.hostname) ||
          result.videoId !== recording.videoId ||
          !(result.expiresAt > Date.now())
        )
          throw Error("Invalid playback link");
        expiresAt = result.expiresAt;
        el("audio-now-playing").textContent = recording.title;
        const watchLink = el("audio-watch");
        if (watchLink?.dataset.watchBase) {
          const watchUrl = new URL(watchLink.dataset.watchBase, location.href);
          watchUrl.searchParams.set("v", recording.videoId);
          watchLink.href = watchUrl.href;
          watchLink.hidden = false;
          watchLink.textContent = "Watch this recording instead →";
        }
        for (const button of list.children)
          button.setAttribute(
            "aria-pressed",
            String(button.dataset.videoId === recording.videoId),
          );
        player.onloadedmetadata = () => {
          if (ticket !== selection) return;
          const seconds = resume ?? progress.seconds;
          if (
            Number.isFinite(seconds) &&
            seconds > 0 &&
            seconds < player.duration - 10
          )
            player.currentTime = seconds;
          const rate = Number(progress.rate || speed.value);
          player.playbackRate = [0.5, 0.75, 1, 1.25, 1.5, 2].includes(rate)
            ? rate
            : 1;
          speed.value = String(player.playbackRate);
          position();
        };
        player.src = url.href;
        const inlineViewport = el("audio-mode-viewport");
        if (inlineViewport && globalThis.LightCityMedia) {
          inlinePlayer = globalThis.LightCityMedia.mount({
            viewport: inlineViewport,
            videoId: recording.videoId,
            title: recording.title,
            audio: player,
            expiresAt,
            onState: (mode, text) => {
              if (watchLink)
                watchLink.textContent =
                  mode === "video"
                    ? "Listen to this recording instead →"
                    : "Watch this recording instead →";
              status.textContent =
                text ||
                (mode === "video"
                  ? "Video mode. Switch back to Listen at any time."
                  : "Audio mode. You can switch apps or lock your screen.");
            },
          });
          if (watchLink)
            watchLink.onclick = (event) => {
              event.preventDefault();
              void inlinePlayer.switchTo(
                inlinePlayer.mode === "audio" ? "video" : "audio",
              );
            };
        }
        if (navigator.mediaSession && window.MediaMetadata)
          navigator.mediaSession.metadata = new MediaMetadata({
            title: recording.title,
            artist: "LightCity Teaching Fellowship",
          });
        status.textContent =
          "Ready to listen. You can switch apps or lock your screen.";
        try {
          await player.play();
        } catch (error) {
          if (ticket !== selection) return;
          if (error.name === "NotAllowedError" && !player.error)
            status.textContent =
              "Your audio is ready. Tap Play on the player to begin.";
          else if (error.name !== "AbortError") void playbackFailure(ticket);
        }
      } catch {
        if (ticket !== selection || access !== generation) return;
        status.textContent =
          "Audio could not be loaded. Check your connection, then retry. If this continues, the storage connection may need checking.";
        retry.hidden = false;
      }
    }
    async function refresh() {
      const access = ++generation;
      const approved = Array.isArray(window.LightCityMembers?.library);
      clear();
      status.textContent = "Loading your audio library…";
      try {
        const result = await window.LightCityMembers.getAudio();
        if (access !== generation) return;
        if (!Array.isArray(result.recordings)) throw Error("Missing library");
        for (const recording of result.recordings) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "lc-audio-recording";
          button.dataset.videoId = recording.videoId;
          button.textContent = recording.title;
          button.setAttribute("aria-pressed", "false");
          button.addEventListener("click", () => void choose(recording));
          list.append(button);
        }
        panel.hidden = result.recordings.length === 0;
        status.textContent = result.recordings.length
          ? "Choose a recording to start listening."
          : approved
            ? "No audio recordings are available yet."
            : "Public audio recordings are being prepared.";
        if (requestedId && !requestedApplied) {
          const requested = result.recordings.find(
            (item) => item.videoId === requestedId,
          );
          if (requested) {
            requestedApplied = true;
            void choose(requested);
          } else
            status.textContent = approved
              ? "Audio is not available for that recording. Choose another recording below."
              : "That recording is not available in the public audio library. Choose a public recording below.";
        }
      } catch {
        if (access === generation)
          status.textContent =
            "The audio library could not be loaded. Please check your connection and reload the page.";
      }
    }
    retry.addEventListener("click", () => {
      if (current)
        void choose(
          current,
          player.currentTime || stored(current.videoId).seconds,
        );
    });
    speed.addEventListener("change", () => {
      player.playbackRate = Number(speed.value);
      save();
      position();
    });
    player.addEventListener("ratechange", () => {
      speed.value = String(player.playbackRate);
    });
    player.addEventListener("timeupdate", () => {
      position();
      if (Date.now() - lastSaved > 5000) {
        lastSaved = Date.now();
        save();
      }
    });
    player.addEventListener("pause", () => {
      save();
      if (navigator.mediaSession)
        navigator.mediaSession.playbackState = "paused";
    });
    player.addEventListener("play", () => {
      if (current && expiresAt && expiresAt <= Date.now()) {
        const seconds = player.currentTime;
        player.pause();
        void choose(current, seconds);
        return;
      }
      if (navigator.mediaSession)
        navigator.mediaSession.playbackState = "playing";
      position();
    });
    player.addEventListener("error", () => {
      if (current && player.getAttribute("src"))
        void playbackFailure(selection);
    });
    window.addEventListener("pagehide", save);
    if (navigator.mediaSession) {
      const seek = (seconds) => {
        if (Number.isFinite(player.duration))
          player.currentTime = Math.max(0, Math.min(player.duration, seconds));
        position();
      };
      const actions = {
        play: () => {
          void player.play().catch(() => {});
        },
        pause: () => player.pause(),
        seekbackward: (event) =>
          seek(player.currentTime - (event.seekOffset || 15)),
        seekforward: (event) =>
          seek(player.currentTime + (event.seekOffset || 15)),
        seekto: (event) => seek(event.seekTime),
      };
      for (const [name, handler] of Object.entries(actions))
        try {
          navigator.mediaSession.setActionHandler(name, handler);
        } catch {}
    }
    try {
      if (navigator.audioSession) navigator.audioSession.type = "playback";
    } catch {}
    window.addEventListener("lightcity-members-changed", () => void refresh());
    await window.LightCityMembers?.ready;
    await refresh();
  }
  if (document.readyState !== "complete")
    document.addEventListener("DOMContentLoaded", () => void start(), {
      once: true,
    });
  else void start();
})();
