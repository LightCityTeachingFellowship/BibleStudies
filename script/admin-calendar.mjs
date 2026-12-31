export function setupCalendarAdmin({
  document,
  window,
  api = () => globalThis.LightCityMembers,
}) {
  const get = (id) => document.getElementById(id),
    form = get("admin-calendar-form"),
    list = get("admin-calendar-list"),
    status = get("admin-calendar-status");
  if (!form || !list || !status) return;
  const field = (name) => form.elements.namedItem(name),
    node = (tag, text) => {
      const n = document.createElement(tag);
      if (text) n.textContent = text;
      return n;
    };
  let rows = [],
    owner = "",
    ticket = 0,
    busy = false;
  const reminders = field("reminders");
  const reminderDetails = get("admin-calendar-reminder-details");
  const schedulesReminders = () => ["members", "both"].includes(reminders.value);
  function updateReminderFields() {
    const enabled = schedulesReminders();
    reminderDetails.hidden = !enabled;
    field("time").required = enabled;
  }
  reminders.addEventListener("change", updateReminderFields);
  function reset() {
    form.reset();
    updateReminderFields();
    field("id").value = "";
    field("revision").value = "";
    field("visibility").value = "members";
    get("admin-calendar-form-title").textContent = "Add an event";
  }
  function render() {
    list.replaceChildren();
    if (!rows.length) {
      list.append(node("p", "No events have been added yet."));
      return;
    }
    for (const event of rows) {
      const card = node("article");
      card.className = "studio-panel";
      card.append(
        node("strong", event.title),
        node(
          "p",
          event.date +
            (event.time ? " · " + event.time + " Nigeria time" : "") +
            " · " +
            (event.visibility === "public" ? "Public" : "Members only"),
        ),
      );
      if (event.description) card.append(node("p", event.description));
      const edit = node("button", "Edit event");
      edit.type = "button";
      edit.onclick = () => {
        for (const key of [
          "id",
          "revision",
          "title",
          "date",
          "time",
          "thumbnailUrl",
          "description",
          "keywords",
          "visibility",
        ])
          field(key).value = event[key] || "";
        field("thumbnail").value = "";
        reminders.value = event.reminders === true ? "members" : "none";
        updateReminderFields();
        get("admin-calendar-form-title").textContent = "Edit event";
        field("title").focus();
      };
      const remove = node("button", "Delete event");
      remove.type = "button";
      remove.onclick = async () => {
        if (busy) return;
        if (!window.confirm("Delete “" + event.title + "” from the calendar?"))
          return;
        busy = true;
        remove.disabled = true;
        try {
          await api().manageCalendarEvents({
            action: "delete",
            id: event.id,
            revision: event.revision,
          });
          if (field("id").value === event.id) reset();
          busy = false;
          await load();
          status.textContent = "Event deleted.";
        } catch (error) {
          status.textContent = error?.message || "Could not delete event.";
          busy = false;
          remove.disabled = false;
        }
      };
      const actions = node("div");
      actions.className = "studio-row-actions";
      actions.append(edit, remove);
      card.append(actions);
      list.append(card);
    }
  }
  async function load() {
    if (busy) return;
    busy = true;
    const current = ++ticket;
    status.textContent = "Loading events…";
    try {
      await api()?.ready;
      const uid = api()?.user?.uid;
      if (!uid) throw Error("Sign in to Studio first.");
      const result = await api().manageCalendarEvents({ action: "list" });
      if (current !== ticket || uid !== api()?.user?.uid) return;
      owner = uid;
      rows = result.events || [];
      render();
      status.textContent = rows.length + " events";
    } catch (error) {
      if (current === ticket)
        status.textContent =
          error?.message || "Could not load calendar events.";
    } finally {
      if (current === ticket) busy = false;
    }
  }
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    busy = true;
    const uid = api()?.user?.uid,
      current = ++ticket,
      button = get("admin-calendar-save");
    button.disabled = true;
    status.textContent = "Saving event…";
    try {
      const notifyNow = ["now", "both"].includes(reminders.value);
      if (notifyNow && !window.confirm("Save this event and notify members now?")) {
        status.textContent = "";
        return;
      }
      const event = {};
      for (const key of [
        "id",
        "revision",
        "title",
        "date",
        "time",
        "thumbnailUrl",
        "description",
        "keywords",
        "visibility",
      ])
        event[key] = field(key).value.trim();
      event.reminders = schedulesReminders();
      if (event.reminders && !event.time) throw Error("Choose a start time to send reminders.");
      const thumbnail = field("thumbnail").files[0];
      if (thumbnail) {
        if (thumbnail.size > 400000 || !["image/png", "image/jpeg", "image/webp"].includes(thumbnail.type))
          throw Error("Choose a PNG, JPEG or WebP image smaller than 400 KB.");
        const base64 = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = () => reject(Error("Could not read the thumbnail."));
          reader.onload = () => resolve(String(reader.result).split(",")[1]);
          reader.readAsDataURL(thumbnail);
        });
        const uploaded = await api().manageNotifications({ action: "image", base64 });
        field("thumbnailUrl").value = event.thumbnailUrl = uploaded.url;
        field("thumbnail").value = "";
      }
      const result = await api().manageCalendarEvents({ action: "save", event, notifyNow });
      if (current !== ticket || uid !== api()?.user?.uid) return;
      reset();
      busy = false;
      await load();
      status.textContent = result.notification === "preview" ? "Event saved. Notification available in the local reminder preview." :
        result.notification === "queued" ? "Event saved. The notification is queued for retry." :
        result.notification === "failed" ? "Event saved. The notification could not be queued." :
        notifyNow ? "Event saved and notification submitted." : "Event saved.";
    } catch (error) {
      if (current === ticket)
        status.textContent = error?.message || "Could not save event.";
    } finally {
      if (current === ticket) {
        busy = false;
        button.disabled = false;
      } else button.disabled = false;
    }
  };
  get("admin-calendar-manage").onclick = (event) => {
    event.preventDefault();
    get("admin-calendar-list-title").focus();
  };
  get("admin-calendar-cancel").onclick = reset;
  get("admin-calendar-reload").onclick = () => void load();
  document
    .querySelectorAll('[data-studio-route="calendar"]')
    .forEach((link) => link.addEventListener("click", () => void load()));
  window.addEventListener("lightcity-members-changed", () => {
    if (owner && owner !== api()?.user?.uid) {
      ++ticket;
      owner = "";
      rows = [];
      busy = false;
      reset();
      list.replaceChildren();
      status.textContent = "";
    }
    if (!owner && api()?.user?.uid && window.location.hash === "#calendar") void load();
  });
  updateReminderFields();
  if (window.location.hash === "#calendar") void load();
  return { load };
}
if (typeof document !== "undefined") setupCalendarAdmin({ document, window });
