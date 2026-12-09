import {
  categoryKey,
  categoryLabel,
} from "./publication-categories.mjs?v=yahweh-1";
export function createCategoriesView({ document, url, services }) {
  const kind =
      url.searchParams.get("kind") === "Summary" ? "Summary" : "Article",
    name = url.searchParams.get("name") || "",
    root = document.createElement("section"),
    header = document.createElement("section"),
    heading = document.createElement("h1"),
    description = document.createElement("p"),
    status = document.createElement("p"),
    content = document.createElement("div");
  root.className = "lc-category-page";
  header.className = "lc-publication-panel lc-category-heading";
  status.setAttribute("role", "status");
  status.textContent = "Loading categories…";
  header.append(heading, description);
  root.append(header, status, content);
  let disposed = false,
    ticket = 0,
    unsubscribe,
    owner;
  const key = (value) => {
      try {
        return decodeURIComponent(
          new URL(value, document.location.origin).pathname,
        )
          .replace(/\/+$/, "")
          .toLowerCase();
      } catch {
        return "";
      }
    },
    normal = categoryKey,
    displayCategory = categoryLabel;
  function rowCategories(row, details) {
    const path = decodeURIComponent(
      new URL(row.url, document.location.origin).pathname,
    ).toLowerCase();
    return [
      ...new Set([
        ...(details[path]?.categories || []),
        ...(Array.isArray(row.categories) ? row.categories : []),
      ]),
    ].filter((cat) => kind !== "Summary" || normal(cat) !== "posts-summaries");
  }
  function showGroup(title, items, allowed, seen) {
    const rows = [];
    for (const item of items) {
      const path = key(item.url),
        record = allowed.get(path);
      if (!record || seen?.has(path)) continue;
      if (seen) seen.add(path);
      rows.push({ item, record });
    }
    if (!rows.length) return;
    const panel = document.createElement("section");
    panel.className = "lc-publication-panel lc-category-group";
    if (title) {
      const h = document.createElement("h2");
      h.textContent = displayCategory(title);
      panel.append(h);
    }
    const list = document.createElement("ol");
    for (const { item, record } of rows) {
      const li = document.createElement("li"),
        a = document.createElement("a"),
        date = document.createElement("small");
      a.href =
        "/v2/read/?url=" +
        encodeURIComponent(
          new URL(record.url, document.location.origin).pathname,
        );
      a.textContent = record.title || item.title;
      date.textContent = item.date || record.date || "";
      li.append(a, " ", date);
      list.append(li);
    }
    panel.append(list);
    content.append(panel);
  }
  async function load() {
    const generation = ++ticket;
    try {
      const [catalog, data, details] = await Promise.all([
        services.resources.get("publications"),
        fetch("/category-data.json").then((r) => {
          if (!r.ok) throw Error("Categories unavailable");
          return r.json();
        }),
        fetch("/publication-details.json")
          .then((r) => (r.ok ? r.json() : {}))
          .catch(() => ({})),
      ]);
      if (disposed || generation !== ticket) return;
      const config = data[kind],
        rows = (catalog.publications || []).filter((row) => row.kind === kind),
        allowed = new Map(rows.map((row) => [key(row.url), row])),
        index = config.index || { groups: [] },
        alias =
          config.aliases?.[normal(name)] ||
          (normal(name) === "the-angel-of-yahweh"
            ? config.aliases?.["angel-of-yahweh"]
            : null),
        selected = alias ? config.pages?.[alias] : null;
      heading.textContent = name
        ? displayCategory(selected?.title || name)
        : index.title ||
          (kind === "Article" ? "LightCity Resources" : "Summary Categories");
      description.textContent = name
        ? selected?.description || "A collection of resources in this category."
        : index.description || "All categories in one place.";
      content.replaceChildren();
      if (!name) {
        const groups = new Map();
        for (const group of index.groups) {
          const k = normal(group.title);
          if (!groups.has(k)) groups.set(k, { ...group, items: [] });
          groups.get(k).items.push(...group.items);
        }
        for (const group of groups.values()) {
          if (kind === "Summary" && normal(group.title) === "posts-summaries")
            continue;
          const additional = rows
            .filter((row) =>
              rowCategories(row, details).some(
                (cat) => normal(cat) === normal(group.title),
              ),
            )
            .map((row) => ({ title: row.title, url: row.url, date: row.date }));
          showGroup(
            group.title,
            [...group.items, ...additional],
            allowed,
            new Set(),
          );
        }
        const existing = new Set(index.groups.map((g) => normal(g.title)));
        const other = new Map();
        for (const row of rows) {
          for (const cat of rowCategories(row, details)) {
            if (existing.has(normal(cat))) continue;
            const category =
              normal(cat) === "the-angel-of-yahweh"
                ? "The Angel of Yahweh"
                : cat;
            if (!other.has(category)) other.set(category, []);
            other
              .get(category)
              .push({ title: row.title, url: row.url, date: row.date });
          }
        }
        for (const [cat, items] of other) showGroup(cat, items, allowed);
      } else {
        const seen = new Set();
        if (selected)
          for (const group of selected.groups)
            showGroup(group.title, group.items, allowed, seen);
        const related = rows.filter((row) =>
          rowCategories(row, details).some(
            (cat) => normal(cat) === normal(name),
          ),
        );
        showGroup(
          selected?.groups?.length ? "More in this category" : "",
          related.map((row) => ({
            title: row.title,
            url: row.url,
            date: row.date,
          })),
          allowed,
          seen,
        );
      }
      status.textContent = content.children.length
        ? ""
        : "No available publications found in this category.";
    } catch {
      if (!disposed && generation === ticket)
        status.textContent = "Unable to load categories. Please try again.";
    }
  }
  const updated = () => void load();
  return {
    element: root,
    activate() {
      window.addEventListener("lightcity-publications-updated", updated);
      unsubscribe = services.session.subscribe((state) => {
        const next =
          state.status === "member" ? "member:" + state.user.uid : "public";
        if (owner !== next) {
          owner = next;
          void load();
        }
      });
    },
    dispose() {
      disposed = true;
      ++ticket;
      unsubscribe?.();
      window.removeEventListener("lightcity-publications-updated", updated);
    },
  };
}
