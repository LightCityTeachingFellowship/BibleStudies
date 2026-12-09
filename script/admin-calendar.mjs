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
  function reset() {
    form.reset();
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
            " · " +
            (event.visibility === "public" ? "Public" : "Members only"),
        ),
      );
      if (event.description) card.append(node("p", event.description));
      const edit = node("button", "Edit");
      edit.type = "button";
      edit.onclick = () => {
        for (const key of [
          "id",
          "revision",
          "title",
          "date",
          "description",
          "keywords",
          "visibility",
        ])
          field(key).value = event[key] || "";
        get("admin-calendar-form-title").textContent = "Edit event";
        field("title").focus();
      };
      const remove = node("button", "Delete");
      remove.type = "button";
      remove.onclick = async () => {
        if (!window.confirm("Delete “" + event.title + "” from the calendar?"))
          return;
        remove.disabled = true;
        try {
          await api().manageCalendarEvents({
            action: "delete",
            id: event.id,
            revision: event.revision,
          });
          await load();
          status.textContent = "Event deleted.";
        } catch (error) {
          status.textContent = error?.message || "Could not delete event.";
          remove.disabled = false;
        }
      };
      card.append(edit, remove);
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
      const event = {};
      for (const key of [
        "id",
        "revision",
        "title",
        "date",
        "description",
        "keywords",
        "visibility",
      ])
        event[key] = field(key).value.trim();
      await api().manageCalendarEvents({ action: "save", event });
      if (current !== ticket || uid !== api()?.user?.uid) return;
      reset();
      busy = false;
      await load();
      status.textContent = "Event saved.";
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
  });
  if (window.location.hash === "#calendar") void load();
  return { load };
}
if (typeof document !== "undefined") setupCalendarAdmin({ document, window });
