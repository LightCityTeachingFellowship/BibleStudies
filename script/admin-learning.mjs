import { suggestCaptionClips, findCaptionClips } from "./clip-caption-suggestions.mjs?v=2";
import { filterLearningResources } from "./learning-list.mjs?v=1";
import {
  createCategoryPicker,
  loadSummaryCategories,
} from "./admin-category-picker.mjs?v=1";
const api = () => globalThis.LightCityMembers;
const node = (tag, text) => {
  const n = document.createElement(tag);
  if (text) n.textContent = text;
  return n;
};
const button = (text, click) => {
  const b = node("button", text);
  b.type = "button";
  b.onclick = click;
  return b;
};
const field = (label, control) => {
  const l = node("label", label);
  l.append(control);
  return l;
};
const input = (value = "", type = "text") => {
  const n = node("input");
  n.type = type;
  n.value = value;
  return n;
};
const box = (value) => {
  const n = node("textarea");
  n.rows = 4;
  n.value = value || "";
  return n;
};
function dialog(title) {
  const d = node("dialog");
  d.className = "studio-panel studio-learning-dialog";
  d.append(node("h2", title));
  const body = node("div"),
    status = node("p");
  status.role = "status";
  d.append(
    body,
    status,
    button("Close", () => d.close()),
  );
  d.addEventListener("click", (e) => {
    if (e.target === d) {
      const r = d.getBoundingClientRect();
      if (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      )
        d.close();
    }
  });
  d.onclose = () => d.remove();
  document.body.append(d);
  return { d, body, status };
}
const panel = node("section");
panel.className = "studio-panel studio-learning";
const intro = node("div");
intro.className = "learning-intro";
intro.append(
  node("span", "CREATE"),
  node("h2", "Prepare a teaching"),
  node(
    "p",
    "Choose a teaching and prepare a summary, a quiz, or both. Review each draft before publishing.",
  ),
);
panel.append(intro);
const status = node("p");
status.role = "status";
const select = node("select"),
  end = input("", "datetime-local"),
  list = node("div");
let data = null,
  owner = null,
  epoch = 0,
  processingEnabled = null,
  activeFilter = "all",
  loading = false;
list.className = "learning-list";
status.className = "learning-list-status";
const listHeading = node("div");
listHeading.className = "learning-list-heading";
listHeading.append(node("h3", "Generated resources"), status);
const form = node("form"),
  choice = node("select");
choice.setAttribute("aria-label", "Drafts to prepare");
for (const [value, label] of [
  ["both", "Summary and quiz"],
  ["summary", "Summary only"],
  ["quiz", "Quiz only"],
]) {
  const option = node("option", label);
  option.value = value;
  choice.append(option);
}
form.append(
  field("Teaching", select),
  field("Teaching ended (your local time)", end),
  field("What would you like to prepare?", choice),
);
end.required = true;
const queue = node("button", "Prepare drafts");
queue.type = "submit";
queue.className = "primary learning-submit";
form.append(queue);
const timing = node(
  "p",
  "Summaries can be released three hours after a teaching. A quiz prepared with a summary follows one hour after publication; a quiz prepared alone can be published after approval. Notifications are sent separately.",
);
timing.className = "learning-timing";
const tabs = node("div");
tabs.className = "studio-tabs learning-filters";
tabs.setAttribute("role", "group");
tabs.setAttribute("aria-label", "Filter generated resources");
for (const [value, label] of [
  ["all", "All"],
  ["summary", "Summaries"],
  ["quiz", "Quizzes"],
  ["processing", "Processing"],
  ["draft", "Drafts"],
  ["published", "Published"],
]) {
  const tab = button(label, () => {
    activeFilter = value;
    renderResources();
  });
  tab.dataset.filter = value;
  tabs.append(tab);
}
panel.append(form, timing, listHeading, tabs, list);
document.getElementById("studio-learning-area")?.append(panel);
const allowance = node("section"),
  allowanceStatus = node("p"),
  enabled = input("", "checkbox"),
  amount = input("5", "number");
allowance.className = "learning-allowance";
allowanceStatus.className = "learning-usage";
amount.min = "0";
amount.max = "1000";
amount.step = "0.01";
allowance.append(
  node("h3", "AI processing allowance"),
  field("Enable processing for selected teachings", enabled),
  field("Monthly allowance (US dollars)", amount),
  allowanceStatus,
  node(
    "p",
    "Usage is estimated and includes reserved work. This pauses new AI requests at the allowance; it is not an OpenAI billing guarantee. The month follows Nigeria time. Existing quizzes are not regenerated.",
  ),
  button("Save allowance", async () => {
    try {
      await api().learningAI({
        action: "saveSettings",
        enabled: enabled.checked,
        monthlyAllowance: Math.round(Number(amount.value) * 1e6),
      });
      await load();
    } catch (e) {
      allowanceStatus.textContent = e.message;
    }
  }),
);
panel.append(allowance);
// Review-only experiment: suggestions are never published or saved automatically.
const clipTrial = node("section"),
  clipStatus = node("p"),
  clipResults = node("div");
clipTrial.className = "learning-allowance";
clipStatus.setAttribute("role", "status");
const clipIntro = node(
  "p",
  "Select a video above. Use its available captions to find suggested clips or search for a phrase. Review the context, edit the title and times, and save a draft. Caption suggestions do not use AI.",
);
const clipConnect = button("Connect YouTube captions", async () => {
  if (!window.LightCityDesktop?.connectCaptions) {
    clipStatus.textContent =
      "Open the updated LightCity Studio desktop app to connect captions.";
    return;
  }
  clipConnect.disabled = true;
  try {
    clipStatus.textContent = "Complete the YouTube connection in your browser.";
    const r = await window.LightCityDesktop.connectCaptions();
    clipStatus.textContent = r?.cancelled
      ? "Connection cancelled."
      : "Caption access connected for " +
        (r?.channelTitle || "your channel") +
        ".";
  } catch (error) {
    clipStatus.textContent = error.message || "Could not connect captions.";
  } finally {
    clipConnect.disabled = false;
  }
});
const generateClips = button("Suggest clips with AI", async () => {
  const videoId = select.value,
    uid = api()?.user?.uid;
  if (!uid || !/^[\w-]{11}$/.test(videoId)) {
    clipStatus.textContent = "Sign in and choose a video first.";
    return;
  }
  if (!window.LightCityDesktop?.fetchCaptions) {
    clipStatus.textContent =
      "Open the updated LightCity Studio desktop app to use caption suggestions.";
    return;
  }
  generateClips.disabled = true;
  clipResults.replaceChildren();
  try {
    clipStatus.textContent = "Fetching timestamped captions from YouTube…";
    const source = await window.LightCityDesktop.fetchCaptions(videoId);
    if (api()?.user?.uid !== uid) throw Error("Your Studio account changed.");
    clipStatus.textContent = "Finding possible clips using your AI allowance…";
    const result = await api().learningAI({
      action: "suggestClips",
      videoId,
      cues: source.cues,
    });
    if (api()?.user?.uid !== uid) throw Error("Your Studio account changed.");
    clipStatus.textContent = result.clips?.length
      ? "Review each suggestion and adjust its title or times before previewing. Nothing is published."
      : "No suitable clips were found in this transcript.";
    renderClipSuggestions(result.clips || [], videoId);
  } catch (error) {
    clipStatus.textContent = error.message || "Could not suggest clips.";
  } finally {
    generateClips.disabled = false;
  }
});
function renderClipSuggestions(clips, videoId) {
  clipResults.replaceChildren();
  for (const clip of clips) {
      const card = node("article"),
        title = input(clip.title),
        start = input(String(clip.start), "number"),
        finish = input(String(clip.end), "number"),
        preview = node("div");
      card.className = "learning-resource";
      title.maxLength = 120;
      start.min = "0";
      start.step = "1";
      finish.min = "1";
      finish.step = "1";
      const detail = node("div");
      detail.append(
        field("Clip title", title),
        field("Start (seconds)", start),
        field("End (seconds)", finish),
        node("p", clip.reason),
        ...(clip.text ? [node("p", clip.text)] : []),
      );
      const show = button("Preview clip", () => {
        const a = Number(start.value),
          b = Number(finish.value);
        if (
          !Number.isFinite(a) ||
          !Number.isFinite(b) ||
          a < 0 ||
          b <= a ||
          b > 172800
        ) {
          clipStatus.textContent = "Choose valid start and end times.";
          return;
        }
        const frame = node("iframe");
        frame.title = title.value.trim() || "Clip preview";
        frame.width = "480";
        frame.height = "270";
        frame.style.maxWidth = "100%";
        frame.allow =
          "accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen";
        frame.allowFullscreen = true;
        frame.referrerPolicy = "strict-origin-when-cross-origin";
        frame.src =
          "https://www.youtube-nocookie.com/embed/" +
          videoId +
          "?" +
          new URLSearchParams({
            start: String(Math.floor(a)),
            end: String(Math.ceil(b)),
            playsinline: "1",
          });
        preview.replaceChildren(frame);
      });
      const saveDraft = button("Save clip draft", async () => {
        saveDraft.disabled = true;
        try {
          await api().manageClips({ action: "create", draft: { videoId, title: title.value, start: Number(start.value), end: Number(finish.value), reason: clip.reason } });
          clipStatus.textContent = "Clip draft saved. Open saved clips to review it.";
        } catch (error) { clipStatus.textContent = error.message || "Could not save this clip."; }
        finally { saveDraft.disabled = false; }
      });
      detail.append(show, saveDraft, preview);
      card.append(detail);
      clipResults.append(card);
    }
}
let cachedClipCaptions = null;
async function clipCaptions() {
  const videoId = select.value, uid = api()?.user?.uid;
  if (!uid || !/^[\w-]{11}$/.test(videoId)) throw Error("Sign in and choose a video first.");
  if (cachedClipCaptions?.videoId === videoId && cachedClipCaptions.uid === uid) return cachedClipCaptions.cues;
  clipStatus.textContent = "Loading captions…";
  let source;
  try { source = await api().getVideoCaptions(videoId); } catch { source = null; }
  if ((!source?.available || !Array.isArray(source.cues) || !source.cues.length) && window.LightCityDesktop?.fetchCaptions) {
    try { source = await window.LightCityDesktop.fetchCaptions(videoId); } catch { source = null; }
  }
  if (api()?.user?.uid !== uid || select.value !== videoId) throw Error("The account or video changed. Please try again.");
  if (!Array.isArray(source?.cues) || !source.cues.length) throw Error("Captions are not available for this recording yet.");
  cachedClipCaptions = { videoId, uid, cues: source.cues };
  return source.cues;
}
const captionSearch = input("", "search");
captionSearch.placeholder = "Search words or a time, such as 47 or 35:40";
captionSearch.setAttribute("aria-label", "Search captions");
const captionFind = button("Search captions", async () => {
  const query = captionSearch.value.trim(), videoId = select.value;
  if (!query) { clipStatus.textContent = "Enter spoken words or a time to search."; return; }
  captionFind.disabled = true;
  try {
    const cues = await clipCaptions(), matches = findCaptionClips(cues, query);
    renderClipSuggestions(matches, videoId);
    clipStatus.textContent = matches.length ? matches.length + " caption matches. Check each clip’s context and adjust its title and times." : "No matching captions found.";
  } catch (error) { clipStatus.textContent = error.message || "Could not search captions."; }
  finally { captionFind.disabled = false; }
});
captionSearch.addEventListener("keydown", (event) => { if (event.key === "Enter") { event.preventDefault(); captionFind.click(); } });
const captionSuggest = button("Suggest clips from captions", async () => {
  const videoId = select.value;
  captionSuggest.disabled = true;
  try {
    const cues = await clipCaptions(), suggestions = suggestCaptionClips(cues);
    renderClipSuggestions(suggestions, videoId);
    clipStatus.textContent = suggestions.length ? suggestions.length + " possible clips found. Review the context and adjust before saving." : "No suitable caption segments were found. Try searching or creating a clip manually.";
  } catch (error) { clipStatus.textContent = error.message || "Could not load captions."; }
  finally { captionSuggest.disabled = false; }
});
select.addEventListener("change", () => { cachedClipCaptions = null; clipResults.replaceChildren(); });
const prepareSearch = button(
  "Prepare captions for timestamp search",
  async () => {
    const videoId = select.value,
      uid = api()?.user?.uid;
    if (!uid || !/^[\w-]{11}$/.test(videoId)) {
      clipStatus.textContent = "Sign in and choose a video first.";
      return;
    }
    if (!window.LightCityDesktop?.fetchCaptions) {
      clipStatus.textContent =
        "Open LightCity Studio desktop to prepare captions.";
      return;
    }
    prepareSearch.disabled = true;
    try {
      clipStatus.textContent = "Getting available YouTube captions…";
      const source = await window.LightCityDesktop.fetchCaptions(videoId);
      if (api()?.user?.uid !== uid)
        throw Error("Your account changed. Try again.");
      clipStatus.textContent = "Preparing timestamp search…";
      await api().manageVideoCaptions({
        videoId,
        cues: source.cues,
        language: source.language,
        automatic: source.automatic,
      });
      clipStatus.textContent =
        "Timestamp search is ready for this video and its audio.";
    } catch (error) {
      clipStatus.textContent =
        error.message || "Captions are unavailable for this video.";
    } finally {
      prepareSearch.disabled = false;
    }
  },
);
const manualClipTitle = input(), manualClipStart = input("0", "number"), manualClipEnd = input("60", "number");
manualClipTitle.maxLength = 120;
const manualClip = node("div");
manualClip.append(node("h4", "Create a clip manually"), field("Clip title", manualClipTitle), field("Start (seconds)", manualClipStart), field("End (seconds)", manualClipEnd));
manualClip.append(button("Save manual draft", async () => {
  const videoId = select.value, uid = api()?.user?.uid;
  if (!uid || !/^[\w-]{11}$/.test(videoId)) { clipStatus.textContent = "Sign in and choose a video first."; return; }
  try {
    await api().manageClips({ action: "create", draft: { videoId, title: manualClipTitle.value, start: Number(manualClipStart.value), end: Number(manualClipEnd.value) } });
    if (api()?.user?.uid === uid) { manualClipTitle.value = ""; clipStatus.textContent = "Clip draft saved."; await loadClips(); }
  } catch (error) { if (api()?.user?.uid === uid) clipStatus.textContent = error.message || "Could not save this clip."; }
}));
const savedClips = node("div");
async function loadClips() {
  const uid = api()?.user?.uid;
  if (!uid) { clipStatus.textContent = "Sign in to review clips."; return; }
  clipStatus.textContent = "Loading saved clips…";
  try {
    const result = await api().manageClips({ action: "list" });
    if (api()?.user?.uid !== uid) return;
    savedClips.replaceChildren();
    for (const clip of result.clips || []) {
      const card = node("article"), title = input(clip.title), start = input(String(clip.start), "number"), end = input(String(clip.end), "number"), message = node("p");
      card.className = "learning-resource";
      message.textContent = (clip.state === "published" ? "Published" : "Draft") + " · " + (clip.visibility || "Source unavailable");
      const preview = node("div");
      card.append(field("Clip title", title), field("Start (seconds)", start), field("End (seconds)", end), message);
      card.append(button("Preview clip", () => {
        const a = Number(start.value), b = Number(end.value);
        if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || a < 0 || b <= a || b - a > 1200 || b > 172800) { message.textContent = "Choose valid clip times up to 20 minutes."; return; }
        const frame = node("iframe"); frame.title = title.value.trim() || "Clip preview"; frame.width = "480"; frame.height = "270"; frame.style.maxWidth = "100%"; frame.allow = "accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen"; frame.allowFullscreen = true; frame.referrerPolicy = "strict-origin-when-cross-origin";
        frame.src = "https://www.youtube-nocookie.com/embed/" + clip.videoId + "?" + new URLSearchParams({ start: String(a), end: String(b), playsinline: "1" });
        preview.replaceChildren(frame);
      }), preview);
      const apply = async (action, draft) => {
        try { await api().manageClips({ action, id: clip.id, version: clip.version, draft }); await loadClips(); }
        catch (error) { message.textContent = error.message || "Could not update the clip."; }
      };
      if (clip.state === "published") card.append(button("Withdraw", () => void apply("withdraw")));
      else {
        card.append(button("Save changes", () => void apply("save", { title: title.value, start: Number(start.value), end: Number(end.value), reason: clip.reason })));
        card.append(button("Publish clip", async () => {
          try {
            await api().manageClips({ action: "save", id: clip.id, version: clip.version, draft: { title: title.value, start: Number(start.value), end: Number(end.value), reason: clip.reason } });
            if (api()?.user?.uid !== uid) throw Error("Your account changed. Reload saved clips.");
            await api().manageClips({ action: "publish", id: clip.id, version: clip.version + 1 });
            await loadClips();
          } catch (error) { message.textContent = error.message || "Could not publish this clip. Reload saved clips to retry."; }
        }));
        card.append(button("Delete draft", () => { if (window.confirm("Delete this clip draft?")) void apply("delete"); }));
      }
      savedClips.append(card);
    }
    clipStatus.textContent = result.clips?.length ? "Review saved clips below." : "No saved clips yet.";
  } catch (error) { clipStatus.textContent = error.message || "Could not load clips."; }
}
const previewTestClips = button("Preview AI test suggestions", () => {
  const videoId = "-JRG610YE8E";
  renderClipSuggestions([
    { title: "Salvation as Past, Present, and Future", start: 22.48, end: 157.03 },
    { title: "Christ’s Death and Life in Salvation", start: 930.8, end: 1039.43 },
    { title: "Why Jesus Must Come from Heaven", start: 1212.39, end: 1301.03 },
    { title: "Repentance Shown by Its Fruit", start: 591.44, end: 627.35 },
  ], videoId);
  clipStatus.textContent = "AI test suggestions for [7] What Does It Mean To Be Saved? Preview and adjust each clip. Nothing has been published.";
});
clipTrial.append(
  node("h3", "Create clips"),
  clipIntro,
  captionSuggest,
  captionSearch,
  captionFind,
  clipConnect,
  generateClips,
  previewTestClips,
  manualClip,
  prepareSearch,
  button("Review saved clips", () => void loadClips()),
  clipStatus,
  clipResults,
  savedClips,
);
panel.append(clipTrial);
async function loadAllowance() {
  const uid = api()?.user?.uid;
  if (!uid) return;
  try {
    const r = await api().learningAI({ action: "settings" });
    if (uid !== api()?.user?.uid) return;
    processingEnabled = !!r.settings.enabled;
    enabled.checked = processingEnabled;
    amount.value = r.settings.monthlyAllowance / 1e6;
    allowanceStatus.textContent =
      r.month +
      " · $" +
      ((r.usage.committed || 0) / 1e6).toFixed(2) +
      " used or reserved · " +
      (r.connected ? "AI key connected" : "AI key setup needed");
  } catch (e) {
    processingEnabled = null;
    allowanceStatus.textContent = e.message;
  }
}
window.addEventListener(
  "lightcity-studio-published",
  () => void loadAllowance(),
);
async function load({ background = false } = {}) {
  if (background && loading) return;
  loading = true;
  const e = ++epoch,
    client = api();
  await client?.ready;
  if (!client?.user || document.getElementById("admin-content")?.hidden) {
    loading = false;
    return;
  }
  const uid = client.user.uid;
  try {
    const result = await client.manageLearning({ action: "list" });
    try {
      const catalogue = await fetch("/study-catalog.json").then((r) =>
        r.ok ? r.json() : null,
      );
      for (const resource of result.resources || []) {
        const published = (catalogue?.generatedSummaries || []).find(
          (item) => item.id === resource.id,
        );
        if (resource.state === "published" && published?.title) {
          resource.title = published.title;
          resource.shareUrl = published.url;
        }
      }
    } catch {}
    if (e !== epoch || api()?.user?.uid !== uid) return;
    owner = uid;
    data = result;
    if (!background) await loadAllowance();
    if (e !== epoch || api()?.user?.uid !== uid) return;
    if (!background) {
      const selected = select.value;
      select.replaceChildren();
      for (const v of result.videos) {
        const option = node("option", v.title || v.id);
        option.value = v.id;
        select.append(option);
      }
      if (selected) select.value = selected;
    }
    renderResources();
  } catch (error) {
    if (e === epoch && !background)
      status.textContent = error.message || "Could not load drafts.";
  } finally {
    loading = false;
  }
}
function renderResources() {
  if (!data) return;
  const result = data;
  list.replaceChildren();
  for (const tab of tabs.querySelectorAll("button"))
    tab.setAttribute(
      "aria-pressed",
      String(tab.dataset.filter === activeFilter),
    );
  const drafts = filterLearningResources(result.resources, activeFilter);
  const reasons = {
    allowance:
      "The monthly AI allowance has been reached. Increase it before retrying.",
    paused:
      "AI processing is turned off. Enable it below, save the allowance, then retry.",
    "waiting-audio":
      "Waiting for the recording’s audio. Try again after the audio is ready.",
    "source-changed":
      "The source video changed. Check the teaching before retrying.",
    duration: "The recording length could not be processed.",
    "transcript-size": "The transcript is too large to process.",
    "draft-changed":
      "The draft changed while processing. Review it before retrying.",
    "trial-complete":
      "The former teaching limit has been removed. Select Retry preparation to continue.",
    uncertain:
      "A paid request has an uncertain outcome. It is held to prevent duplicate charges; do not retry until usage has been reviewed.",
  };
  for (const r of drafts) {
    const row = node("article");
    row.className = "learning-resource";
    const info = node("div"),
      badges = node("div"),
      actions = node("div");
    info.className = "learning-resource-info";
    badges.className = "learning-badges";
    actions.className = "learning-actions";
    const job = result.jobs?.find((j) => j.id === r.videoId),
      waiting = r.state === "awaiting-draft";
    const label = waiting
      ? "waiting for draft"
      : r.state +
        (r.state === "published"
          ? " · " +
            (r.notificationState === "sent"
              ? "notification sent"
              : r.notificationState === "pending"
                ? "notification sending"
                : "notifications held")
          : "");
    const type = node("span", r.kind),
      state = node(
        "span",
        waiting
          ? "Waiting for draft"
          : r.state === "published"
            ? "Published"
            : r.state === "approved"
              ? "Approved"
              : "Draft",
      );
    type.className = "learning-badge";
    state.className = "learning-badge learning-badge-state";
    badges.append(type, state);
    if (r.state === "published") {
      const notify = node(
        "span",
        r.notificationState === "sent"
          ? "Notification sent"
          : r.notificationState === "pending"
            ? "Notification sending"
            : "Notifications held",
      );
      notify.className = "learning-badge";
      badges.append(notify);
    }
    const heading = node("h4", r.title);
    info.append(badges, heading);
    row.append(info, actions);
    if (!waiting) actions.append(button("Review", () => void review(r.id)));
    if (r.state === "published") {
      const path =
        r.shareUrl ||
        (r.filePublished && r.fileUrl) ||
        r.legacyUrl ||
        (r.kind === "Quiz" ? "/TeachingQuiz/" : "/StudyResource/") +
          "?id=" +
          encodeURIComponent(r.id);
      actions.append(
        button("Copy link", async () => {
          const url = new URL(path, location.origin);
          if (url.origin !== location.origin) return;
          try {
            await navigator.clipboard.writeText(url.href);
            status.textContent = "Link copied.";
          } catch {
            status.textContent = "Copy this link: " + url.href;
          }
        }),
      );
    }
    if (job && job.state !== "complete") {
      let message =
        job.state === "queued"
          ? processingEnabled === false
            ? "Waiting: AI processing is off. Check “Enable processing for selected teachings” below and select Save allowance."
            : "Waiting in the processing queue."
          : job.state === "working"
            ? "Preparing the draft. This can take some time."
            : reasons[job.error] ||
              "Processing paused" + (job.error ? " · " + job.error : "") + ".";
      const note = node("p", message);
      note.className = "learning-resource-note";
      info.append(note);
      if (job.state === "paused" && job.error !== "uncertain")
        actions.append(
          button("Retry preparation", async () => {
            try {
              await api().learningAI({ action: "retry", videoId: r.videoId });
              await load();
            } catch (e) {
              status.textContent = e.message;
            }
          }),
        );
    }
    list.append(row);
  }
  status.textContent = drafts.length
    ? drafts.length + " resource" + (drafts.length === 1 ? "" : "s")
    : activeFilter === "all"
      ? "No generated resources yet."
      : "No resources in this view.";
}
form.onsubmit = async (e) => {
  e.preventDefault();
  if (owner !== api()?.user?.uid) return;
  queue.disabled = true;
  status.textContent = "Adding to the processing queue…";
  try {
    await api().manageLearning({
      action: "queue",
      videoId: select.value,
      teachingEndedAt: new Date(end.value).getTime(),
      kinds:
        choice.value === "summary"
          ? ["Summary"]
          : choice.value === "quiz"
            ? ["Quiz"]
            : ["Summary", "Quiz"],
    });
    await load();
  } catch (error) {
    status.textContent = error.message;
  } finally {
    queue.disabled = false;
  }
};
async function review(id) {
  await load();
  const r = data?.resources.find((v) => v.id === id);
  if (!r || owner !== api()?.user?.uid) return;
  const uid = owner,
    { d, body, status: message } = dialog(r.kind + " · " + r.title);
  d.showModal();
  body.append(
    node(
      "p",
      r.visibility === "members"
        ? "Church members only · follows the source video"
        : "Public access",
    ),
  );
  if (!r.legacy && ["draft", "approved", "published"].includes(r.state)) {
    const preview = node("a", "Preview in app");
    preview.href =
      (r.kind === "Quiz" ? "/TeachingQuiz/" : "/StudyResource/") +
      "?id=" +
      encodeURIComponent(r.id) +
      "&preview=1";
    preview.target = "_blank";
    preview.rel = "noopener";
    preview.className = "btn";
    body.append(preview);
  }
  if (!r.legacy) {
    body.append(
      node(
        "p",
        r.kind === "Summary"
          ? "Eligible from " +
              new Date(r.teachingEndedAt + 3 * 3600000).toLocaleString()
          : r.summaryId
            ? "Eligible one hour after the summary is published."
            : "Eligible as soon as approved.",
      ),
    );
  }
  const title = input(r.title);
  body.append(field("Title", title));
  const teachingDate = input(
    r.teachingDate ||
      (r.teachingEndedAt
        ? new Date(r.teachingEndedAt + 3600000).toISOString().slice(0, 10)
        : ""),
    "date",
  );
  let categories = null;
  if (r.kind === "Summary") {
    categories = createCategoryPicker({
      document,
      existing: r.categories || [],
      known: (data?.resources || [])
        .filter((item) => item.kind === "Summary")
        .flatMap((item) => item.categories || []),
      disabled: r.state === "published",
    });
    body.append(
      field("Teaching date (Nigeria)", teachingDate),
      categories.root,
      node(
        "p",
        "Choose the main subject or book studied. New categories appear in the site after a summary using them is published.",
      ),
    );
    void loadSummaryCategories()
      .then((items) => {
        if (d.open && api()?.user?.uid === uid) categories.addKnown(items);
      })
      .catch(() => {
        message.textContent =
          "Existing website categories could not load. You can still add a category and save the draft.";
      });
  }
  let sections = [],
    questions = [];
  const editor = node("div");
  body.append(editor);
  function section(s = { heading: "", points: [] }) {
    const row = node("section"),
      heading = input(s.heading),
      points = box(s.points.join("\n"));
    row.append(
      field("Section heading", heading),
      field("Points (one per line)", points),
      button("Remove section", () => {
        sections = sections.filter((v) => v.row !== row);
        row.remove();
      }),
    );
    sections.push({ row, heading, points });
    editor.append(row);
  }
  function question(q = { prompt: "", options: ["", ""], correct: [] }) {
    const row = node("section"),
      prompt = box(q.prompt),
      options = box(q.options.join("\n")),
      correct = input(q.correct.map((n) => n + 1).join(", ")),
      explanation = box(q.explanation),
      reference = input(q.reference || "");
    row.append(
      field("Question", prompt),
      field("Options (one per line)", options),
      field("Correct option numbers (for example 1, 3)", correct),
      field("Explanation", explanation),
      field("Scripture reference", reference),
      button("Remove question", () => {
        questions = questions.filter((v) => v.row !== row);
        row.remove();
      }),
    );
    questions.push({
      row,
      prompt,
      options,
      correct,
      explanation,
      reference,
      hint: q.hint || "",
    });
    editor.append(row);
  }
  if (r.kind === "Summary") {
    for (const s of r.sections || []) section(s);
  } else for (const q of r.questions || []) question(q);
  const refresh = () => {
    void load();
    window.dispatchEvent(new CustomEvent("lightcity-studio-published"));
  };
  if (!r.legacy && r.state !== "published") {
    body.append(
      button(r.kind === "Summary" ? "Add section" : "Add question", () =>
        r.kind === "Summary" ? section() : question(),
      ),
    );
    let editRevision = 0;
    const save = button("Save draft", async () => {
      if (api()?.user?.uid !== uid) return;
      const revisionAtSave = editRevision;
      save.disabled = true;
      try {
        const draft = {
          kind: r.kind,
          title: title.value,
          ...(r.kind === "Summary"
            ? {
                teachingDate: teachingDate.value,
                categories: categories.values(),
                sections: sections.map((s) => ({
                  heading: s.heading.value,
                  points: s.points.value
                    .split("\n")
                    .map((p) => p.trim())
                    .filter(Boolean),
                })),
              }
            : {
                questions: questions.map((q) => ({
                  prompt: q.prompt.value,
                  options: q.options.value
                    .split("\n")
                    .map((p) => p.trim())
                    .filter(Boolean),
                  correct: q.correct.value
                    .split(",")
                    .filter((v) => v.trim())
                    .map((v) => Number(v.trim()) - 1),
                  explanation: q.explanation.value,
                  reference: q.reference.value,
                  hint: q.hint,
                })),
              }),
        };
        await api().manageLearning({
          action: "save",
          id: r.id,
          version: r.version,
          draft,
        });
        r.version++;
        r.state = "draft";
        approve.textContent = "Approve scheduled release (silent)";
        const unchanged = revisionAtSave === editRevision;
        approve.disabled = publish.disabled = !unchanged;
        message.textContent = unchanged
          ? "Draft saved."
          : "Draft saved; you have additional unsaved changes.";
        void load({ background: true });
      } catch (error) {
        message.textContent = error.message;
      } finally {
        save.disabled = false;
      }
    });
    body.append(save);
    const approve = button(
      r.state === "approved"
        ? "Withdraw approval"
        : "Approve scheduled release (silent)",
      async () => {
        if (api()?.user?.uid !== uid) return;
        try {
          await api().manageLearning({
            action: r.state === "approved" ? "withdraw" : "approve",
            id: r.id,
            version: r.version,
          });
          d.close();
          refresh();
        } catch (error) {
          message.textContent = error.message;
        }
      },
    );
    approve.disabled = r.state === "awaiting-draft";
    const publish = button("Publish now without notifying", async () => {
      if (
        api()?.user?.uid !== uid ||
        !confirm(
          "Publish this saved resource now without notifications? This overrides its scheduled release time.",
        )
      )
        return;
      publish.disabled = true;
      try {
        await api().manageLearning({
          action: "publishSilent",
          id: r.id,
          version: r.version,
        });
        d.close();
        refresh();
      } catch (error) {
        message.textContent = error.message;
        publish.disabled = false;
      }
    });
    publish.disabled = r.state === "awaiting-draft";
    const dirty = () => {
      editRevision++;
      approve.disabled = true;
      publish.disabled = true;
      message.textContent = "Save your changes before approving.";
    };
    body.addEventListener("input", dirty);
    body.addEventListener("click", (e) => {
      if (
        e.target.matches("button") &&
        /^(Add|Remove) /.test(e.target.textContent)
      )
        dirty();
    });
    body.append(
      approve,
      publish,
      node(
        "p",
        "Publishing makes this available to its audience without an alert. Use Send notification later when you are ready.",
      ),
    );
  } else {
    for (const control of body.querySelectorAll("input,textarea"))
      control.disabled = true;
  }
  if (!r.legacy && r.state === "published") {
    body.append(
      node(
        "p",
        r.notificationState === "sent"
          ? "Notification sent."
          : r.notificationState === "pending"
            ? "Notification requested; delivery is in progress."
            : "Published silently. No notification has been requested.",
      ),
    );
    if (!["sent", "pending"].includes(r.notificationState))
      body.append(
        button("Send notification", async () => {
          if (
            api()?.user?.uid !== uid ||
            !confirm(
              "Send a notification for this " +
                r.kind.toLowerCase() +
                " to its current audience now?",
            )
          )
            return;
          try {
            await api().manageLearning({
              action: "notify",
              id: r.id,
              version: r.version,
            });
            d.close();
            refresh();
          } catch (error) {
            message.textContent = error.message;
          }
        }),
      );
  }
  if (r.kind === "Quiz") {
    const scores = node("div");
    body.append(
      button("Show participation & scores", async () => {
        if (api()?.user?.uid !== uid) return;
        try {
          const result = await api().quizLeaderboard(id);
          if (api()?.user?.uid !== uid) return;
          scores.replaceChildren(
            node("h3", "Highest to lowest · first completed attempt"),
          );
          for (const [i, row] of result.rows.entries())
            scores.append(
              node(
                "p",
                i +
                  1 +
                  ". " +
                  row.name +
                  " · " +
                  row.firstPercentage +
                  "% · " +
                  row.attempts +
                  " attempt(s) · best " +
                  row.bestPercentage +
                  "%",
              ),
            );
          if (!result.rows.length)
            scores.append(node("p", "No completed attempts yet."));
        } catch (error) {
          message.textContent = error.message;
        }
      }),
      scores,
    );
  }
}
setInterval(() => {
  const section = document.querySelector('[data-studio-view=\"learning\"]');
  if (
    section &&
    !section.hidden &&
    !document.hidden &&
    data?.resources?.some((r) => r.state === "awaiting-draft")
  )
    void load({ background: true });
}, 15000);
window.addEventListener(
  "lightcity-learning-review",
  (e) => void review(e.detail.id),
);
window.addEventListener("lightcity-video-privacy", (e) => {
  const item = e.detail,
    uid = api()?.user?.uid;
  if (!uid) return;
  const { d, body, status } = dialog("Change video access"),
    audience = node("select");
  for (const [value, label] of [
    ["members", "Church members"],
    ["public", "Everyone (public)"],
  ]) {
    const option = node("option", label);
    option.value = value;
    audience.append(option);
  }
  audience.value = item.visibility;
  body.append(
    node("p", item.title),
    field("Who can access this video?", audience),
    node(
      "p",
      "Linked summaries and quizzes follow this setting. Changing access sends no new publication notification.",
    ),
    button("Save access", async () => {
      if (api()?.user?.uid !== uid) return;
      try {
        await api().changeVideoPrivacy({
          videoId: item.videoId,
          visibility: audience.value,
          expectedVisibility: item.visibility,
        });
        d.close();
        window.dispatchEvent(new CustomEvent("lightcity-studio-published"));
      } catch (error) {
        status.textContent = error.message;
      }
    }),
  );
  d.showModal();
});
window.addEventListener("lightcity-members-changed", () => {
  ++epoch;
  owner = null;
  data = null;
  list.replaceChildren();
  for (const d of document.querySelectorAll(".studio-learning-dialog"))
    d.close();
  void load();
});
new MutationObserver(() => {
  if (!document.getElementById("admin-content").hidden) void load();
}).observe(document.getElementById("admin-content"), {
  attributes: true,
  attributeFilter: ["hidden"],
});
void load();
