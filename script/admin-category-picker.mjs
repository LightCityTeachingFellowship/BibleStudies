const normalize = (value) =>
  String(value || "")
    .trim()
    .toLocaleLowerCase()
    .replace(/[\s-]+/g, " ");
const display = (value) => String(value).replace(/-/g, " ");
export function createCategoryPicker({
  document,
  existing = [],
  known = [],
  disabled = false,
}) {
  const root = document.createElement("fieldset"),
    legend = document.createElement("legend"),
    search = document.createElement("input"),
    list = document.createElement("div"),
    newInput = document.createElement("input"),
    add = document.createElement("button"),
    feedback = document.createElement("p");
  root.className = "studio-category-picker";
  legend.textContent = "Categories";
  root.append(legend);
  search.type = "search";
  search.placeholder = "Search categories";
  search.setAttribute("aria-label", "Search summary categories");
  list.className = "studio-category-options";
  list.setAttribute("aria-label", "Available summary categories");
  newInput.placeholder = "New category name";
  newInput.setAttribute("aria-label", "New category name");
  newInput.maxLength = 80;
  add.type = "button";
  add.textContent = "Add category";
  feedback.setAttribute("role", "status");
  root.append(search, list, newInput, add, feedback);
  const choices = new Map(),
    selected = new Set();
  function remember(value) {
    if (typeof value !== "string") return;
    const item = value.trim(),
      key = normalize(item);
    if (key && !choices.has(key)) choices.set(key, item);
  }
  for (const value of [...existing, ...known]) remember(value);
  for (const value of existing) {
    const key = normalize(value);
    if (key) selected.add(key);
  }
  function draw() {
    const term = normalize(search.value);
    list.replaceChildren();
    const items = [...choices]
      .filter(([key]) => !term || key.includes(term))
      .sort((a, b) =>
        display(a[1]).localeCompare(display(b[1]), undefined, {
          numeric: true,
        }),
      );
    for (const [key, value] of items) {
      const label = document.createElement("label"),
        check = document.createElement("input"),
        text = document.createElement("span");
      check.type = "checkbox";
      check.checked = selected.has(key);
      check.disabled = disabled;
      check.addEventListener("change", () => {
        if (check.checked && selected.size >= 12) {
          check.checked = false;
          feedback.textContent = "Choose up to 12 categories.";
          return;
        }
        check.checked ? selected.add(key) : selected.delete(key);
        feedback.textContent = "";
      });
      text.textContent = display(value);
      label.append(check, text);
      list.append(label);
    }
    if (!items.length) {
      const empty = document.createElement("p");
      empty.textContent = "No matching categories.";
      list.append(empty);
    }
  }
  search.addEventListener("input", draw);
  add.addEventListener("click", () => {
    const value = newInput.value.trim(),
      key = normalize(value);
    if (!value || /[<>\r\n,]/.test(value) || value.length > 80) {
      feedback.textContent =
        "Enter a category name without commas or angle brackets.";
      return;
    }
    if (!selected.has(key) && selected.size >= 12) {
      feedback.textContent = "Choose up to 12 categories.";
      return;
    }
    remember(value);
    selected.add(key);
    newInput.value = "";
    search.value = "";
    feedback.textContent = "Category added. Save the draft to keep it.";
    draw();
  });
  newInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      add.click();
    }
  });
  newInput.disabled = disabled;
  add.disabled = disabled;
  draw();
  return {
    root,
    values: () => [...selected].map((key) => choices.get(key)),
    addKnown(values) {
      for (const value of values) remember(value);
      draw();
    },
  };
}
export async function loadSummaryCategories(fetcher = fetch) {
  const read = async (url) => {
    const r = await fetcher(url);
    if (!r.ok) throw Error("Categories could not load.");
    return r.json();
  };
  const [categories, details, catalog] = await Promise.all([
    read("/category-data.json"),
    read("/publication-details.json"),
    read("/study-catalog.json"),
  ]);
  const values = (categories.Summary?.index?.groups || []).map(
    (group) => group.title,
  );
  for (const row of catalog.publications || []) {
    if (row.kind !== "Summary") continue;
    try {
      const key = decodeURIComponent(
        new URL(row.url, "https://lightcityfellowship.com").pathname,
      ).toLowerCase();
      values.push(...(details[key]?.categories || []));
    } catch {}
  }
  return values;
}
