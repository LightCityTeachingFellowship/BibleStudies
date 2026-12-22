// Browser pages keep their existing playback and sign-in paths.
function shellBridge() {
  try {
    if (
      globalThis.parent === globalThis ||
      globalThis.parent.location.origin !== location.origin ||
      globalThis.frameElement?.parentElement?.id !== "lightcity-pages"
    )
      return null;
    return globalThis.parent.LightCityNavigationShell || null;
  } catch {
    return null;
  }
}
export const isAndroidApp = () =>
  !!(
    shellBridge()?.isAndroid ||
    (globalThis.androidBridge && globalThis.Capacitor?.nativePromise)
  );
let runtime;
async function plugins() {
  const shell = shellBridge();
  if (shell?.isAndroid) return shell.plugins();
  if (!isAndroidApp()) return null;
  return (runtime ??= import("./native/capacitor-core.mjs").then(
    ({ registerPlugin }) => ({
      audio: registerPlugin("LightCityAudio"),
      auth: registerPlugin("FirebaseAuthentication"),
      screen: registerPlugin("LightCitySystemBars"),
    }),
  ));
}
export async function signInWithGoogleFallback(auth) {
  try {
    return await auth.signInWithGoogle();
  } catch (error) {
    const detail = String(error?.message || error || "");
    if (
      !/credential\s*manager/i.test(detail) ||
      !/unsupported|not supported|does(?:n['’]t| not) support|unavailable/i.test(
        detail,
      )
    )
      throw error;
    return auth.signInWithGoogle({ useCredentialManager: false });
  }
}
export async function nativeGoogleCredential() {
  const p = await plugins();
  if (!p) return null;
  const result = await signInWithGoogleFallback(p.auth);
  if (!result.credential?.idToken)
    throw Error("Google sign-in did not return an account. Please try again.");
  return result.credential;
}
export async function nativeSignOut() {
  const p = await plugins();
  if (p) {
    await p.audio.stop();
    await p.auth.signOut();
  }
}
const engines = new WeakMap();
export async function nativeAudio(audio) {
  if (!isAndroidApp()) return null;
  if (!engines.has(audio))
    engines.set(
      audio,
      (async () => {
        const [p, { connectNativeAudio }] = await Promise.all([
          plugins(),
          import("./native/audio-element.mjs?v=offline-playback-1"),
        ]);
        const engine = await connectNativeAudio(audio, p.audio);
        const detach = engine.detach;
        engine.detach = async () => { await detach(); engines.delete(audio); };
        return engine;
      })(),
    );
  return engines.get(audio);
}
export async function restoreNativeAudio(audio, videoId) {
  const engine = await nativeAudio(audio);
  if (!engine) return null;
  const state = await engine.restore();
  return state.videoId === videoId && !state.ended ? state : null;
}
export async function loadNativeAudio(
  audio,
  result,
  { videoId, title, live = false } = {},
) {
  const engine = await nativeAudio(audio);
  if (!engine) return false;
  await engine.load({
    url: result.url,
    title: result.title || title,
    videoId,
    live,
    callable: live ? "getChurchLiveAudio" : "getChurchAudio",
    expiresAt: result.expiresAt,
    accountUid: globalThis.LightCityMembers?.user?.uid || "",
    artwork: "https://i.ytimg.com/vi/" + videoId + "/hqdefault.jpg",
  });
  audio.setAttribute("src", result.url);
  if (audio.readyState < 1)
    await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () =>
          finish(
            Error("Android audio could not load. Please try Listen again."),
          ),
        20000,
      );
      const loaded = () => finish(),
        failed = () => finish(Error("Android audio connection interrupted."));
      function finish(error) {
        clearTimeout(timer);
        audio.removeEventListener("loadedmetadata", loaded);
        audio.removeEventListener("nativeerror", failed);
        error ? reject(error) : resolve();
      }
      audio.addEventListener("loadedmetadata", loaded, { once: true });
      audio.addEventListener("nativeerror", failed, { once: true });
    });
  return true;
}

export async function clearPausedNativeAudio(videoId) {
  const p = await plugins();
  if (!p) return false;
  try {
    return !!(await p.audio.clearPaused({ videoId })).cleared;
  } catch {
    return false;
  }
}

// Only the Android shell implements this method; older app versions ignore it.
export async function setNativeVideoScreenAwake(awake) {
  try {
    const p = await plugins();
    if (p?.screen) await p.screen.setScreenAwake({ awake });
  } catch {}
}
