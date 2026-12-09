import { createViewLoading } from "./view-loading.mjs";
export function createQuizListView({ document, api, services }) {
  const root = document.createElement("section"),
    heading = document.createElement("h1"),
    intro = document.createElement("p"),
    search = document.createElement("input"),
    category = document.createElement("select"),
    status = document.createElement("p"),
    list = document.createElement("div"),
    legacy = document.createElement("a");
  root.className = "lc-quiz-catalog";
  list.className = "lc-v2-quiz-list";
  heading.textContent = "Bible Quiz";
  intro.textContent = "Choose a quiz to begin.";
  search.type = "search";
  search.placeholder = "Search quizzes";
  search.setAttribute("aria-label", "Search quizzes");
  category.setAttribute("aria-label", "Quiz category");
  for (const [value, label] of [
    ["all", "All quizzes"],
    ["adult", "Adult"],
    ["children", "Children"],
    ["trivia", "Bible trivia"],
    ["teaching", "Teaching quizzes"],
  ]) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    category.append(option);
  }
  status.setAttribute("role", "status");
  status.textContent = "Loading quizzes…";
  legacy.href = "/Bible-Quiz/";
  legacy.textContent = "Open classic quiz categories";
  root.append(heading, intro, search, category, status, list);
  const loading = createViewLoading(document, "Opening quizzes…");
  root.append(loading);
  let disposed = false,
    revision = 0,
    unsubscribe,
    owner = null,
    rows = [],
    progress = new Map();
  function group(row) {
    const url = String(row.url || "").toLowerCase();
    if (url.includes("quizquestions-adult")) return "adult";
    if (url.includes("quizquestions-children")) return "children";
    if (url.includes("quizquestions-trivia")) return "trivia";
    return "teaching";
  }
  function render() {
    if (disposed) return;
    const query = search.value.trim().toLocaleLowerCase(),
      selected = category.value || "all",
      filtered = rows.filter(
        (row) =>
          (selected === "all" || group(row) === selected) &&
          String(row.title || "")
            .toLocaleLowerCase()
            .includes(query),
      );
    list.replaceChildren();
    for (const row of filtered) {
      const a = document.createElement("a");
      a.href = "/v2/quiz/?id=" + encodeURIComponent(row.id);
      const type = document.createElement("span"),
        title = document.createElement("strong"),
        arrow = document.createElement("span");
      type.textContent = {
        adult: "Adult",
        children: "Children",
        trivia: "Bible trivia",
        teaching: "Teaching quiz",
      }[group(row)];
      title.textContent = row.title || "Bible quiz";
      a.append(type, title);
      const saved = progress.get(row.id);
      if (saved) {
        const total = Number(row.questionCount) || saved.answers?.length || 0,
          answered = (saved.answers || []).filter(
            (answer) => Array.isArray(answer) && answer.length > 0,
          ).length;
        const label = document.createElement("span");
        label.className = "lc-quiz-card-progress";
        const score = saved.result,
          correct = Number.isFinite(score?.correct)
            ? score.correct
            : Array.isArray(score?.review)
              ? score.review.filter((item) => item.correct).length
              : null,
          scoreTotal =
            Number.isFinite(score?.total) && score.total > 0
              ? score.total
              : total;
        label.textContent = saved.completed
          ? "Completed" +
            (correct !== null && scoreTotal
              ? " · " + correct + "/" + scoreTotal + " correct"
              : "") +
            (Number.isFinite(score?.percentage)
              ? " · " + score.percentage + "%"
              : "")
          : total
            ? answered + " of " + total + " answered"
            : "In progress";
        a.append(label);
        if (total) {
          const bar = document.createElement("progress");
          bar.max = total;
          bar.value = saved.completed ? total : Math.min(answered, total);
          bar.setAttribute("aria-label", "Quiz progress");
          a.append(bar);
        }
        arrow.textContent = saved.completed
          ? "Review quiz →"
          : "Continue quiz →";
      } else arrow.textContent = "Start quiz →";
      arrow.className = "lc-quiz-card-action";
      a.append(arrow);
      list.append(a);
    }
    status.textContent = filtered.length
      ? ""
      : rows.length
        ? "No matching quizzes."
        : "No quizzes are available yet.";
  }
  function localProgress(id, uid) {
    try {
      const state = JSON.parse(
        window.localStorage.getItem(
          "lc-quiz-v1:" + encodeURIComponent(uid || "device") + ":" + id,
        ),
      );
      return state && typeof state === "object" ? state : null;
    } catch {
      return null;
    }
  }
  async function load() {
    loading.hidden = false;
    const ticket = ++revision;
    rows = [];
    progress = new Map();
    list.replaceChildren();
    status.textContent = "Loading quizzes…";
    try {
      await api.ready;
      const result = await api.learning({});
      if (disposed || ticket !== revision) return;
      rows = (Array.isArray(result?.resources) ? result.resources : []).filter(
        (row) =>
          row.kind === "Quiz" && /^[a-zA-Z0-9_-]{1,100}$/.test(row.id || ""),
      );
      const user = services.session.state.user,
        uid = user && !user.isAnonymous ? user.uid : null;
      let remote = [];
      if (uid && typeof api.quizActivity === "function") {
        try {
          const result = await api.quizActivity({ action: "history" });
          remote = Array.isArray(result?.rows) ? result.rows : [];
        } catch {}
      }
      if (disposed || ticket !== revision) return;
      const remoteById = new Map(
        remote
          .filter((entry) => entry?.resource?.id)
          .map((entry) => [entry.resource.id, entry]),
      );
      for (const row of rows) {
        const local = localProgress(row.id, uid),
          cloud = remoteById.get(row.id),
          version = row.version || 1,
          validLocal = local?.version === version ? local : null,
          validCloud = cloud?.version === version ? cloud : null;
        let chosen = validCloud || validLocal;
        if (
          validCloud &&
          validLocal &&
          validLocal.attemptId === validCloud.attemptId &&
          ((validLocal.localOnlyResult && validLocal.completed) ||
            (!validCloud.completed &&
              Number(validLocal.updatedAt) > Number(validCloud.updatedAt || 0)))
        )
          chosen = validLocal;
        if (chosen) progress.set(row.id, chosen);
      }
      loading.hidden = true;
      render();
    } catch {
      if (!disposed && ticket === revision) {
        loading.hidden = true;
        status.textContent = "Quizzes are unavailable. Please try again.";
      }
    }
  }
  search.oninput = category.onchange = render;
  return {
    element: root,
    activate() {
      unsubscribe = services.session.subscribe((state) => {
        const key =
          state.status === "member"
            ? "member:" + state.user.uid
            : state.user?.uid
              ? "user:" + state.user.uid
              : "public";
        if (["loading", "verifying"].includes(state.status)) {
          loading.hidden = false;
          ++revision;
          owner = null;
          rows = [];
          progress = new Map();
          list.replaceChildren();
          status.textContent = "Checking access…";
          return;
        }
        if (owner !== key) {
          owner = key;
          void load();
        }
      });
    },
    dispose() {
      disposed = true;
      ++revision;
      unsubscribe?.();
      search.oninput = category.onchange = null;
    },
  };
}
