import { setupAdminStreamMessages } from "./admin-stream-messages.mjs?v=1";
export function setupAdminStreamIssues({
  document,
  window,
  api = () => globalThis.LightCityMembers,
}) {
  const list = document.getElementById("admin-stream-reports");
  if (!list) return;
  setupAdminStreamMessages({ document, window, api });
  let version = 0,
    flight = false;
  const status = document.getElementById("admin-stream-report-status");
  const attention = (active) =>
    document
      .getElementById("admin-stream-report-panel")
      ?.setAttribute("data-report-alert", String(active));
  async function load() {
    if (flight) return;
    const ticket = ++version;
    const uid = api()?.user?.uid;
    if (!uid) {
      list.replaceChildren();
      attention(false);
      status.textContent = "";
      void window.LightCityDesktop?.syncReports({ uid: null, reports: [] });
      return;
    }
    flight = true;
    try {
      const result = await api().getStreamReports();
      if (ticket !== version || api()?.user?.uid !== uid) return;
      const active = result.reports.filter((r) => !r.resolved);
      list.replaceChildren();
      attention(active.length > 0);
      await window.LightCityDesktop?.syncReports({ uid, reports: active });
      status.textContent = active.length
        ? active.length + " stream reports"
        : "No unresolved stream reports.";
      for (const report of active) {
        const row = document.createElement("article");
        row.className = "studio-stream-report";
        const heading = document.createElement("h3");
        heading.textContent =
          (report.privateTest ? "Private test · " : "") +
          (report.replyTo
            ? "Private follow-up"
            : report.issue === "message"
              ? "Question, answer or message"
              : report.issue === "ended"
                ? "Stream ended — confirmed"
                : report.issue === "no-sound"
                  ? "No sound on the stream"
                  : "Speaker volume too low");
        row.appendChild(heading);
        const text = document.createElement("p");
        text.textContent = report.title;
        row.appendChild(text);
        if (report.sender) {
          const sender = document.createElement("p");
          sender.className = "studio-stream-sender";
          sender.textContent =
            "From: " +
            report.sender.name +
            (report.sender.source === "account"
              ? " · Account name"
              : " · Visitor-provided name");
          row.appendChild(sender);
        }
        if (report.replyToMessage) {
          const context = document.createElement("p");
          context.className = "muted studio-stream-reply-context";
          context.textContent =
            "In reply to your message: " + report.replyToMessage;
          row.appendChild(context);
        }
        if (report.message) {
          const message = document.createElement("p");
          message.className = "studio-stream-message";
          message.textContent = report.message;
          row.appendChild(message);
        }
        if (report.lastReply) {
          const reply = document.createElement("p");
          reply.className = "muted";
          reply.textContent =
            (report.lastReply.audience === "sender"
              ? "Last private reply: "
              : "Last message to everyone: ") + report.lastReply.message;
          row.appendChild(reply);
        }
        if (report.issue !== "message" && report.senders?.length > 1) {
          const senders = document.createElement("p");
          senders.className = "muted";
          senders.textContent =
            "Reported by: " +
            report.senders
              .map((s) => s.name + (s.source === "visitor" ? " (visitor)" : ""))
              .join(", ");
          row.appendChild(senders);
        }
        const detail = document.createElement("p");
        detail.className = "muted";
        detail.textContent =
          new Date(report.createdAt).toLocaleString() +
          " · " +
          report.count +
          " report(s)" +
          (report.delivery === "no-devices"
            ? " · Register your admin devices to receive pop-up alerts."
            : "");
        row.appendChild(detail);
        const actions = document.createElement("div");
        actions.className = "studio-row-actions";
        const reply = document.createElement("button");
        reply.type = "button";
        reply.textContent = "Reply";
        reply.addEventListener("click", () =>
          window.dispatchEvent(
            new CustomEvent("lightcity-stream-reply", { detail: report }),
          ),
        );
        actions.appendChild(reply);
        const link = document.createElement("a");
        link.href =
          (report.privateTest ? "/Admin/?test=" : "/Watch/?v=") +
          report.videoId;
        link.textContent = report.privateTest
          ? "Open private test"
          : "Open stream";
        link.target = "_blank";
        link.rel = "noopener";
        actions.appendChild(link);
        const done = document.createElement("button");
        done.type = "button";
        done.textContent = "Mark handled";
        done.onclick = async () => {
          done.disabled = true;
          try {
            await api().resolveStreamReport(report.id);
            window.dispatchEvent(new Event("lightcity-stream-reports-changed"));
            await load();
          } catch {
            status.textContent = "Could not update the report. Please retry.";
            done.disabled = false;
          }
        };
        actions.appendChild(done);
        row.appendChild(actions);
        list.appendChild(row);
      }
    } catch (error) {
      if (ticket === version) {
        status.textContent =
          "Reports could not refresh. Existing reports are kept; retrying shortly.";
        if (
          ["functions/permission-denied", "functions/unauthenticated"].includes(
            error?.code,
          )
        ) {
          list.replaceChildren();
          attention(false);
          void window.LightCityDesktop?.syncReports({ uid: null, reports: [] });
        }
      }
    } finally {
      flight = false;
    }
  }
  document
    .getElementById("admin-stream-report-refresh")
    .addEventListener("click", () => void load());
  window.addEventListener("lightcity-members-changed", () => {
    version++;
    list.replaceChildren();
    attention(false);
    void window.LightCityDesktop?.syncReports({ uid: null, reports: [] });
    void Promise.resolve(api()?.ready).then(load);
  });
  window.addEventListener(
    "lightcity-stream-reports-changed",
    () => void load(),
  );
  window.addEventListener("focus", () => void load());
  document.addEventListener?.("visibilitychange", () => {
    if (document.visibilityState === "visible") void load();
  });
  const timer = setInterval(() => {
    if (window.LightCityDesktop || document.visibilityState !== "hidden")
      void load();
  }, 10000);
  timer.unref?.();
  window.addEventListener("pagehide", (e) => {
    if (!e.persisted) clearInterval(timer);
  });
  void Promise.resolve(api()?.ready).then(load);
  return { load };
}
if (typeof document !== "undefined")
  setupAdminStreamIssues({ document, window });
