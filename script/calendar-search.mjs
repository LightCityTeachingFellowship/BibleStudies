export function mountCalendarSearch({ document, host, api, onChoose, previewResults = () => [] }) {
  const form = document.createElement("form");
  form.className = "lc-cal-search";
  form.setAttribute("role", "search");
  const label = document.createElement("label");

  label.className = "lc-cal-search-label";
  const input = document.createElement("input");
  input.type = "search";
  input.setAttribute("aria-label", "Search calendar events");
  input.placeholder = "Search calendar...";
  input.maxLength = 180;
  input.required = true;
  label.append(input);
  const submit = document.createElement("button");
  submit.type = "submit";
  submit.setAttribute("aria-label", "Search calendar events");
  submit.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/></svg>';
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  const list = document.createElement("div");
  list.className = "lc-cal-search-results";
  const field = document.createElement("div");
  field.className = "lc-cal-search-field";
  field.append(label, submit);
  form.append(field, status, list);
  host.prepend(form);
  let ticket = 0;
  form.onsubmit = async (event) => {
    event.preventDefault();
    const query = input.value.trim();
    if (query.length < 2) {
      status.textContent = "Enter at least two characters.";
      return;
    }
    const current = ++ticket;
    submit.disabled = true;
    status.textContent = "Searching…";
    list.replaceChildren();
    try {
      const result = await api().searchCalendar(query);
      if (current !== ticket) return;
      const events = Array.isArray(result?.events) ? result.events.slice() : [];
      for (const item of previewResults(query)) if (!events.some(e => e.kind === item.kind && e.title === item.title && e.date === item.date)) events.push(item);
      status.textContent =
        (events.length
          ? "Select a result to view its date."
          : "No matching events found.") +
        (result.issues?.length ? " " + result.issues.join(" ") : "");
      for (const item of events) {
        const button = document.createElement("button");
        button.type = "button";
        const date = new Date(item.date + "T12:00:00");
        button.textContent =
          item.title +
          " · " +
          new Intl.DateTimeFormat(undefined, { dateStyle: "long" }).format(
            date,
          );
        button.onclick = () => onChoose(item.date);
        list.append(button);
      }
    } catch (error) {
      if (current === ticket)
        status.textContent =
          error?.message || "Search is unavailable. Please try again.";
    } finally {
      if (current === ticket) submit.disabled = false;
    }
  };
  return {
    clear() {
      ++ticket;
      input.value = "";
      list.replaceChildren();
      status.textContent = "";
      submit.disabled = false;
    },
    destroy() {
      ++ticket;
      form.remove();
    },
  };
}
