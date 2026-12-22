import {
  sameReadingURL,
  waitForReadingSession,
} from "./reading-navigation.mjs?v=1";
import { createViewLoading } from "./view-loading.mjs";
import { mountOriginalReader } from "./original-reader.mjs?v=related-layout-1";
// Only publications in the verified audience's catalogue may be displayed.
export function createReaderView({
  document,
  url,
  services,
  fetchPage = fetch,
}) {
  const element = document.createElement("section"),
    title = document.createElement("h1"),
    status = document.createElement("p"),
    full = document.createElement("a"),
    content = document.createElement("div"),
    controller = new AbortController();
  title.textContent = "Reading";
  status.setAttribute("role", "status");
  status.textContent = "Loading…";
  full.textContent = "Open full reader";
  full.hidden = true;
  element.append(title, status, full, content);
  const loading = createViewLoading(document, "Opening reading page…");
  element.append(loading);
  let disposed = false,
    revoked = false,
    unsubscribeAccess = null,
    originalReader = null;
  let downloaded = null;
  async function showDownloaded() {
    if (!downloaded || disposed || revoked) return false;
    const {renderDownloadedReading} = await import("./offline-media.mjs?v=4");
    if(disposed||revoked)return false;
    originalReader?.dispose(); originalReader=null;
    title.hidden=true;full.hidden=true;status.textContent="";loading.hidden=true;
    services.setSearchScope?.(downloaded.kind);
    services.markBottomNavigation?.(downloaded.kind === "Summary" ? "/v2/summaries" : "/v2/articles", "/v2/read");
    renderDownloadedReading(document,content,downloaded); return true;
  }
  async function load() {
    try {
      const requested = url.searchParams.get("url");
      if (!requested) throw Error("Invalid reading link");
      let target = new URL(requested, document.location.origin);
      if (
        target.origin !== document.location.origin ||
        !/^https?:$/.test(target.protocol)
      )
        throw Error("Invalid reading link");
      const saved = await import("./offline-library.mjs?v=6").then(module => module.getDownload("reading:"+target.pathname)).catch(()=>null);
      downloaded=saved;
      if(saved && await showDownloaded())return;
      if(saved && !disposed){const notice=document.createElement("p");notice.className="lc-offline-indicator";notice.textContent="✓ Downloaded · Available offline";title.insertAdjacentElement("afterend",notice);}
      await waitForReadingSession(services.session, controller.signal);
      if (disposed) return;
      let catalogue;
      try {
        catalogue = await services.resources.get("publications");
      } catch (error) {
        if (error?.name !== "AbortError" || controller.signal.aborted)
          throw error;
        await waitForReadingSession(services.session, controller.signal);
        catalogue = await services.resources.get("publications");
      }
      if (disposed) return;
      const find = () =>
        catalogue?.publications?.find((row) => {
          try {
            return [row.url, row.previousUrl]
              .filter(Boolean)
              .some((link) =>
                sameReadingURL(link, target.href, document.location.origin),
              );
          } catch {
            return false;
          }
        });
      let publication = find();
      if (!publication && catalogue?.memberReady) {
        await catalogue.memberReady;
        if (disposed) return;
        publication = find();
      }
      if (!publication) throw Error("This publication is unavailable");
      target = new URL(publication.url, document.location.origin);
      if (["Article", "Summary"].includes(publication.kind)) {
        services.setSearchScope?.(publication.kind);
        services.markBottomNavigation?.(
          publication.kind === "Summary" ? "/v2/summaries" : "/v2/articles",
          "/v2/read",
        );
      }
      if (publication.visibility === "members") {
        const state = services.session.state;
        if (state.status !== "member" || !state.user?.uid)
          throw Error("Member access is required");
        const owner = state.user.uid;
        unsubscribeAccess = services.session.subscribe((next) => {
          if (next.status === "member" && next.user?.uid === owner) return;
          revoked = true;
          loading.hidden = true;
          controller.abort();
          originalReader?.dispose();
          originalReader = null;
          content.replaceChildren();
          title.hidden = false;
          title.textContent = "Member access required";
          full.hidden = true;
          status.textContent =
            "Sign in with an approved member account to continue.";
        });
      }
      if (revoked || disposed) return;
      title.textContent = publication.title;
      const fallback = new URL(target.href);
      fallback.searchParams.set("lc-legacy", "1");
      full.href = fallback.href;
      full.hidden = false;
      // Validate the iframe's actual document instead of downloading the page twice.
      async function validateReader(child) {
        const source = child.querySelector("[data-study-body]");
        if (!source) throw Error("This publication requires the full reader");
        const generated = source.querySelector("[data-generated-summary]");
        if (generated) {
          if (
            publication.visibility !== "members" ||
            services.session.state.status !== "member"
          )
            throw Error("Member access is required");
          const id = generated.getAttribute("data-generated-summary");
          if (!id || !services.api?.learning)
            throw Error("This summary is unavailable");
          const result = await services.api.learning({ id });
          if (disposed || revoked) throw Error("Reading access changed");
          if (
            result?.resource?.kind !== "Summary" ||
            !Array.isArray(result.resource.sections)
          )
            throw Error("This summary is unavailable");
        }
      }
      title.hidden = true;
      full.hidden = true;
      status.textContent = "Opening reader…";
      const readerTarget = new URL(target.href);
      readerTarget.searchParams.set("lc-preview-reader", "1");
      readerTarget.hash = url.hash;
      if (url.searchParams.get("continue") === "reading")
        readerTarget.searchParams.set("continue", "reading");
      originalReader = mountOriginalReader({
        document,
        target: readerTarget,
        container: content,
        services,
        catalogue,
        validate: validateReader,
        onReady: (_frame, bibleLoading) => {
          if (!disposed && !revoked) {
            loading.hidden = true;
            status.textContent = bibleLoading ? "Loading Bible tools…" : "";
          }
        },
        onBibleReady: (ok) => {
          if (!disposed && !revoked)
            status.textContent = ok
              ? ""
              : "Bible tools could not load. Refresh to try again.";
        },
        onError: async (error) => {
          if(downloaded && !document.defaultView.navigator.onLine && await showDownloaded())return;
          if (!disposed && !revoked) {
            loading.hidden = true;
            title.hidden = false;
            full.hidden = false;
            status.textContent =
              error?.message ||
              "The original reader could not be opened. Use Open full reader to try again.";
          }
        },
      });
    } catch (error) {
      if(downloaded && !document.defaultView.navigator.onLine && await showDownloaded())return;
      if (!disposed && !revoked) {
        loading.hidden = true;
        status.textContent =
          error?.name === "AbortError"
            ? "Unable to restore your session. Refresh and try again."
            : error?.message || "Unable to load this publication.";
      }
    }
  }
  return {
    element,
    activate() {
      document.body.classList.remove("desktop-rail-expanded");
      document.body.classList.add("lc-v2-reader-active");
      const toggle = document.getElementById("desktop-menu");
      if (toggle) {
        toggle.setAttribute("aria-expanded", "false");
        toggle.setAttribute("aria-label", "Expand navigation");
      }
      void load();
    },
    dispose() {
      document.body.classList.remove(
        "lc-v2-reader-active",
        "desktop-rail-expanded",
      );
      disposed = true;
      originalReader?.dispose();
      unsubscribeAccess?.();
      controller.abort();
    },
  };
}
