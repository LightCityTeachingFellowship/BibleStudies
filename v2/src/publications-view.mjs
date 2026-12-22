import {
  categoryKey,
  categoryLabel,
} from "./publication-categories.mjs?v=yahweh-1";
import { menuButton } from "./content-menu.mjs";
// The public catalogue controls which publications may be opened in the reader.
export function createPublicationView({ document, services, kind }) {
  const article = kind === "Article",
    label = article ? "Latest Posts" : "Latest Summaries",
    root = document.createElement("section"),
    layout = document.createElement("div"),
    main = document.createElement("div"),
    side = document.createElement("aside"),
    mobile = document.createElement("details"),
    mobileSummary = document.createElement("summary"),
    status = document.createElement("p"),
    latestList = document.createElement("div"),
    sideList = document.createElement("div"),
    categoryList = document.createElement("div"),
    more = document.createElement("button"),
    categoriesMore = document.createElement("button");
  root.className = "lc-v2-publications lc-publication-page";
  layout.className = "lc-publication-layout";
  main.className = "lc-publication-main";
  side.className = "lc-publication-sidebar";
  mobile.className = "lc-publication-mobile";
  mobileSummary.textContent = label;
  mobile.append(mobileSummary);
  status.setAttribute("role", "status");
  status.textContent = "Loading…";
  latestList.className = "lc-publication-latest";
  sideList.className = "lc-publication-side-list";
  categoryList.className = "lc-publication-categories";
  more.type = "button";
  more.className = "lc-publication-more";
  more.textContent = "More " + label.toLowerCase() + " →";
  categoriesMore.type = "button";
  categoriesMore.className = "lc-publication-more";
  categoriesMore.textContent = "More categories →";
  const displayCategory = categoryLabel;
  const el = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  const intro = el("section", "", "lc-publication-panel lc-publication-intro"),
    introHeading = el(
      "h1",
      article ? "Bible Study Articles" : "Teaching Summaries",
    ),
    introText = el("p");
  intro.append(introHeading, introText);
  if (article) {
    introText.append(
      "Explore articles from LightCity Teaching Fellowship to help you study the Scriptures and grow in your understanding of God and His ways. Visit ",
    );
    const link = el("a", "About Us");
    link.href = "/v2/info/?page=about";
    introText.append(link, " to learn more about our fellowship.");
  } else {
    introText.textContent =
      "Review the key points from our teachings and Bible studies. We hope these summaries help you remember what you’ve learned and encourage you as you study God’s Word.";
  }
  const latestHeading = el(
    "div",
    "",
    "lc-publication-panel lc-publication-latest-heading",
  );
  latestHeading.append(el("h2", label));
  const clearCategory = el("button", "Back to " + label);
  clearCategory.type = "button";
  clearCategory.className = "lc-publication-clear-category";
  clearCategory.hidden = true;
  clearCategory.onclick = () => {
    category = "";
    showAll = false;
    render();
  };
  latestHeading.append(clearCategory);
  main.append(intro);
  main.append(latestHeading, status, latestList, more);
  const sideHeading = el("h2", label),
    catHeading = el("h2", "Categories");
  side.append(sideHeading, sideList, catHeading, categoryList, categoriesMore);
  layout.append(main, side);
  root.append(mobile, layout);
  let rows = [],
    details = {},
    disposed = false,
    ticket = 0,
    unsubscribe,
    owner = null,
    showAll = false,
    showCategories = false,
    category = "",
    restoredScroll = 0;
  const key = (row) => {
    try {
      return decodeURIComponent(
        new URL(row.url, document.location.origin).pathname,
      ).toLowerCase();
    } catch {
      return "";
    }
  };
  const metadata = (row) => {
    const result = {
      ...details[key(row)],
      ...(row.excerpt ? { excerpt: row.excerpt } : {}),
      ...(Array.isArray(row.categories) && row.categories.length
        ? { categories: row.categories }
        : {}),
    };
    if (Array.isArray(result.categories)) {
      result.categories = [
        ...new Set(
          result.categories
            .filter((cat) => article || categoryKey(cat) !== "posts-summaries")
            .map((cat) =>
              categoryKey(cat) === "the-angel-of-yahweh"
                ? "The Angel of Yahweh"
                : cat,
            ),
        ),
      ];
    }
    return result;
  };
  const date = (row) => {
    const d = new Date((row.date || "").slice(0, 10) + "T12:00:00Z");
    return Number.isNaN(d.getTime())
      ? ""
      : new Intl.DateTimeFormat("en-GB", {
          day: "2-digit",
          month: "short",
          year: "numeric",
          timeZone: "UTC",
        }).format(d) + ".";
  };
  const destination = (row) =>
    "/v2/read/?url=" +
    encodeURIComponent(
      new URL(row.url, document.location.origin).pathname +
        new URL(row.url, document.location.origin).search,
    );
  function link(row, cls) {
    const a = el("a", row.title, cls);
    a.href = destination(row);
    a.onclick = event => {
      if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      void import("./offline-library.mjs?v=6").then(async offline => {
        if (!await offline.openDownloaded("reading:" + new URL(row.url, document.location.origin).pathname)) location.assign(a.href);
      }).catch(() => location.assign(a.href));
    };
    return a;
  }
  function selectCategory(value) {
    void services.router.navigate(
      "/v2/categories/?kind=" +
        encodeURIComponent(kind) +
        "&name=" +
        encodeURIComponent(value),
    );
  }
  function drawSide(target, latest) {
    target.replaceChildren();
    for (const row of latest) {
      const entry = el("div", "", "lc-publication-side-entry"),
        a = link(row),
        time = el("small", date(row));
      entry.append(a, " ", time);
      target.append(entry);
    }
  }
  function render() {
    if (disposed) return;
    const latest = rows.slice(0, 5),
      filtered = category
        ? rows.filter((row) =>
            (metadata(row).categories || []).includes(category),
          )
        : rows,
      displayed = filtered.slice(0, showAll ? filtered.length : 5);
    latestHeading.firstChild.textContent = category
      ? "Category: " + displayCategory(category)
      : label;
    clearCategory.hidden = !category;
    latestList.replaceChildren();
    drawSide(sideList, latest);
    mobile.querySelector(".lc-publication-mobile-content")?.remove();
    const mobileContent = el("div", "", "lc-publication-mobile-content");
    mobileContent.append(el("h2", label));
    const mobileList = el("div", "", "lc-publication-side-list");
    drawSide(mobileList, latest);
    mobileContent.append(mobileList, el("h2", "Categories"));
    const mobileCategories = el("div", "", "lc-publication-categories");
    const mobileNames = [
      ...new Set(rows.flatMap((row) => metadata(row).categories || [])),
    ].sort((a, b) =>
      displayCategory(a)
        .replace(/^the\s+/i, "")
        .localeCompare(displayCategory(b).replace(/^the\s+/i, "")),
    );
    for (const cat of mobileNames.slice(0, 6)) {
      const b = el("button", displayCategory(cat));
      b.type = "button";
      b.onclick = () => selectCategory(cat);
      mobileCategories.append(b);
    }
    const mobileMore = el("button", "More categories →", "lc-publication-more");
    mobileMore.type = "button";
    mobileMore.onclick = () =>
      void services.router.navigate(
        "/v2/categories/?kind=" + encodeURIComponent(kind),
      );
    mobileContent.append(mobileCategories, mobileMore);
    mobile.append(mobileContent);
    for (const row of displayed) {
      const card = el(
          "article",
          "",
          "lc-publication-panel lc-publication-card",
        ),
        time = el("small", date(row), "lc-publication-date"),
        heading = el("h2");
      heading.append(link(row));
      const headingRow = el("div", "", "lc-publication-card-heading"),
        menu = el("details", "", "lc-library-menu"),
        toggle = el("summary", "⋮"),
        panel = el("div", "", "lc-browse-menu-options");
      toggle.setAttribute("aria-label", "More actions for " + row.title);
      menu.append(toggle, panel);
      const target = new URL(row.url, "https://lightcityfellowship.com").href;
      const action = (label, icon, fn) =>
        panel.append(
          menuButton(document, label, icon, async () => {
            menu.open = false;
            try {
              await fn();
            } catch (error) {
              status.textContent = error?.message || "Unable to complete this action.";
            }
          }),
        );
      if (row.visibility !== "members" || services.session.state.status === "member") { action("Download for offline reading", "offline", async () => {
        status.textContent = "Downloading reading…";
        const {downloadReading} = await import("./offline-library.mjs?v=6");
        const offline=await import("./offline-library.mjs?v=6");
        if(!await offline.getDownload(downloadKey))await downloadReading(row,services.api);
        await offline.showDownloadState(downloadKey,offlineAction,heading,"Download for offline reading");
        status.textContent = "Reading downloaded. Open My library → Downloads.";
      });
      const offlineAction=panel.lastElementChild,downloadKey="reading:"+new URL(row.url,location.origin).pathname;
      void import("./offline-library.mjs?v=6").then(module=>module.showDownloadState(downloadKey,offlineAction,heading,"Download for offline reading")).catch(()=>{});
      }
      action("Save " + kind.toLowerCase() + " for later", "save", async () => {
        const study = await services.getStudy(),
          id = await study.idFor(row.url);
        study.save(id, !study.store.saved(id));
        status.textContent = study.store.saved(id)
          ? "Saved to your library."
          : "Removed from saved items.";
      });
      action("Share", "share", async () => {
        if (navigator.share)
          await navigator.share({ title: row.title, url: target });
        else {
          await navigator.clipboard.writeText(target);
          status.textContent = "Link copied.";
        }
      });
      action("Copy link", "copy", async () => {
        await navigator.clipboard.writeText(target);
        status.textContent = "Link copied.";
      });
      action("Settings", "settings", async () => services.openSettings?.());
      action("Save to playlist", "playlist", async () => {
        const hub = await services.getHub();
        if (!hub.canUseCollections) {
          status.textContent = "Playlists are currently unavailable.";
          return;
        }
        await hub.choosePlaylist({
          type: "reading",
          id: await (await services.getStudy()).idFor(row.url),
        });
      });
      headingRow.append(heading, menu);
      card.append(time, headingRow);
      const excerpt = metadata(row).excerpt;
      if (excerpt) {
        const decoder = document.createElement("textarea");
        decoder.innerHTML = String(excerpt).replace(/</g, "&lt;");
        const text = decoder.value.trim();
        card.append(
          el(
            "p",
            text.length > 320 ? text.slice(0, 317).trimEnd() + "..." : text,
          ),
        );
      }
      const read = el("a", "read more  →", "lc-publication-read");
      read.href = destination(row);
      card.append(read);
      const cats = metadata(row).categories || [];
      if (cats.length) {
        const categoryRow = el("div", "", "lc-publication-card-categories");
        categoryRow.append(el("span", "category:"));
        for (const cat of cats) {
          const b = el("button", displayCategory(cat));
          b.type = "button";
          b.onclick = () => selectCategory(cat);
          categoryRow.append(b);
        }
        card.append(categoryRow);
      }
      latestList.append(card);
    }
    const names = [
      ...new Set(rows.flatMap((row) => metadata(row).categories || [])),
    ].sort((a, b) =>
      displayCategory(a)
        .replace(/^the\s+/i, "")
        .localeCompare(displayCategory(b).replace(/^the\s+/i, "")),
    );
    categoryList.replaceChildren();
    for (const name of names.slice(0, showCategories ? names.length : 6)) {
      const b = el("button", displayCategory(name));
      b.type = "button";
      b.onclick = () => selectCategory(name);
      categoryList.append(b);
    }
    categoriesMore.hidden = false;
    categoriesMore.textContent = "More categories →";
    more.hidden = showAll || filtered.length <= 5;
    status.textContent = rows.length
      ? filtered.length
        ? ""
        : "No publications in this category."
      : "No publications available.";
  }
  more.onclick = () => {
    showAll = true;
    render();
  };
  categoriesMore.onclick = () =>
    void services.router.navigate(
      "/v2/categories/?kind=" + encodeURIComponent(kind),
    );
  async function load() {
    const version = ++ticket;
    status.textContent = "Loading…";
    try {
      const [data, detailData] = await Promise.all([
        services.resources.get("publications"),
        fetch("/publication-details.json")
          .then((r) => (r.ok ? r.json() : {}))
          .catch(() => ({})),
      ]);
      if (disposed || version !== ticket) return;
      details = detailData;
      rows = (Array.isArray(data?.publications) ? data.publications : [])
        .filter(
          (row) =>
            row.kind === kind &&
            typeof row.title === "string" &&
            typeof row.url === "string",
        )
        .filter((row) => {
          try {
            return (
              new URL(row.url, document.location.origin).origin ===
              document.location.origin
            );
          } catch {
            return false;
          }
        })
        .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
      render();
      if (restoredScroll) {
        const outlet = root.closest("main");
        if (outlet) outlet.scrollTop = restoredScroll;
        restoredScroll = 0;
      }
    } catch {
      if (!disposed && version === ticket)
        status.textContent = "Unable to load publications. Please try again.";
    }
  }
  const updated = () => void load();
  return {
    element: root,
    activate(options = {}) {
      restoredScroll = options.scrollTop || 0;
      window.addEventListener("lightcity-publications-updated", updated);
      unsubscribe = services.session.subscribe((state) => {
        const scope =
          state.status === "member"
            ? "member:" + state.user.uid
            : state.user && !state.user.isAnonymous
              ? "user:" + state.user.uid
              : "public";
        if (owner !== scope) {
          owner = scope;
          rows = [];
          category = "";
          showAll = false;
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
