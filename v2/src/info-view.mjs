const pages = {
  about: { path: "/About-us/", title: "About LightCity" },
  meeting: { path: "/Join-us/", title: "Meeting days" },
  doctrines: { path: "/Doctrines/", title: "Our doctrines" },
};
export function createInfoView({ document, url, fetchPage = fetch }) {
  const root = document.createElement("section"),
    heading = document.createElement("h1"),
    status = document.createElement("p"),
    full = document.createElement("a"),
    content = document.createElement("div"),
    controller = new AbortController(),
    page = pages[url.searchParams.get("page")];
  root.className = "lc-v2-info site-browse";
  root.dataset.infoPage = url.searchParams.get("page") || "";
  heading.textContent = page?.title || "Information";
  heading.hidden = ["about", "doctrines"].includes(root.dataset.infoPage);
  status.setAttribute("role", "status");
  status.textContent = "Loading…";
  full.textContent = "Open full page";
  full.hidden = true;
  root.append(heading, status, full, content);
  let disposed = false;
  async function load() {
    try {
      if (!page) throw Error("This page is unavailable.");
      const target = new URL(page.path, document.location.origin),
        response = await fetchPage(target.href, { signal: controller.signal });
      if (!response.ok) throw Error("Unable to load this page.");
      const html = await response.text();
      if (disposed) return;
      const parsed = new DOMParser().parseFromString(html, "text/html"),
        source =
          page.path === "/Doctrines/"
            ? parsed.querySelector("#Doctrines-section-inner")
            : parsed.querySelector("#homeBodyContent");
      if (!source) throw Error("This page requires its full view.");
      const body = document.importNode(source, true);
      for (const node of body.querySelectorAll(
        "script,iframe,object,embed,form,base,link,meta",
      ))
        node.remove();
      for (const node of [body, ...body.querySelectorAll("*")]) {
        for (const attr of [...node.attributes])
          if (/^on/i.test(attr.name)) node.removeAttribute(attr.name);
        for (const name of ["href", "src"])
          if (node.hasAttribute(name)) {
            try {
              const link = new URL(node.getAttribute(name), target);
              if (!["http:", "https:", "mailto:"].includes(link.protocol))
                node.removeAttribute(name);
              else node.setAttribute(name, link.href);
            } catch {
              node.removeAttribute(name);
            }
          }
      }
      content.replaceChildren(body);
      const fallback = new URL(target.href);
      fallback.searchParams.set("lc-legacy", "1");
      full.href = fallback.href;
      status.textContent = "";
    } catch (error) {
      if (!disposed && error?.name !== "AbortError")
        status.textContent = error?.message || "Unable to load this page.";
    }
  }
  return {
    element: root,
    activate() {
      void load();
    },
    dispose() {
      disposed = true;
      controller.abort();
    },
  };
}
