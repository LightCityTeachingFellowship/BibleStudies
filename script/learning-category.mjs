const root = document.querySelector("[data-learning-category]");
let epoch = 0;
async function load() {
  const ticket = ++epoch;
  await globalThis.LightCityMembers?.ready;
  if (!root) return;
  try {
    const { resources } = await globalThis.LightCityMembers.learning({});
    if (ticket !== epoch) return;
    root.replaceChildren();
    const list = document.createElement("ol");
    for (const r of resources.filter(
      (r) =>
        r.kind === "Summary" &&
        r.categories?.includes(root.dataset.learningCategory),
    )) {
      if (
        [...document.querySelectorAll("a[href]")].some(
          (a) =>
            new URL(a.href).pathname ===
              new URL(r.url, location.origin).pathname &&
            !new URL(r.url, location.origin).search,
        )
      )
        continue;
      const item = document.createElement("li"),
        link = document.createElement("a");
      link.href = r.url;
      link.textContent = r.title;
      item.append(link);
      if (r.teachingDate) {
        const date = document.createElement("small");
        date.textContent = " · " + r.teachingDate;
        item.append(date);
      }
      list.append(item);
    }
    root.append(list);
  } catch {
    if (ticket === epoch) {
      root.textContent = "Could not load recent summaries. ";
      const retry = document.createElement("button");
      retry.textContent = "Retry";
      retry.onclick = () => void load();
      root.append(retry);
    }
  }
}
window.addEventListener("lightcity-members-changed", () => void load());
void load();
