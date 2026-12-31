import {
  isAndroidApp,
  nativeGoogleCredential,
  nativeSignOut,
} from "./native-app.mjs?v=navigation-shell-1";
// Member identity is separate from anonymous device identity used by web push.
const settings = document.querySelector("script[data-lightcity-members]");
const api = (globalThis.LightCityMembers = {
  enabled: settings?.dataset.enabled === "true",
  library: null,
  publicLibrary: null,
  user: null,
  error: null,
  loading: settings?.dataset.enabled === "true",
});
let sdk,
  memberAuth,
  deviceAuth,
  functions,
  functionsReady,
  version = 0,
  mediaPrefetch = null;
const page = document.getElementById("member-page");
let invitation = "";
if (page) {
  try {
    const token = new URLSearchParams(location.hash.slice(1)).get("invite");
    if (/^[a-f0-9]{64}$/.test(token || "")) {
      sessionStorage.setItem("lc-member-invitation", token);
      history.replaceState(null, "", location.pathname + location.search);
    }
    invitation = sessionStorage.getItem("lc-member-invitation") || "";
  } catch {}
}
let busy = false,
  signup = false,
  notice = "";
// Restore the last approved library for the same signed-in account while the
// server rechecks access. Keep website and Android caches separate.
const memberCacheKey = isAndroidApp()
    ? "lc-android-member-library-v1"
    : "lc-web-member-library-v1",
  memberCacheAge = 7 * 24 * 60 * 60 * 1000;
function clearMemberCache() {
  try {
    localStorage.removeItem(memberCacheKey);
    void import("/v2/src/offline-library.mjs?v=6").then(module=>module.clearMemberDownloads()).catch(()=>{});
  } catch {}
}
function rememberMemberLibrary(user, videos) {
  if (!user?.uid) return;
  try {
    localStorage.setItem(
      memberCacheKey,
      JSON.stringify({ uid: user.uid, at: Date.now(), videos }),
    );
  } catch {}
}
function rememberedMemberLibrary(user) {
  if (!user?.uid) return null;
  try {
    const item = JSON.parse(localStorage.getItem(memberCacheKey) || "null");
    if (
      !item ||
      item.uid !== user.uid ||
      !Number.isFinite(item.at) ||
      item.at > Date.now() ||
      Date.now() - item.at > memberCacheAge ||
      !Array.isArray(item.videos) ||
      item.videos.some((v) => !/^[\w-]{11}$/.test(v?.id || ""))
    )
      return null;
    return item.videos;
  } catch {
    return null;
  }
}
const field = (id) => document.getElementById(id);
// The Watch mini-player keeps the verified Watch page alive while browsing in
// a same-origin frame. Reuse only its already-authorized in-memory library;
// never use a cached member list or pass authentication tokens through the URL.
let embeddedParent = null;
try {
  if (
    window.parent !== window &&
    window.parent.location.origin === location.origin &&
    (window.frameElement?.parentElement?.id === "watch-browse-panel" ||
      (window.frameElement?.parentElement?.id === "lightcity-pages" &&
        window.parent.LightCityNavigationShell))
  ) {
    embeddedParent = window.parent;
  }
} catch {
  /* A cross-origin frame never receives member data. */
}
function inheritVerifiedLibrary() {
  const parent = embeddedParent?.LightCityMembers;
  if (
    !parent ||
    parent.loading ||
    !parent.user ||
    parent.user.isAnonymous ||
    !Array.isArray(parent.library)
  )
    return false;
  api.user = parent.user;
  api.publicLibrary = parent.publicLibrary;
  publish(parent.library.slice());
  return true;
}
if (embeddedParent) {
  inheritVerifiedLibrary();
  embeddedParent.addEventListener("lightcity-members-changed", () => {
    if (
      !inheritVerifiedLibrary() &&
      !embeddedParent.LightCityMembers?.loading
    ) {
      api.user = null;
      publish(null);
    }
  });
}

function publish(videos) {
  api.loading = false;
  api.library = videos;
  const reveal = () => {
    if (api.loading) return;
    // Deferred page scripts must render the chosen audience before it is visible.
    window.dispatchEvent(
      new CustomEvent("lightcity-members-changed", {
        detail: { videos: api.library },
      }),
    );
    document.documentElement?.classList.remove(
      "lc-member-restoring",
      "lc-member-restore-slow",
    );
  };
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", reveal, { once: true });
  else reveal();
}
function renderPage() {
  if (!page) return;
  const signedIn = api.user && !api.user.isAnonymous;
  const verifiedAccess = Array.isArray(api.library);
  const verify =
    signedIn && api.error?.code === "functions/failed-precondition";
  field("member-account").hidden = !signedIn;
  field("member-email-display").textContent = signedIn ? api.user.email : "";
  const googleAccount =
    signedIn &&
    api.user.providerData?.some(
      (provider) => provider.providerId === "google.com",
    );
  field("member-form").hidden = verifiedAccess || verify || googleAccount;
  field("member-google-option").hidden = !!signedIn;
  field("member-google-form").hidden =
    !googleAccount || verifiedAccess || verify;
  field("member-verification").hidden = !verify;
  field("member-library-link").hidden = !verifiedAccess;
  field("member-code-row").hidden = !signup;
  field("member-code").required = signup;
  field("member-password").autocomplete = signup
    ? "new-password"
    : "current-password";
  field("member-submit").textContent = busy
    ? "Please wait…"
    : signup
      ? "Create account"
      : "Sign in";
  field("member-tab-signin").setAttribute("aria-pressed", String(!signup));
  field("member-tab-signup").setAttribute("aria-pressed", String(signup));
  page
    .querySelectorAll(".lc-member-card button,.lc-member-card input")
    .forEach((node) => {
      node.disabled = busy || !api.enabled;
    });
  // Account tabs are safe to preview even before the backend is activated.
  field("member-tab-signin").disabled = field("member-tab-signup").disabled =
    busy;
  field("member-status").textContent = !api.enabled
    ? "Member access is being prepared. Please check back soon."
    : notice ||
      api.error?.message ||
      (verifiedAccess
        ? "You have access to the full LightCity library."
        : "Sign in, or create an account using the code shared with the church.");
}
async function call(name, data = {}, options) {
  await functionsReady;
  return (await sdk.functions.httpsCallable(functions, name, options)(data))
    .data;
}
async function linkDevice() {
  if (!Array.isArray(api.library) || !deviceAuth.currentUser) return;
  await call("linkChurchDevice", {
    deviceToken: await deviceAuth.currentUser.getIdToken(),
  });
}
async function checkAccess({
  preserveOnTransient = false,
  onCached = () => {},
} = {}) {
  const current = ++version;
  api.user = memberAuth.currentUser;
  if (
    embeddedParent &&
    api.user &&
    api.user.uid !== embeddedParent.LightCityMembers?.user?.uid
  )
    publish(null);
  api.error = null;
  // Public metadata and member access load together, so a public lookup cannot delay member restoration.
  const publicRefresh = (async () => {
    try {
      const publicData = await call("getPublicVideoLibrary");
      if (current !== version) return;
      if (
        !Array.isArray(publicData.videos) ||
        publicData.videos.some(
          (v) => !/^[\w-]{11}$/.test(v.id) || v.visibility !== "public",
        )
      )
        throw Error("Invalid public library");
      api.publicLibrary = publicData.videos;
      const metadata = document.getElementById("lc-public-video-data");
      if (metadata)
        metadata.textContent = JSON.stringify(
          Object.fromEntries(publicData.videos.map((v) => [v.id, v.title])),
        );
      // A guest can render the bundled public library immediately. Refresh it when
      // the network response arrives without exposing any member-only content.
      if (
        !api.loading &&
        (!api.user || api.user.isAnonymous) &&
        current === version
      )
        window.dispatchEvent(
          new CustomEvent("lightcity-members-changed", {
            detail: { videos: api.library },
          }),
        );
    } catch {
      /* Bundled public cards remain available during connection failures. */
    }
  })();
  if (!api.user || api.user.isAnonymous) {
    if (current !== version) return;
    if (inheritVerifiedLibrary()) return;
    api.sharedVideos=[];
    publish(null);
    renderPage();
    return;
  }
  const cached = rememberedMemberLibrary(api.user);
  if (cached && !Array.isArray(api.library)) {
    publish(cached);
    onCached();
  }
  try {
    const shared = await call("getMySharedVideos", {}).catch(()=>({videos:[]}));
    if(current!==version)return;
    api.sharedVideos = shared.videos || [];
    if (invitation) {
      try {
        await call("redeemChurchInvitation", { invitation });
        sessionStorage.removeItem("lc-member-invitation");
        invitation = "";
        notice = "Welcome! Your church membership is ready.";
      } catch (error) {
        notice = error.message || "The invitation could not be accepted.";
      }
    }
    let timeout;
    const data = await Promise.race([
      call("getChurchLibrary"),
      new Promise((_, reject) => {
        timeout = setTimeout(() => {
          const error = Error("Member library took too long to load.");
          error.code = "functions/deadline-exceeded";
          reject(error);
        }, 15000);
      }),
    ]).finally(() => clearTimeout(timeout));
    if (current !== version) return;
    if (
      !Array.isArray(data.videos) ||
      data.videos.some((video) => !/^[\w-]{11}$/.test(video.id))
    )
      throw Error("The video library could not be loaded. Please try again.");
    const seen = new Set();
    const verified = data.videos.filter(
      (video) => !seen.has(video.id) && seen.add(video.id),
    );
    rememberMemberLibrary(api.user, verified);
    publish(verified);
    try {
      localStorage.setItem("lc-returning-member", "1");
    } catch {}
    void linkDevice().catch(() => {});
  } catch (error) {
    if (current !== version) return;
    const transient =
      /^(functions\/(unavailable|deadline-exceeded|internal|unknown)|auth\/network-request-failed)$/.test(
        error?.code || "",
      );
    const retain =
      (preserveOnTransient || !!cached) &&
      Array.isArray(api.library) &&
      transient;
    api.error = retain || error?.code === "functions/permission-denied" ? null : error;
    if (!retain) {
      clearMemberCache();
      publish(null);
    }
  }
  if (current === version) renderPage();
}
async function bootstrap() {
  if (!api.enabled) {
    api.loading = false;
    renderPage();
    return;
  }
  try {
    // Module and deferred classic scripts can finish loading in different orders.
    // Explicitly load the shared public config when it is not available yet.
    if (!globalThis.LIGHTCITY_PUSH?.firebase) {
      try {
        await import(new URL("../pwa-config.js", import.meta.url).href);
      } catch {
        throw Error(
          "Sign-in settings could not be loaded. Please reload the page and try again.",
        );
      }
    }
    const config = globalThis.LIGHTCITY_PUSH?.firebase;
    if (!config?.apiKey || !config?.projectId)
      throw Error(
        "Sign-in settings are unavailable. Please reload the page and try again.",
      );
    const root = "https://www.gstatic.com/firebasejs/10.14.1/";
    const fnModule = ["firebase-functions.js"].map(
      (file) => import(root + file),
    )[0];
    void fnModule.catch(() => {});
    const [app, auth] = await Promise.all(
      ["firebase-app.js", "firebase-auth.js"].map(
        (file) => import(root + file),
      ),
    );
    sdk = { app, auth, functions: null };
    const deviceApp =
      app.getApps().find((item) => item.name === "[DEFAULT]") ||
      app.initializeApp(config);
    const memberApp =
      app.getApps().find((item) => item.name === "lightcity-members") ||
      app.initializeApp(config, "lightcity-members");
    try {
      memberAuth =
        typeof auth.initializeAuth === "function"
          ? auth.initializeAuth(memberApp, {
              persistence: [
                auth.indexedDBLocalPersistence,
                auth.browserLocalPersistence,
              ],
              popupRedirectResolver: auth.browserPopupRedirectResolver,
            })
          : auth.getAuth(memberApp);
    } catch (error) {
      if (error.code !== "auth/already-initialized") throw error;
      memberAuth = auth.getAuth(memberApp);
    }
    deviceAuth = auth.getAuth(deviceApp);
    functionsReady = fnModule.then((fn) => {
      sdk.functions = fn;
      functions = fn.getFunctions(memberApp, "us-central1");
    });
    await new Promise((resolve) => {
      let initial = true;
      const startupTimer = setTimeout(() => {
        if (!initial) return;
        initial = false;
        if (!inheritVerifiedLibrary()) {
          api.error = Object.assign(Error("Account restoration timed out."), {
            code: "auth/restore-timeout",
          });
          publish(null);
        }
        resolve();
      }, 20000);
      auth.onAuthStateChanged(memberAuth, async () => {
        const selector =
          "#videotab-container, #watch-player, .home-featured[data-video-id]";
        const surface = document.querySelector(selector);
        if (initial && surface?.matches?.(selector)) {
          const user = memberAuth.currentUser,
            members = !!user && !user.isAnonymous;
          mediaPrefetch = { uid: user?.uid || null, members };
          for (const name of ["getChurchAudio", "getChurchLiveAudio"]) {
            const pending = call(name, { includeMembers: members });
            void pending.catch(() => {});
            mediaPrefetch[name] = pending;
          }
        }
        const finishInitial = () => {
          if (initial) {
            initial = false;
            clearTimeout(startupTimer);
            resolve();
          }
        };
        await checkAccess({
          preserveOnTransient: !!embeddedParent,
          onCached: finishInitial,
        });
        finishInitial();
      });
    });
    auth.onAuthStateChanged(deviceAuth, () => {
      void linkDevice().catch(() => {});
    });
  } catch (error) {
    api.error = error;
    publish(null);
    renderPage();
  }
}
api.removeStudioVideo = async (videoId, { pendingOnly = false } = {}) => {
  await api.ready;
  return call("removeChurchStudioVideo", {
    videoId,
    pendingOnly,
    accountUid: api.user?.uid,
  });
};
api.retryPublication = async (videoId) => {
  await api.ready;
  return call("retryChurchStudioPublication", {
    videoId,
    accountUid: api.user?.uid,
  });
};
api.learning = async (data) => {
  await api.ready;
  return call("getChurchLearning", { ...data, accountUid: api.user?.uid });
};
api.getVideoCaptions = async (videoId) => {
  await api.ready;
  return call("getVideoCaptions", { videoId });
};
api.manageClips = async (data) => {
  await api.ready;
  return call("manageChurchClips", { ...data, accountUid: api.user?.uid });
};
api.getClips = async () => {
  await api.ready;
  return call("getChurchClips", {});
};
api.manageVideoCaptions = async (data) => {
  await api.ready;
  return call("manageVideoCaptions", { ...data, accountUid: api.user?.uid });
};
api.learningAI = async (data) => {
  await api.ready;
  return call(
    "manageChurchLearningAI",
    { ...data, accountUid: api.user?.uid },
    data?.action === "suggestClips" ? { timeout: 240000 } : undefined,
  );
};
api.quizActivity = async (data) => {
  await api.ready;
  return call("manageMyChurchQuiz", { ...data, accountUid: api.user?.uid });
};
api.manageLearning = async (data) => {
  await api.ready;
  return call("manageChurchLearning", { ...data, accountUid: api.user?.uid });
};
api.quizLeaderboard = async (id) => {
  await api.ready;
  return call("getChurchQuizLeaderboard", { id, accountUid: api.user?.uid });
};
api.changeVideoPrivacy = async (data) => {
  await api.ready;
  return call("changeChurchVideoPrivacy", {
    ...data,
    accountUid: api.user?.uid,
  });
};
api.manageInvitations = async (data) => {
  await api.ready;
  return call("manageChurchInvitations", {
    ...data,
    accountUid: api.user?.uid,
  });
};
api.redeemSharedVideo = async (videoId, token) => {
  await api.ready;
  if(!api.user || api.user.isAnonymous)await api.signInForVideos();
  const result=await call("redeemSharedVideo",{videoId,token});
  api.sharedVideos=(await call("getMySharedVideos",{})).videos||[];
  if(Array.isArray(api.library))api.library=[...new Map([...api.library,...api.sharedVideos].map(row=>[row.id,row])).values()];
  window.dispatchEvent(new CustomEvent("lightcity-members-changed",{detail:{videos:api.library}}));
  return result;
};
api.getSharedVideo = async (videoId) => {
  await api.ready;
  return call("getSharedChurchVideo", { videoId });
};
api.ready = bootstrap();
let libraryPolling = false,
  lastLibraryPoll = Date.now();
async function refreshVideoCatalogue() {
  if (
    libraryPolling ||
    document.visibilityState === "hidden" ||
    window.frameElement?.hidden ||
    Date.now() - lastLibraryPoll < 30000
  )
    return;
  // Never rebuild the cards around an active video/audio player.
  if (
    document.querySelector(
      ".lc-audio-mode, lite-youtube.lyt-activated, #videotab-container iframe",
    )
  )
    return;
  libraryPolling = true;
  lastLibraryPoll = Date.now();
  try {
    await api.ready;
    if (!functions) return;
    const account = memberAuth.currentUser?.uid;
    const [publicData, privateData, sharedData] = await Promise.all([
      call("getPublicVideoLibrary"),
      Array.isArray(api.library)
        ? call("getChurchLibrary")
        : Promise.resolve(null),
      account && !memberAuth.currentUser?.isAnonymous ? call("getMySharedVideos",{}).catch(()=>null) : Promise.resolve(null),
    ]);
    if (
      account !== memberAuth.currentUser?.uid ||
      !Array.isArray(publicData.videos)
    )
      return;
    const changed =
      JSON.stringify(publicData.videos) !== JSON.stringify(api.publicLibrary) ||
      (privateData &&
        JSON.stringify(privateData.videos) !== JSON.stringify(api.library)) ||
      (sharedData && JSON.stringify(sharedData.videos)!==JSON.stringify(api.sharedVideos));
    if(sharedData)api.sharedVideos=sharedData.videos||[];
    api.publicLibrary = publicData.videos;
    const metadata = document.getElementById("lc-public-video-data");
    if (metadata)
      metadata.textContent = JSON.stringify(
        Object.fromEntries(publicData.videos.map((v) => [v.id, v.title])),
      );
    if (changed) publish(privateData?.videos || null);
  } catch {
  } finally {
    libraryPolling = false;
  }
}
setInterval(() => void refreshVideoCatalogue(), 30000);
document.addEventListener(
  "visibilitychange",
  () => void refreshVideoCatalogue(),
);
api.getAudioArchive = async data => { await api.ready; return call("getChurchAudioArchive", data); };
api.changeSongAccess = async data => { await api.ready; return call("getChurchAudioArchive", {...data, action:"change-access", accountUid:api.user?.uid}); };
api.getAudio = async (videoId, diagnose = false, download = false) => {
  await api.ready;
  if (!memberAuth || !functions)
    throw Error("Member sign-in is unavailable. Please reload the page.");
  if (
    videoId === undefined &&
    mediaPrefetch?.uid === (memberAuth.currentUser?.uid || null) &&
    mediaPrefetch.members === Array.isArray(api.library) &&
    mediaPrefetch.getChurchAudio
  ) {
    const pending = mediaPrefetch.getChurchAudio;
    delete mediaPrefetch.getChurchAudio;
    return pending;
  }
  return call(
    "getChurchAudio",
    videoId === undefined
      ? { includeMembers: Array.isArray(api.library) }
      : { videoId, diagnose, download },
  );
};
api.getLiveAudio = async (videoId) => {
  await api.ready;
  if (!memberAuth || !functions) throw Error("Live listening is unavailable.");
  if (
    videoId === undefined &&
    mediaPrefetch?.uid === (memberAuth.currentUser?.uid || null) &&
    mediaPrefetch.members === Array.isArray(api.library) &&
    mediaPrefetch.getChurchLiveAudio
  ) {
    const pending = mediaPrefetch.getChurchLiveAudio;
    delete mediaPrefetch.getChurchLiveAudio;
    return pending;
  }
  return call(
    "getChurchLiveAudio",
    videoId === undefined
      ? { includeMembers: Array.isArray(api.library) }
      : { videoId },
  );
};
api.signInForVideos = async () => {
  await api.ready;
  if (!memberAuth || !sdk) throw Error("Sign-in is unavailable.");
  if (globalThis.LightCityDesktop) {
    const token = await globalThis.LightCityDesktop.connect();
    await sdk.auth.signInWithCustomToken(memberAuth, token);
    await checkAccess();
    return;
  }
  if (
    new URLSearchParams(location.search).get("desktop") === "windows" ||
    /Electron\//.test(navigator.userAgent || "")
  ) {
    throw Error(
      "The Windows connection did not load. Quit Studio from its tray menu and install the updated Windows app, then try again.",
    );
  }
  if (isAndroidApp()) {
    const credential = await nativeGoogleCredential();
    await sdk.auth.signInWithCredential(
      memberAuth,
      sdk.auth.GoogleAuthProvider.credential(
        credential.idToken,
        credential.accessToken,
      ),
    );
    await checkAccess();
    return;
  }
  const provider = new sdk.auth.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  await sdk.auth.signInWithPopup(memberAuth, provider);
  await checkAccess();
};
api.getVideoActivity = async (data) => {
  await api.ready;
  return call("getMyVideoActivity", data);
};
api.updateVideoActivity = async (data) => {
  await api.ready;
  return call("updateMyVideoActivity", data);
};
api.refresh = async ({ preserveOnTransient = false } = {}) => {
  await api.ready;
  if (!memberAuth)
    throw Error("Member access is unavailable. Please try again shortly.");
  if (memberAuth.currentUser) {
    await sdk.auth.reload(memberAuth.currentUser);
    await memberAuth.currentUser.getIdToken(true);
  }
  await checkAccess({ preserveOnTransient });
};
window.addEventListener("lightcity-push-ready", () => {
  void linkDevice().catch(() => {});
});
window.addEventListener("pageshow", (event) => {
  if (event.persisted && api.enabled) {
    // Revalidate quietly: the existing player and verified audience stay mounted.
    api.ready = api.refresh({ preserveOnTransient: true }).catch((error) => {
      api.error = error;
      if (
        !/^(functions\/(unavailable|deadline-exceeded|internal|unknown)|auth\/network-request-failed)$/.test(
          error?.code || "",
        )
      )
        publish(null);
    });
  }
});
async function action(task) {
  if (busy || !api.enabled) return;
  busy = true;
  notice = "";
  api.error = null;
  renderPage();
  try {
    await api.ready;
    if (!sdk || !memberAuth || !functions)
      throw Error(
        "Member access is unavailable. Please reload the page and try again.",
      );
    await task();
  } catch (error) {
    const authFailure = [
      "auth/invalid-credential",
      "auth/user-not-found",
      "auth/wrong-password",
    ].includes(error.code);
    const messages = {
      "auth/popup-blocked":
        "Your browser blocked Google sign-in. Allow pop-ups for this site, then try again.",
      "auth/popup-closed-by-user":
        "Google sign-in was cancelled. You can try again.",
      "auth/cancelled-popup-request":
        "Google sign-in was cancelled. You can try again.",
      "auth/operation-not-allowed":
        "This sign-in method is not enabled yet. Please contact the church.",
      "auth/unauthorized-domain":
        "Google sign-in is not configured for this website address yet.",
      "auth/account-exists-with-different-credential":
        "This email already uses another sign-in method. Please sign in using that method.",
    };
    api.error = {
      code: error.code,
      message:
        messages[error.code] ||
        (authFailure
          ? "The email or password is incorrect. Please try again."
          : error.message || "Please try again shortly."),
    };
  } finally {
    busy = false;
    renderPage();
  }
}
if (page) {
  field("member-google").onclick = () =>
    void action(async () => {
      const provider = new sdk.auth.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      if (isAndroidApp()) {
        const credential = await nativeGoogleCredential();
        await sdk.auth.signInWithCredential(
          memberAuth,
          sdk.auth.GoogleAuthProvider.credential(
            credential.idToken,
            credential.accessToken,
          ),
        );
      } else await sdk.auth.signInWithPopup(memberAuth, provider);
      await checkAccess();
    });
  field("member-google-form").addEventListener("submit", (event) => {
    event.preventDefault();
    void action(async () => {
      await call("registerGoogleChurchMember", {
        code: field("member-google-code").value,
      });
      field("member-google-code").value = "";
      await checkAccess();
    });
  });
  field("member-tab-signin").onclick = () => {
    signup = false;
    notice = "";
    renderPage();
  };
  field("member-tab-signup").onclick = () => {
    signup = true;
    notice = "";
    renderPage();
  };
  field("member-form").addEventListener("submit", (event) => {
    event.preventDefault();
    void action(async () => {
      const email = field("member-email").value.trim(),
        password = field("member-password").value;
      if (signup) {
        if (!memberAuth.currentUser)
          await sdk.auth.signInAnonymously(memberAuth);
        const result = await call("registerChurchMember", {
          email,
          password,
          code: field("member-code").value,
        });
        const credentials = await sdk.auth.signInWithEmailAndPassword(
          memberAuth,
          email,
          password,
        );
        if (result.verificationRequired)
          await sdk.auth.sendEmailVerification(credentials.user);
      } else
        await sdk.auth.signInWithEmailAndPassword(memberAuth, email, password);
      field("member-password").value = "";
      field("member-code").value = "";
      await checkAccess();
    });
  });
  field("member-reset").onclick = () =>
    void action(async () => {
      const email = field("member-email").value.trim();
      if (!email) throw Error("Enter your email address first.");
      try {
        await sdk.auth.sendPasswordResetEmail(memberAuth, email);
      } catch (error) {
        if (error.code !== "auth/user-not-found") throw error;
      }
      notice =
        "If an account exists for this email, a password reset link has been sent.";
    });
  field("member-resend").onclick = () =>
    void action(async () => {
      await sdk.auth.sendEmailVerification(memberAuth.currentUser);
      notice =
        "Verification email sent. Please check your inbox and spam folder.";
    });
  field("member-refresh").onclick = () => void action(() => api.refresh());
  field("member-check-email").onclick = () => void action(() => api.refresh());
  field("member-signout").onclick = () =>
    void action(async () => {
      ++version;
      publish(null);
      if (deviceAuth.currentUser)
        await call("unlinkChurchDevice", {
          deviceToken: await deviceAuth.currentUser.getIdToken(),
        });
      try {
        if (!isAndroidApp() && !location.pathname.startsWith("/v2/"))
          localStorage.removeItem("lc-returning-member");
      } catch {}
      await nativeSignOut();
      await sdk.auth.signOut(memberAuth);
      notice = "You are signed out. Public content is still available.";
    });
  renderPage();
}

api.getReadingActivity = async (data) => {
  await api.ready;
  return call("getMyReadingActivity", data);
};
api.updateReadingActivity = async (data) => {
  await api.ready;
  return call("updateMyReadingActivity", data);
};

api.getVideoReplacements = async () => {
  await api.ready;
  return call("getVideoReplacements", {});
};

api.getAdminDashboard = async () => {
  await api.ready;
  return call("getChurchAdminDashboard", { accountUid: api.user?.uid });
};
api.getAdminUsers = async (data = {}) => {
  await api.ready;
  return call("getChurchAdminUsers", {
    ...(data.pageToken ? { pageToken: data.pageToken } : {}),
    accountUid: api.user?.uid,
  });
};
api.signOut = async () => {
  await api.ready;
  if (!memberAuth || !sdk) return;
  ++version;
  clearMemberCache();
  api.user = null;
  api.sharedVideos=[];
  publish(null);
  try {
    if (deviceAuth.currentUser)
      await call("unlinkChurchDevice", {
        deviceToken: await deviceAuth.currentUser.getIdToken(),
      });
  } catch {}
  try {
    if (!isAndroidApp() && !location.pathname.startsWith("/v2/"))
      localStorage.removeItem("lc-returning-member");
  } catch {}
  await nativeSignOut();
  await sdk.auth.signOut(memberAuth);
};
api.publishStudioVideo = async (data) => {
  await api.ready;
  return call("publishChurchStudioVideo", {
    ...data,
    accountUid: api.user?.uid,
  });
};
api.getStudioPublication = async (data) => {
  await api.ready;
  return call("getChurchStudioPublication", {
    ...data,
    accountUid: api.user?.uid,
  });
};
api.manageStudioTest = async (action) => {
  await api.ready;
  const device = deviceAuth?.currentUser;
  if (!device)
    throw Error("Device sign-in is not ready. Refresh and try again.");
  return call("manageChurchStudioTest", {
    action,
    deviceToken: await device.getIdToken(),
    accountUid: api.user?.uid,
  });
};
api.getStreamStatus = async (videoId) => {
  await api.ready;
  return call("getChurchStreamStatus", { videoId });
};
api.reportStreamIssue = async (data) => {
  await api.ready;
  if (!deviceAuth.currentUser) await sdk.auth.signInAnonymously(deviceAuth);
  return call("reportChurchStreamIssue", {
    ...data,
    deviceToken: await deviceAuth.currentUser.getIdToken(),
  });
};
api.getStreamReports = async () => {
  await api.ready;
  return call("getChurchStreamReports", { accountUid: api.user?.uid });
};
api.resolveStreamReport = async (reportId) => {
  await api.ready;
  return call("resolveChurchStreamReport", {
    reportId,
    accountUid: api.user?.uid,
  });
};
api.getStreamMessageTargets = async () => {
  await api.ready;
  return call("getChurchStreamMessageTargets", { accountUid: api.user?.uid });
};
api.sendStreamMessage = async (data) => {
  await api.ready;
  return call("sendChurchStreamMessage", {
    ...data,
    accountUid: api.user?.uid,
  });
};
api.getStreamMessages = async (data) => {
  await api.ready;
  if (!deviceAuth.currentUser) await sdk.auth.signInAnonymously(deviceAuth);
  return call("getMyChurchStreamMessages", {
    ...data,
    deviceToken: await deviceAuth.currentUser.getIdToken(),
  });
};
api.getStudyCollections = async () => {
  const accountUid = api.user?.uid;
  await api.ready;
  return call("getMyStudyCollections", { accountUid });
};
api.updateStudyCollection = async (data) => {
  const accountUid = api.user?.uid;
  await api.ready;
  return call("updateMyStudyCollections", { ...data, accountUid });
};
async function inboxIdentity() {
  const owner = api.user?.uid;
  await api.ready;
  if (owner !== api.user?.uid)
    throw Error("Your account changed. Please try again.");
  if (api.user && !api.user.isAnonymous) return { accountUid: api.user.uid };
  if (!deviceAuth.currentUser) await sdk.auth.signInAnonymously(deviceAuth);
  return { deviceToken: await deviceAuth.currentUser.getIdToken() };
}
api.getNotificationInbox = async () =>
  call("getMyNotificationInbox", await inboxIdentity());
api.updateNotificationInbox = async (data) =>
  call("updateMyNotificationInbox", { ...data, ...(await inboxIdentity()) });
api.connectStudioDesktop = async (data) => {
  await api.ready;
  return call("connectChurchStudioDesktop", data);
};

api.getCommunionSettings = async () => {
  await api.ready;
  return call("manageChurchPrayerGroups", {
    action: "communion-settings-get",
    accountUid: api.user?.uid,
  });
};
api.saveCommunionSettings = async (title, body) => {
  await api.ready;
  return call("manageChurchPrayerGroups", {
    action: "communion-settings-save",
    title,
    body,
    accountUid: api.user?.uid,
  });
};
api.scheduleCommunionReminder = async (date) => {
  await api.ready;
  return call("manageChurchPrayerGroups", {
    action: "communion-schedule",
    date,
    accountUid: api.user?.uid,
  });
};
api.sendCommunionReminder = async () => {
  await api.ready;
  return call("manageChurchPrayerGroups", {
    action: "communion-send",
    accountUid: api.user?.uid,
  });
};
api.getServiceSchedule = async () => {
  await api.ready;
  return call("manageChurchServiceSchedule", {
    action: "get",
    accountUid: api.user?.uid,
  });
};
api.saveServiceSchedule = async (schedule, expectedRevision) => {
  await api.ready;
  return call("manageChurchServiceSchedule", {
    action: "save",
    schedule,
    expectedRevision,
    accountUid: api.user?.uid,
  });
};

api.searchCalendar = async (query) => {
  await api.ready;
  return call("searchChurchCalendar", {
    query,
    ...(api.user ? { accountUid: api.user.uid } : {}),
  });
};
api.manageCalendarEvents = async (data) => {
  await api.ready;
  return call("manageChurchCalendarEvents", {
    ...data,
    accountUid: api.user?.uid,
  });
};
api.getMySongActivity = async ({accountUid} = {}) => { await api.ready; return call("getMySongActivity", {accountUid:accountUid || api.user?.uid}); };
api.updateMySongActivity = async (data) => { await api.ready; return call("updateMySongActivity", {...data,accountUid:data.accountUid || api.user?.uid}); };
api.getCalendar = async (month) => {
  await api.ready;
  return call("getChurchCalendar", {
    month,
    ...(api.user ? { accountUid: api.user.uid } : {}),
  });
};
api.getPrayerGroup = async () => {
  await api.ready;
  return call("getMyPrayerGroup", { accountUid: api.user?.uid });
};
api.preparePrayerJoin = async (data) => {
  await api.ready;
  return call("preparePrayerJoin", { ...data, accountUid: api.user?.uid });
};
api.managePrayerGroups = async (data) => {
  await api.ready;
  return call("manageChurchPrayerGroups", {
    ...data,
    accountUid: api.user?.uid,
  });
};
