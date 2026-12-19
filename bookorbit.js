(() => {
  "use strict";
  async function request(path, options = {}) {
    let response;
    try {
      response = await fetch(`/api/v1/${path}`, {
        credentials: "same-origin",
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
        ...options,
      });
    } catch {
      throw new Error("Could not reach BookOrbit. Check the connection and try again.");
    }
    if (!response.ok) {
      throw new Error(
        `BookOrbit returned HTTP ${response.status}. Check your sign-in and metadata-edit permission.`,
      );
    }
    try {
      return await response.json();
    } catch {
      throw new Error("BookOrbit returned an unexpected response.");
    }
  }
  function validateLibrary(library) {
    if (
      library.readOnly !== true &&
      !(library.fileWriteEnabled === false && library.fileRenameEnabled === false)
    ) {
      throw new Error(
        "This library may automatically write or rename files. Disable both settings or use a read-only library before updating the count.",
      );
    }
  }
  function membershipsForWrite(memberships, seriesId, count) {
    if (!Array.isArray(memberships) || !memberships.length) {
      throw new Error("BookOrbit did not return the book’s series memberships.");
    }
    let found = 0;
    const result = memberships.map((item) => {
      if (
        !Number.isSafeInteger(item.seriesId) || typeof item.seriesName !== "string" ||
        !item.seriesName.trim() ||
        (item.seriesIndex != null && typeof item.seriesIndex !== "string") ||
        !Object.hasOwn(item, "unit") || !Object.hasOwn(item, "volumeIndex")
      ) throw new Error("BookOrbit returned an unsupported series membership.");
      const entry = {
        seriesName: item.seriesName,
        seriesIndex: item.seriesIndex ?? null,
        unit: item.unit,
        volumeIndex: item.volumeIndex,
      };
      if (item.seriesId === seriesId) {
        found++;
        entry.expectedBookCount = count;
      }
      return entry;
    });
    if (found !== 1) {
      throw new Error("The selected book does not have exactly one matching series membership.");
    }
    return result;
  }
  async function prepare(seriesId, count) {
    if (
      !Number.isSafeInteger(seriesId) || seriesId < 1 || !Number.isSafeInteger(count) ||
      count < 1 || count > 10000
    ) throw new Error("Choose a valid series and a count between 1 and 10,000.");
    const page = await request(`series/${seriesId}/books?size=1`);
    if (page.seriesInfo?.id !== seriesId || !Array.isArray(page.items) || !page.items.length) {
      throw new Error("BookOrbit needs an existing book in this series to update its count.");
    }
    const bookId = page.items[0].id;
    if (!Number.isSafeInteger(bookId) || bookId < 1) {
      throw new Error("BookOrbit returned an invalid book.");
    }
    const book = await request(`books/${bookId}`);
    if (
      book.id !== bookId || !Number.isSafeInteger(book.libraryId) ||
      typeof book.updatedAt !== "string"
    ) throw new Error("BookOrbit returned an unsupported book record.");
    const library = await request(`libraries/${book.libraryId}`);
    if (library.id !== book.libraryId) throw new Error("BookOrbit returned an unexpected library.");
    validateLibrary(library);
    const payload = {
      seriesMemberships: membershipsForWrite(book.seriesMemberships, seriesId, count),
    };
    const target = book.seriesMemberships.find((item) => item.seriesId === seriesId);
    if (target.expectedBookCount !== page.seriesInfo.expectedBookCount) {
      throw new Error("The series count changed while loading. Try again.");
    }
    return {
      seriesId,
      count,
      bookId,
      bookTitle: book.title,
      libraryName: library.name,
      seriesName: page.seriesInfo.name,
      oldCount: page.seriesInfo.expectedBookCount ?? null,
      updatedAt: book.updatedAt,
      memberships: book.seriesMemberships,
      payload,
    };
  }
  async function apply(plan) {
    const current = await prepare(plan.seriesId, plan.count);
    if (
      current.bookId !== plan.bookId || current.updatedAt !== plan.updatedAt ||
      current.oldCount !== plan.oldCount ||
      JSON.stringify(current.memberships) !== JSON.stringify(plan.memberships)
    ) throw new Error("The book or series changed since the preview. Preview the update again.");
    let result;
    try {
      result = await request(`books/${plan.bookId}/metadata?syncFileWrite=true`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(current.payload),
      });
    } catch (error) {
      throw new Error(
        `${error.message} Check the BookOrbit series before retrying; the update may have been applied.`,
      );
    }
    const verified = await request(`series/${plan.seriesId}/books?size=1`);
    if (verified.seriesInfo?.expectedBookCount !== plan.count) {
      throw new Error(
        "BookOrbit did not confirm the requested count. Check the series before retrying.",
      );
    }
    return result;
  }
  async function getBookSeries(bookId) {
    if (!Number.isSafeInteger(bookId) || bookId < 1) throw new Error("Invalid book.");
    const book = await request(`books/${bookId}`);
    if (book.id !== bookId) throw new Error("BookOrbit returned an unexpected book.");
    const memberships = Array.isArray(book.seriesMemberships) ? book.seriesMemberships : [];
    const rows = memberships.length ? memberships : [{
      seriesId: book.seriesId,
      seriesName: book.seriesName,
      seriesIndex: book.seriesIndex,
    }];
    return rows
      .filter((row) => typeof row.seriesName === "string" && row.seriesName.trim())
      .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
      .map((row) => ({
        id: Number.isSafeInteger(row.seriesId) && row.seriesId > 0 ? row.seriesId : null,
        name: row.seriesName.trim(),
        index: row.seriesIndex == null ? "" : String(row.seriesIndex).trim(),
        count: Number.isSafeInteger(row.expectedBookCount) && row.expectedBookCount > 0
          ? row.expectedBookCount : null,
      }));
  }
  globalThis.bookorbitCounts = { prepare, apply, getBookSeries };
})();
(() => {
  "use strict";
  let bookId = null;
  let rows = null;
  let generation = 0;
  const hosts = new Map();
  const nativeCounts = new Map();
  const seriesLinkSelector = 'a[href^="/series/"]';

  function remove(host) {
    host.remove();
  }
  function clear() {
    for (const host of hosts.values()) remove(host);
    hosts.clear();
    for (const suffix of nativeCounts.values()) remove(suffix);
    nativeCounts.clear();
  }
  function nativeSeriesLinks(heading) {
    // The identity block can have separate compact and wide layouts.
    const links = [];
    let sibling = heading.nextElementSibling;
    for (let i = 0; sibling && i < 5; i++, sibling = sibling.nextElementSibling) {
      if (sibling.matches(seriesLinkSelector)) links.push(sibling);
      links.push(...sibling.querySelectorAll(seriesLinkSelector));
    }
    return links;
  }
  function addNativeCounts(links) {
    const counts = new Map((rows ?? []).filter((row) => row.id && row.index && row.count)
      .map((row) => [`/series/${row.id}`, row.count]));
    for (const [link, suffix] of nativeCounts) {
      if (!links.has(link) || !counts.has(link.getAttribute("href"))) {
        remove(suffix);
        nativeCounts.delete(link);
      }
    }
    for (const link of links) {
      const count = counts.get(link.getAttribute("href"));
      if (!count) continue;
      const text = ` of ${count}`;
      const suffix = nativeCounts.get(link);
      if (suffix?.parentNode === link) {
        if (suffix.data !== text) suffix.data = text;
      } else if (!/\s+of\s+\d+\s*$/.test(link.textContent)) {
        const newSuffix = document.createTextNode(text);
        link.append(newSuffix);
        nativeCounts.set(link, newSuffix);
      }
    }
  }
  function makeHost() {
    const host = document.createElement("div");
    host.dataset.bscBookSeries = "";
    const shadow = host.attachShadow({ mode: "closed" });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`
      :host { display: block; margin-top: .5rem; }
      div { display: flex; flex-wrap: wrap; align-items: baseline; gap: .35rem; font: inherit; font-size: .875rem; }
      span { color: inherit; opacity: .8; }
      a, b { color: inherit; font-weight: 600; }
      a { text-decoration: underline; text-underline-offset: 2px; }
      a:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
    `);
    shadow.adoptedStyleSheets = [sheet];
    const line = document.createElement("div");
    const label = document.createElement("span");
    label.textContent = "Series";
    line.append(label);
    rows.forEach((row, index) => {
      if (index) {
        const separator = document.createElement("span");
        separator.textContent = "·";
        line.append(separator);
      }
      const link = document.createElement(row.id ? "a" : "b");
      if (row.id) link.href = `/series/${row.id}`;
      const position = row.index ? ` #${row.index}${row.count ? ` of ${row.count}` : ""}` : "";
      link.textContent = row.name + position;
      line.append(link);
    });
    shadow.append(line);
    return host;
  }
  function render() {
    const headings = [...document.querySelectorAll("main h1, [role=main] h1")];
    const nativeLinks = new Map(headings.map((heading) => [heading, nativeSeriesLinks(heading)]));
    addNativeCounts(new Set([...nativeLinks.values()].flat()));
    for (const [heading, host] of hosts) {
      if (!nativeLinks.has(heading) || !host.isConnected || nativeLinks.get(heading).length) {
        remove(host);
        hosts.delete(heading);
      }
    }
    if (!rows?.length) return;
    for (const heading of headings) {
      if (hosts.has(heading) || nativeLinks.get(heading).length) continue;
      const host = makeHost();
      heading.after(host);
      hosts.set(heading, host);
    }
  }
  function sync() {
    const match = /^\/book\/(\d+)\/?$/.exec(location.pathname);
    const tab = new URLSearchParams(location.search).get("tab");
    const id = match && (!tab || tab === "details") ? Number(match[1]) : null;
    if (id !== bookId) {
      bookId = id;
      rows = null;
      const request = ++generation;
      clear();
      if (id) {
        bookorbitCounts.getBookSeries(id).then((result) => {
          if (request !== generation) return;
          rows = result;
          render();
        }).catch(() => { /* BookOrbit remains usable if the lookup fails. */ });
      }
    }
    if (id) render();
  }
  globalThis.bookorbitBookDetails = { sync };
})();
