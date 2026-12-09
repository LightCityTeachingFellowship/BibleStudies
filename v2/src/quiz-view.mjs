import { legacyQuizExplanations } from "./quiz-explanations.mjs";
import { createViewLoading } from "./view-loading.mjs";
import { createQuizSession } from "/script/quiz-session-v2.mjs";
import { startQuizConfetti } from "./quiz-confetti.mjs";
import { quizPerformance } from "./quiz-performance.mjs";
export function createQuizView({ document, url, api, services }) {
  const root = document.createElement("section"),
    heading = document.createElement("h1"),
    status = document.createElement("p"),
    board = document.createElement("div"),
    actions = document.createElement("div");
  heading.textContent = "Bible quiz";
  status.setAttribute("role", "status");
  status.textContent = "Loading quiz…";
  root.append(heading, status, board, actions);
  const loading = createViewLoading(document, "Opening quiz…");
  root.append(loading);
  const id = url.searchParams.get("id"),
    preview = url.searchParams.get("preview") === "1";
  let epoch = 0,
    session = null,
    resource = null,
    unsubscribe,
    ownerKey = null,
    disposed = false;
  const button = (label, fn) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.onclick = fn;
    return b;
  };
  function showRules() {
    const dialog = document.createElement("dialog"),
      title = document.createElement("h2"),
      body = document.createElement("div"),
      close = button("Close", () => dialog.close());
    dialog.className = "lc-quiz-dialog lc-quiz-rules";
    title.textContent = "Quiz rules";
    body.textContent = "Loading quiz rules…";
    dialog.append(title, body, close);
    dialog.addEventListener("close", () => dialog.remove(), { once: true });
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
    root.append(dialog);
    dialog.showModal();
    void fetch("/Rules/?lc-legacy=1")
      .then((response) => {
        if (!response.ok) throw Error("Rules unavailable");
        return response.text();
      })
      .then((html) => {
        if (!dialog.isConnected) return;
        const original = new DOMParser()
          .parseFromString(html, "text/html")
          .querySelector(".aboutRules");
        if (!original) throw Error("Rules unavailable");
        const copy = document.importNode(original, true);
        for (const node of copy.querySelectorAll(
          "script,style,iframe,object,embed,form,link,meta",
        ))
          node.remove();
        for (const node of [copy, ...copy.querySelectorAll("*")]) {
          for (const attr of [...node.attributes])
            if (/^on/i.test(attr.name) || attr.name === "style")
              node.removeAttribute(attr.name);
          if (node.tagName === "IMG")
            node.replaceWith(document.createTextNode(node.alt || "settings"));
          if (node.tagName === "A")
            node.replaceWith(document.createTextNode(node.textContent));
        }
        body.replaceChildren(copy);
      })
      .catch(() => {
        if (dialog.isConnected)
          body.textContent =
            "Quiz rules could not load. Please check your connection and try again.";
      });
  }

  let reviewing = false,
    checked = {},
    fontSize = 100,
    fontFamily = "Inter",
    pending = false,
    music = null,
    musicOn = false,
    answerLimits = [],
    stopConfetti = null;
  root.className = "lc-quiz";
  board.className = "lc-quiz-board";
  actions.className = "lc-quiz-actions";
  const sound = (name) => {
    try {
      const a = new Audio("/audio/" + name);
      a.volume = 0.5;
      void a.play().catch(() => {});
    } catch {}
  };
  const syncMusic = () => {
    if (!musicOn) {
      music?.pause();
      return;
    }
    music = music || new Audio();
    music.loop = true;
    music.volume = 0.2;
    const track = session?.state.completed
      ? "/audio/categorySound.mp3"
      : "/audio/BG-Track4.mp3";
    const changed =
      !music.src || new URL(music.src, document.baseURI).pathname !== track;
    if (changed) music.src = track;
    if (changed || music.paused)
      void music.play().catch(() => {
        musicOn = false;
        music?.pause();
        const control = root.querySelector("[data-quiz-music]");
        if (control) control.textContent = "Music: Off";
      });
  };
  const go = (n) => {
    sound("clickSound.mp3");
    session.update(session.state.answers, n);
    render();
  };
  function optionExplanation(question, index, checkedResult) {
    if (!checkedResult) return null;
    const legacy = legacyQuizExplanations[id]?.[question]?.options?.[index];
    const normalize = (value) =>
      String(value || "")
        .replace(/\s+/g, " ")
        .trim();
    if (
      legacy &&
      normalize(legacyQuizExplanations[id][question].prompt) ===
        normalize(resource.questions[question].prompt) &&
      normalize(legacy.option) ===
        normalize(resource.questions[question].options[index])
    )
      return legacy.paragraphs;
    const direct = checkedResult.optionExplanations?.[index];
    if (typeof direct === "string" && direct.trim()) return [direct];
    if (checkedResult.correctAnswers?.includes(index)) {
      const notes = [checkedResult.explanation, checkedResult.reference].filter(
        (value) => typeof value === "string" && value.trim(),
      );
      if (notes.length) return notes;
    }
    return null;
  }
  function explanationPopup(paragraphs) {
    const dialog = document.createElement("dialog"),
      title = document.createElement("h2"),
      close = button("Close", () => dialog.close());
    dialog.className = "lc-quiz-dialog lc-quiz-explanation-dialog";
    title.textContent = "Explanation";
    dialog.append(title);
    for (const text of paragraphs) {
      const p = document.createElement("p");
      p.textContent = text;
      dialog.append(p);
    }
    dialog.append(close);
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener("close", () => dialog.remove());
    root.append(dialog);
    dialog.showModal();
  }
  function render() {
    if (disposed || !resource || !session) return;
    stopConfetti?.();
    stopConfetti = null;
    syncMusic();
    const state = session.state,
      index = Math.min(
        resource.questions.length - 1,
        Math.max(0, state.question || 0),
      );
    board.replaceChildren();
    actions.replaceChildren();
    root.style.setProperty("--quiz-font-scale", fontSize / 100);
    root.style.setProperty("--quiz-font-family", fontFamily);
    heading.textContent = resource.title;
    root.classList.add("lc-quiz-ready");
    const top = document.createElement("div");
    top.className = "lc-quiz-top";
    const back = document.createElement("a");
    back.href = "/v2/quizzes/";
    back.textContent = "New quiz";
    const settings = button("⚙", () => {
      const dialog = document.createElement("dialog");
      dialog.className = "lc-quiz-dialog";
      const title = document.createElement("h2");
      title.textContent = "Quiz settings";
      const family = document.createElement("select");
      family.setAttribute("aria-label", "Font family");
      for (const name of ["Inter", "Outfit", "Arial", "Georgia", "Verdana"]) {
        const option = document.createElement("option");
        option.value = name;
        option.textContent = name;
        option.selected = name === fontFamily;
        family.append(option);
      }
      family.onchange = () => {
        fontFamily = family.value;
        root.style.setProperty("--quiz-font-family", fontFamily);
      };
      const size = document.createElement("div");
      size.className = "lc-quiz-font-controls";
      const minus = button("A−", () => {
          fontSize = Math.max(80, fontSize - 10);
          root.style.setProperty("--quiz-font-scale", fontSize / 100);
        }),
        plus = button("A+", () => {
          fontSize = Math.min(150, fontSize + 10);
          root.style.setProperty("--quiz-font-scale", fontSize / 100);
        });
      minus.setAttribute("aria-label", "Decrease font size");
      plus.setAttribute("aria-label", "Increase font size");
      size.append(minus, plus);
      const musicButton = button(musicOn ? "Music: On" : "Music: Off", () => {
        musicOn = !musicOn;
        syncMusic();
        musicButton.textContent = musicOn ? "Music: On" : "Music: Off";
      });
      musicButton.dataset.quizMusic = "";
      const appearance = button(
        document.documentElement.dataset.theme === "dark"
          ? "Switch to light mode"
          : "Switch to dark mode",
        () => {
          document.getElementById("theme")?.click();
          appearance.textContent =
            document.documentElement.dataset.theme === "dark"
              ? "Switch to light mode"
              : "Switch to dark mode";
        },
      );
      const home = document.createElement("a");
      home.href = "/v2/";
      home.textContent = "← LightCity homepage";
      const close = button("Close", () => dialog.close());
      dialog.append(
        title,
        document.createTextNode("Font family"),
        family,
        document.createTextNode("Font size"),
        size,
        appearance,
        musicButton,
        button("Quiz rules", showRules),
        home,
      );
      if (!preview) {
        const save = button(
          state.saved ? "Remove saved quiz" : "Save quiz for later",
          () =>
            void session
              .save(!session.state.saved)
              .then(() => {
                save.textContent = session.state.saved
                  ? "Remove saved quiz"
                  : "Save quiz for later";
              })
              .catch(fail),
        );
        dialog.append(save);
      }
      dialog.append(close);
      dialog.addEventListener("click", (e) => {
        if (e.target === dialog) dialog.close();
      });
      dialog.addEventListener("close", () => dialog.remove());
      root.append(dialog);
      dialog.showModal();
    });
    settings.setAttribute("aria-label", "Quiz settings");
    top.append(back, settings);
    board.append(top);
    if (state.completed) {
      if (reviewing) {
        const h = document.createElement("h2");
        h.textContent = "Review answers";
        board.append(h);
        resource.questions.forEach((q, i) => {
          const card = document.createElement("article");
          card.className = "lc-quiz-review";
          const title = document.createElement("h3");
          title.textContent = i + 1 + ". " + q.prompt;
          card.append(title);
          const result = state.result?.review?.[i];
          q.options.forEach((text, j) => {
            const row = document.createElement("p");
            row.textContent =
              (result?.correctAnswers?.includes(j)
                ? "✓ "
                : result?.answers?.includes(j)
                  ? "✕ "
                  : "") + text;
            if (result?.correctAnswers?.includes(j))
              row.className = "lc-quiz-correct";
            else if (result?.answers?.includes(j))
              row.className = "lc-quiz-wrong";
            card.append(row);
          });
          if (result?.explanation || result?.reference) {
            const notes = document.createElement("p");
            notes.textContent = [result.explanation, result.reference]
              .filter(Boolean)
              .join(" · ");
            card.append(notes);
          }
          board.append(card);
        });
        actions.append(
          button("Back to results", () => {
            reviewing = false;
            render();
          }),
        );
        return;
      }
      const result = state.result || {},
        pct = Number(result.percentage) || 0,
        review = result.review || [],
        correct = result.correct ?? review.filter((x) => x.correct).length,
        total = result.total ?? resource.questions.length;
      const performance = quizPerformance(correct, total);
      const card = document.createElement("div");
      card.className = "lc-quiz-result";
      const title = document.createElement("h2");
      title.textContent = "Quiz completed";
      const trophy = document.createElement("img");
      trophy.className = "lc-quiz-trophy";
      trophy.src = "/images/" + performance.image;
      trophy.alt = performance.label.includes("Poor") ? "" : "Trophy";
      const report = document.createElement("h3");
      report.className = "lc-quiz-performance";
      report.textContent = performance.label;
      const score = document.createElement("p");
      score.className = "lc-quiz-score";
      score.textContent = pct + "%";
      const detail = document.createElement("p");
      detail.textContent =
        correct + " correct · " + (total - correct) + " incorrect";
      card.append(title, trophy, report, score, detail);
      board.append(card);
      if (
        performance.celebrate &&
        !matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        const confetti = document.createElement("div");
        confetti.className = "lc-quiz-confetti";
        confetti.style.position = "fixed";
        confetti.setAttribute("aria-hidden", "true");
        board.append(confetti);
        stopConfetti = startQuizConfetti(confetti);
      }
      actions.append(
        button("Redo quiz", () => {
          checked = {};
          reviewing = false;
          void session.restart().then(render).catch(fail);
        }),
        button("Review answers", () => {
          reviewing = true;
          render();
        }),
      );
      const next = document.createElement("a");
      next.href = "/v2/quizzes/";
      next.textContent = "New quiz";
      actions.append(next);
      const quizName = document.createElement("span");
      quizName.className = "lc-quiz-name";
      quizName.textContent = resource.title;
      actions.prepend(quizName);
      return;
    }
    const q = resource.questions[index],
      progress = document.createElement("p");
    progress.className = "lc-quiz-progress";
    progress.textContent =
      "Question " + (index + 1) + "/" + resource.questions.length;
    const nav = document.createElement("div");
    nav.className = "lc-quiz-nav";
    const prev = button("‹ Prev", () => go(index - 1)),
      next = button("Next ›", () => go(index + 1));
    prev.disabled = index === 0;
    next.disabled = index === resource.questions.length - 1;
    nav.append(prev, next);
    top.append(nav);
    const progressRow = document.createElement("div");
    progressRow.className = "lc-quiz-progress-row";
    progressRow.append(progress);
    board.append(progressRow);
    if (q.hint || q.multiple) {
      const hint = button("", () => {
        const dialog = document.createElement("dialog"),
          p = document.createElement("p"),
          close = button("Close", () => dialog.close());
        dialog.className = "lc-quiz-dialog";
        p.textContent =
          q.hint || (q.multiple ? "This question has multiple answers." : "");
        dialog.append(p, close);
        dialog.addEventListener("click", (e) => {
          if (e.target === dialog) dialog.close();
        });
        dialog.addEventListener("close", () => dialog.remove());
        root.append(dialog);
        dialog.showModal();
      });
      hint.className = "lc-quiz-hint";
      hint.setAttribute("aria-label", "Show hint");
      const img = document.createElement("img");
      img.src = "/images/Hint17.svg";
      img.alt = "";
      hint.append(img);
      progressRow.append(hint);
    }
    const grid = document.createElement("div");
    grid.className = "lc-quiz-question-grid";
    const label = document.createElement("h2");
    label.className = "lc-quiz-question";
    label.textContent = q.prompt;
    const form = document.createElement("fieldset");
    form.className = "lc-quiz-options";
    const legend = document.createElement("legend");
    legend.textContent = q.multiple
      ? "Select all answers that apply"
      : "Select an answer";
    form.append(legend);
    q.options.forEach((option, i) => {
      const row = document.createElement("label"),
        input = document.createElement("input"),
        letter = document.createElement("span");
      input.type = "checkbox";
      input.name = "quiz-answer-" + index;
      input.checked = (state.answers[index] || []).includes(i);
      input.disabled = pending || !!checked[index];
      if (checked[index]?.correctAnswers?.includes(i))
        row.classList.add("lc-quiz-option-correct");
      else if (checked[index]?.answers?.includes(i))
        row.classList.add("lc-quiz-option-wrong");
      letter.className = "lc-quiz-letter";
      letter.textContent = String.fromCharCode(65 + i);
      input.onchange = () => {
        sound("clickSound.mp3");
        delete checked[index];
        const answers = session.state.answers.map((a) => [...a]);
        if (q.multiple) {
          const chosen = new Set(answers[index]);
          if (input.checked && chosen.size >= answerLimits[index]) {
            input.checked = false;
            status.textContent =
              "You can select up to " + answerLimits[index] + " answers.";
            return;
          }
          if (input.checked) chosen.add(i);
          else chosen.delete(i);
          answers[index] = [...chosen].sort((a, b) => a - b);
        } else {
          answers[index] = input.checked ? [i] : [];
          for (const other of form.querySelectorAll("input"))
            if (other !== input) other.checked = false;
        }
        session.update(answers, index);
      };
      row.append(input, letter, document.createTextNode(option));
      if (
        checked[index] &&
        !checked[index].unanswered &&
        (checked[index].answers || []).includes(i)
      ) {
        const img = document.createElement("img");
        img.className = "lc-quiz-answer-icon";
        img.alt = "";
        img.src = (checked[index].correctAnswers || []).includes(i)
          ? "/images/correct-gif2.gif"
          : "/images/wrong-gif6.gif";
        row.append(img);
      }
      const explanation = optionExplanation(index, i, checked[index]);
      if (explanation) {
        const explain = button("Explanation", (event) => {
          event.preventDefault();
          event.stopPropagation();
          explanationPopup(explanation);
        });
        explain.className = "lc-quiz-explanation-button";
        explain.setAttribute("aria-label", "Explanation for " + option);
        row.append(explain);
      }
      form.append(row);
    });
    grid.append(label, form);
    board.append(grid);
    const feedback = document.createElement("p");
    feedback.className = "lc-quiz-feedback";
    if (checked[index]) {
      feedback.textContent = checked[index].unanswered
        ? "No answer selected"
        : checked[index].correct
          ? "Correct!"
          : "Incorrect";
      feedback.classList.add(
        checked[index].correct ? "lc-quiz-correct" : "lc-quiz-wrong",
      );
    }
    actions.append(feedback);
    actions.append(
      button(
        pending
          ? "Checking…"
          : checked[index]
            ? index < resource.questions.length - 1
              ? "Next"
              : "Finish quiz"
            : "Confirm",
        async () => {
          if (pending) return;
          if (checked[index]) {
            if (index < resource.questions.length - 1) {
              go(index + 1);
              return;
            }
            status.textContent = "Submitting…";
            void session
              .submit()
              .then(() => {
                status.textContent = session.state.localOnlyResult
                  ? "Result saved on this device."
                  : "";
                render();
              })
              .catch(fail);
            return;
          }
          const unanswered = !(session.state.answers[index] || []).length;
          pending = true;
          render();
          try {
            const answers = session.state.answers.map((a) =>
              a.length ? a : [0],
            );
            const response = await api.learning({
              action: "practice",
              id,
              answers,
              ...(preview ? { preview: true } : {}),
            });
            if (disposed) return;
            const result = response?.result?.review?.[index];
            if (!result) throw Error("Could not check this answer.");
            checked[index] = unanswered
              ? { ...result, correct: false, answers: [], unanswered: true }
              : result;
            sound(
              checked[index].correct
                ? "rightAnswerSound2.mp3"
                : "wrongAnswerSound2.mp3",
            );
            status.textContent = unanswered
              ? "No answer selected."
              : result.correct
                ? "Correct answer."
                : "Answer checked.";
          } catch (e) {
            fail(e);
          } finally {
            pending = false;
            if (!disposed) render();
          }
        },
      ),
    );

    const quizName = document.createElement("span");
    quizName.className = "lc-quiz-name";
    quizName.textContent = resource.title;
    actions.prepend(quizName);
  }
  function fail(error) {
    if (!disposed) {
      loading.hidden = true;
      status.textContent =
        error?.message || "The quiz could not be loaded. Please try again.";
    }
  }
  async function load() {
    loading.hidden = false;
    const ticket = ++epoch;
    session?.dispose();
    session = null;
    resource = null;
    heading.textContent = "Bible quiz";
    board.replaceChildren();
    actions.replaceChildren();
    status.textContent = "Loading quiz…";
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id || "")) {
      loading.hidden = true;
      status.textContent = "This quiz link is incomplete.";
      return;
    }
    try {
      await api.ready;
      const result = await api.learning({
        id,
        ...(preview ? { preview: true } : {}),
      });
      if (disposed || ticket !== epoch) return;
      const quiz = result?.resource;
      if (
        quiz?.kind !== "Quiz" ||
        !Array.isArray(quiz.questions) ||
        !quiz.questions.length ||
        quiz.questions.some(
          (q) => !Array.isArray(q.options) || typeof q.prompt !== "string",
        )
      )
        throw Error("This quiz is not available.");
      answerLimits = quiz.questions.map((q) => (q.multiple ? null : 1));
      if (answerLimits.includes(null)) {
        const graded = await api.learning({
          action: "practice",
          id,
          answers: quiz.questions.map(() => [0]),
          ...(preview ? { preview: true } : {}),
        });
        if (disposed || ticket !== epoch) return;
        answerLimits = quiz.questions.map((q, i) =>
          q.multiple ? graded?.result?.review?.[i]?.correctAnswers?.length : 1,
        );
        if (answerLimits.some((n) => !Number.isInteger(n) || n < 1))
          throw Error("Unable to prepare answer selection. Please try again.");
      }
      const state = services.session.state,
        owner =
          !preview && state.user && !state.user.isAnonymous
            ? state.user.uid
            : null;
      let storage;
      try {
        storage = window.localStorage;
      } catch {
        storage = { getItem: () => null, setItem: () => {} };
      }
      const sessionApi = preview
        ? () => ({
            learning: (data) => api.learning({ ...data, id, preview: true }),
          })
        : () => api;
      const next = createQuizSession({
        id: preview ? "preview-" + id : id,
        version: quiz.version || 1,
        count: quiz.questions.length,
        api: sessionApi,
        storage,
        owner,
        changed: (_state, error) => {
          if (error && !disposed)
            status.textContent =
              "Saved on this device. Account sync needs a retry.";
        },
      });
      await next.load();
      if (disposed || ticket !== epoch) {
        next.dispose();
        return;
      }
      session = next;
      resource = quiz;
      loading.hidden = true;
      status.textContent = preview
        ? "Private preview · no score is saved."
        : "";
      render();
    } catch (error) {
      if (!disposed && ticket === epoch) fail(error);
    }
  }
  return {
    element: root,
    activate() {
      document.body.classList.add("lc-v2-quiz-active");
      unsubscribe = services.session.subscribe((state) => {
        if (["loading", "verifying"].includes(state.status)) {
          loading.hidden = false;
          ++epoch;
          session?.dispose();
          session = null;
          resource = null;
          heading.textContent = "Bible quiz";
          board.replaceChildren();
          actions.replaceChildren();
          status.textContent = "Checking access…";
          ownerKey = null;
          return;
        }
        const key =
          state.status === "member"
            ? "member:" + state.user.uid
            : state.user?.uid
              ? "user:" + state.user.uid
              : "device";
        if (key !== ownerKey) {
          ownerKey = key;
          void load();
        }
      });
    },
    dispose() {
      stopConfetti?.();
      stopConfetti = null;
      document.body.classList.remove("lc-v2-quiz-active");
      music?.pause();
      disposed = true;
      ++epoch;
      unsubscribe?.();
      if (session) {
        const current = session;
        void current
          .flush()
          .catch(() => {})
          .finally(() => current.dispose());
      }
    },
  };
}
