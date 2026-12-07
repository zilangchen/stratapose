(() => {
  "use strict";

  const shell = new URL("mobile-preview.html", location.href);
  const pages = new Map([["project", "index.html"], ["labs", "course-labs.html"]]);
  const prefix = "stratapose-mobile:";
  const messageOrigin = location.protocol === "file:" ? "*" : location.origin;

  function safeHash(hash) {
    return typeof hash === "string" && /^#[a-z][a-z0-9-]*$/.test(hash) ? hash : "";
  }

  function matchesOrigin(origin) {
    return origin === location.origin || (location.protocol === "file:" && origin === "null");
  }

  function pageFor(url) {
    for (const [key, name] of pages) {
      const expected = new URL(name, shell);
      if (url.origin === expected.origin && url.pathname === expected.pathname) return key;
    }
  }

  if (location.pathname === shell.pathname) {
    const frame = document.querySelector("iframe");
    const full = document.querySelector("header a");
    const token = prefix + crypto.getRandomValues(new Uint32Array(2)).join("-");

    function showRequestedPage() {
      const page = new URLSearchParams(location.search).get("page") === "labs" ? "labs" : "project";
      full.href = pages.get(page) + safeHash(location.hash);
      frame.src = full.href;
    }

    frame.addEventListener("load", () => {
      frame.contentWindow.postMessage({kind: "stratapose-connect", token}, messageOrigin);
    });
    window.addEventListener("message", event => {
      const data = event.data;
      if (event.source !== frame.contentWindow || !matchesOrigin(event.origin) ||
          data?.kind !== "stratapose-position" || data.token !== token || !pages.has(data.page) ||
          data.pageURL !== new URL(pages.get(data.page), shell).href ||
          data.hash !== safeHash(data.hash)) return;

      full.href = pages.get(data.page) + data.hash;
      const outer = new URL(location.href);
      if (data.page === "labs") outer.searchParams.set("page", "labs");
      else outer.searchParams.delete("page");
      outer.hash = data.hash;
      if (outer.href === location.href) return;
      try {
        history.replaceState(history.state, "", outer);
      } catch (error) {
        // Some browsers require a new file: document when its query changes.
        if (error.name !== "SecurityError" || location.protocol !== "file:") throw error;
        if (outer.search !== location.search) location.replace(outer.href);
      }
    });
    window.addEventListener("hashchange", showRequestedPage);
    showRequestedPage();
    return;
  }

  const page = pageFor(new URL(location.href));
  if (!page || parent === window || window.name !== "stratapose-mobile") return;
  if (location.protocol !== "file:") {
    try {
      if (parent.location.origin !== shell.origin || parent.location.pathname !== shell.pathname) return;
    } catch {
      return;
    }
  }

  function connect(event) {
    const token = event.data?.token;
    if (event.source !== parent || !matchesOrigin(event.origin) ||
        event.data?.kind !== "stratapose-connect" || typeof token !== "string" || !token.startsWith(prefix)) return;
    window.removeEventListener("message", connect);
    const sections = [...document.querySelectorAll("#main > section[id]")];
    if (!sections.length) return;
    let pending = safeHash(location.hash);
    let lastPosition;

    function report(destination, hash) {
      const position = destination + hash;
      if (lastPosition === position) return;
      lastPosition = position;
      const pageURL = new URL(pages.get(destination), shell).href;
      parent.postMessage({kind: "stratapose-position", token, page: destination, pageURL, hash}, messageOrigin);
    }

    function track() {
      const atBottom = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
      const active = atBottom ? sections[sections.length - 1] :
        sections.filter(section => section.getBoundingClientRect().top < innerHeight * .32).pop() || sections[0];
      const hash = safeHash(location.hash);
      const target = hash && document.getElementById(hash.slice(1));
      const inSection = target && target.closest("section") === active;
      if (!target || inSection) pending = "";
      const visible = active === sections[0] && !hash ? "" : "#" + active.id;
      report(page, target && (pending === hash || inSection) ? hash : visible);
    }

    function manualScroll() { pending = ""; }
    window.addEventListener("hashchange", () => { pending = safeHash(location.hash); track(); });
    window.addEventListener("scroll", track, {passive: true});
    window.addEventListener("resize", track);
    window.addEventListener("wheel", manualScroll, {passive: true});
    window.addEventListener("touchmove", manualScroll, {passive: true});
    window.addEventListener("keydown", event => {
      if (["PageUp", "PageDown", "Home", "End", " ", "ArrowDown", "ArrowUp"].includes(event.key)) manualScroll();
    });
    document.addEventListener("click", event => {
      const link = event.target.closest?.("a[href]");
      if (!link || link.target || link.hasAttribute("download") || event.defaultPrevented ||
          event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      const url = new URL(link.href);
      const next = pageFor(url);
      if (next && next !== page) report(next, safeHash(url.hash));
    });
    track();
  }
  window.addEventListener("message", connect);
})();
