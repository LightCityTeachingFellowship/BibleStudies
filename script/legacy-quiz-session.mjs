import { createQuizSession } from "./quiz-session.mjs";
const api = () => globalThis.LightCityMembers,
  board = document.querySelector(".QandA-Board>ol");
if (board) {
  const items = [...board.children],
    tools = document.createElement("div");
  tools.className = "lc-quiz-sync";
  const status = document.createElement("p"),
    save = document.createElement("button"),
    restart = document.createElement("button");
  save.type = restart.type = "button";
  save.textContent = "Save quiz for later";
  restart.textContent = "Start a new attempt";
  tools.append(save, restart, status);
  document
    .querySelector("#settingsContent .settingsContentInner")
    ?.append(tools);
  let session,
    epoch = 0,
    ready = false,
    submitting = false;
  const options = (q) =>
    [...q.querySelector("ul").children].filter((n) => n.matches("li.option"));
  function capture() {
    if (!ready || session.state.completed) return;
    const answers = items.map((q) =>
      q.querySelector("ul").hasAttribute("confirmed")
        ? options(q).flatMap((o, i) =>
            o.style.background === window.optSelectedBackground ? [i] : [],
          )
        : [],
    );
    session.update(answers, Math.max(0, (window.slideIndex || 1) - 1));
    if (
      answers.every((a) => a.length) &&
      document.getElementById("quizResult-section").style.display === "grid" &&
      !submitting
    ) {
      submitting = true;
      session
        .submit()
        .then(() => {
          status.textContent = window.LightCityClassicQuiz?.preview
            ? "Preview completed. No score was saved."
            : "Completed. Your score is saved in My Library.";
        })
        .catch((e) => {
          status.textContent = e.message;
        })
        .finally(() => {
          submitting = false;
        });
    }
  }
  function restore(state) {
    items.forEach((q) => {
      q.querySelector(".insertedDiv")?.classList.remove("collapsible");
      q.querySelector(":scope > ul")?.classList.remove("content");
    });
    document.getElementById("poorPerPopup").style.display = "none";
    document
      .querySelectorAll("#resultImgContainer > img,#resultImgContainer > h5")
      .forEach((n) => n.remove());
    window.passedQuestionsArray = [];
    window.failedQuestionsArray = [];
    window.passFailSequenceArray = [];
    window.previousClickedULArray = [];
    items.forEach((q, i) => {
      const ul = q.querySelector("ul"),
        opts = options(q),
        chosen = state.answers[i] || [];
      ul.removeAttribute("confirmed");
      q.removeAttribute("rightorwrong");
      opts.forEach((o) => {
        o.style.background = "";
        const span = o.querySelector("span.insertedSpan");
        span.style.background = "";
        span.style.borderRight = "";
        span.style.color = "";
        span
          .querySelectorAll(".imgSizeRight,.imgSizeWrong")
          .forEach((n) => n.remove());
      });
      ul.setAttribute("availablechances", ul.getAttribute("maxchances"));
      if (!chosen.length) return;
      ul.setAttribute("confirmed", "yes");
      let correct = true;
      opts.forEach((o, j) => {
        const span = o.querySelector("span.insertedSpan"),
          right = !!span.querySelector("strong");
        if (chosen.includes(j)) {
          o.style.background = window.optSelectedBackground;
          span.style.borderRight = window.rightBorder;
          span.style.background = right
            ? window.rightAnswerBackground
            : window.wrongAnswerBackground;
          span.style.color = "white";
        } else if (right) {
          span.style.background = window.rightAnswerBackground;
          span.style.color = "white";
        }
        if (right !== chosen.includes(j)) correct = false;
      });
      q.setAttribute("rightorwrong", correct ? "1" : "0");
      (correct
        ? window.passedQuestionsArray
        : window.failedQuestionsArray
      ).push(q);
      window.passFailSequenceArray.push(correct ? "pass" : "fail");
      window.previousClickedULArray.push(ul);
    });
    window.slideIndex = Math.min(items.length, Math.max(1, state.question + 1));
    window.notLastQuestion = window.slideIndex < items.length ? 1 : 0;
    document.getElementById("QandA-section").style.display = "";
    document.getElementById("CorrectedAnswers-section").style.display = "none";
    document.querySelector(".corAnswers-Board").replaceChildren();
    window.showNextOrPrevQuestion(window.slideIndex);
    const confirmed = items[window.slideIndex - 1]
      .querySelector("ul")
      .hasAttribute("confirmed");
    document.getElementById("confirmButton").innerText = confirmed
      ? "Next"
      : "Confirm";
    window.greyOutOFF(document.getElementById("confirmButton"));
    document.getElementById("quizResult-section").style.display = "none";
  }
  async function load() {
    const ticket = ++epoch;
    ready = false;
    session?.dispose();
    try {
      await api()?.ready;
      const index = window.LightCityClassicQuiz
          ? []
          : await fetch("/data/quiz-index.json").then((r) => {
              if (!r.ok) throw Error("Quiz index unavailable");
              return r.json();
            }),
        quiz =
          window.LightCityClassicQuiz ||
          index.find(
            (q) => decodeURI(q.legacyUrl) === decodeURI(location.pathname),
          );
      if (!quiz) throw Error("Quiz progress is not available for this page.");
      if (ticket !== epoch) return;
      const preview = quiz.preview === true,
        owner =
          !preview && api().user && !api().user.isAnonymous
            ? api().user.uid
            : null;
      const sessionApi = preview
        ? () => ({
            learning: (data) =>
              api().learning({ ...data, id: quiz.id, preview: true }),
          })
        : api;
      save.hidden = preview;
      session = createQuizSession({
        id: preview ? "preview-" + quiz.id : quiz.id,
        version: quiz.version,
        count: items.length,
        api: sessionApi,
        storage: localStorage,
        owner,
        changed: (_, error) => {
          if (error)
            status.textContent =
              "Saved on this device. Account sync needs a retry.";
        },
      });
      await session.load();
      if (ticket !== epoch) return;
      restore(session.state);
      ready = true;
      save.textContent = session.state.saved
        ? "Remove saved quiz"
        : "Save quiz for later";
      status.textContent = session.state.completed
        ? "Previous score: " +
          session.state.result.percentage +
          "%. Start a new attempt to try again."
        : owner
          ? "Progress and scores sync with your account."
          : "Progress is kept on this device.";
    } catch (e) {
      status.textContent = e.message;
    }
  }
  save.onclick = async () => {
    if (!ready) return;
    try {
      await session.save(!session.state.saved);
      save.textContent = session.state.saved
        ? "Remove saved quiz"
        : "Save quiz for later";
    } catch (e) {
      status.textContent = e.message;
    }
  };
  restart.onclick = async () => {
    if (!ready) return;
    await session.restart();
    restore(session.state);
    status.textContent = "New attempt started.";
  };
  document
    .querySelectorAll('[onclick=\"window.location.reload()\"]')
    .forEach((n) => {
      if (n.closest("#settingsContent")) n.hidden = true;
      n.removeAttribute("onclick");
      n.onclick = () => restart.click();
    });
  document.addEventListener("click", () => queueMicrotask(capture));
  window.addEventListener("lightcity-members-changed", () => void load());
  window.addEventListener(
    "pagehide",
    () => void session?.flush().catch(() => {}),
  );
  void load();
}
