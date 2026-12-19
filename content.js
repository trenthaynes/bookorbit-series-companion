(() => {
  "use strict";
  if (window.__bookorbitSeriesCompanion) return;
  window.__bookorbitSeriesCompanion = true;
  const HOST_ID = "bookorbit-series-companion";
  let host, root, panel, opener, restoreSaved, lastPath = "", activeRequest = 0;
  let missingHost = null, missingEntries = [], missingRequest = 0;
  let selected = null, checks = {}, exclusions = {}, languageFilter = "all", includeUnknown = true;
  const el = (tag, text, cls) => {
    const n = document.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };
  const rowKey = (row) =>
    Number.isSafeInteger(Number(row.id)) && Number(row.id) > 0
      ? `row:${Number(row.id)}`
      : Number.isSafeInteger(Number(row.book?.id)) && Number(row.book.id) > 0
      ? `book:${Number(row.book.id)}`
      : null;
  async function send(message) {
    let response;
    try {
      response = await chrome.runtime.sendMessage(message);
    } catch {
      throw new Error("The extension was reloaded. Refresh this BookOrbit page.");
    }
    if (!response?.ok) throw new Error(response?.error || "The request could not be completed.");
    return response.value;
  }
  function currentSeriesName() {
    if (!/^\/series\/\d+\/?$/.test(location.pathname)) return "";
    const heading = document.querySelector('main h1, [role="main"] h1, h1');
    const name = heading?.textContent?.trim() || "";
    return /^(series|browse series)$/i.test(name) ? "" : name.slice(0, 150);
  }
  function message(text, type = "") {
    const n = root?.querySelector(".bsc-message");
    if (!n) return;
    n.textContent = text;
    n.className = `bsc-message ${type}`;
  }
  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }
  function setLoading(busy) {
    root.querySelectorAll('button, input[type="search"], input[type="text"]').forEach((n) => {
      if (!n.classList.contains("bsc-close")) n.disabled = busy;
    });
  }
  function attachMissing() {
    if (!missingEntries.length || !/^\/series\/\d+\/?$/.test(location.pathname)) {
      missingHost?.remove();
      return;
    }
    const sentinel = document.querySelector('[data-testid="series-books-sentinel"]');
    const container = sentinel?.parentElement;
    if (!container || container.tagName !== "SECTION") return;
    if (missingHost?.isConnected && missingHost.parentElement === container) return;
    missingHost?.remove();
    missingHost = el("div");
    missingHost.id = "bookorbit-companion-missing";
    const shadow = missingHost.attachShadow({ mode: "closed" });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(MISSING_STYLE);
    shadow.adoptedStyleSheets = [sheet];
    const section = el("section");
    section.setAttribute("aria-label", "Missing books from your checklist");
    section.append(
      el("h3", "Missing from your checklist"),
      el("p", "Based on your saved checklist, not an automatic BookOrbit library match."),
    );
    const cards = el("div", undefined, "cards");
    for (const row of missingEntries) {
      const card = el("div", undefined, "card");
      const position = row.position === null || row.position === undefined
        ? "Unnumbered"
        : `#${row.position}`;
      card.append(
        el("span", position, "number"),
        el("strong", row.book.title),
        el("span", "Missing · Series Companion", "badge"),
      );
      cards.append(card);
    }
    section.append(cards);
    shadow.append(section);
    container.insertBefore(missingHost, sentinel);
  }
  async function refreshMissing() {
    const route = location.pathname;
    const request = ++missingRequest;
    missingEntries = [];
    missingHost?.remove();
    missingHost = null;
    if (!/^\/series\/\d+\/?$/.test(route)) return;
    try {
      const saved = await send({ type: "GET_SAVED_LIST" });
      if (
        !saved || !Array.isArray(saved.entries) || request !== missingRequest ||
        location.pathname !== route
      ) return;
      const [savedChecks, savedExclusions] = await Promise.all([
        send({ type: "GET_CHECKS", id: Number(saved.id) }),
        send({ type: "GET_EXCLUSIONS", id: Number(saved.id) }),
      ]);
      if (request !== missingRequest || location.pathname !== route) return;
      missingEntries = saved.entries.filter((row) =>
        row?.book?.id && row.book.title && !savedChecks?.[String(row.book.id)] &&
        !savedExclusions?.[rowKey(row)]
      );
      attachMissing();
    } catch { /* The checklist panel reports errors when opened. */ }
  }
  function build() {
    host = el("div", undefined, HOST_ID);
    host.id = HOST_ID;
    document.body.append(host);
    root = host.attachShadow({ mode: "closed" });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(PANEL_STYLE);
    root.adoptedStyleSheets = [sheet];
    opener = el("button", "Series checklist", "bsc-launch");
    opener.type = "button";
    opener.setAttribute("aria-expanded", "false");
    root.append(opener);
    panel = el("section", undefined, "bsc-panel");
    panel.hidden = true;
    panel.setAttribute("aria-label", "Series checklist");
    root.append(panel);
    const header = el("header");
    const heading = el("div");
    heading.append(el("strong", "Series checklist"), el("small", "Hardcover catalog"));
    header.append(heading);
    const close = el("button", "×", "bsc-close");
    close.type = "button";
    close.setAttribute("aria-label", "Close series checklist");
    header.append(close);
    panel.append(header);
    const main = el("div", undefined, "bsc-main");
    panel.append(main);
    const form = el("form", undefined, "bsc-search");
    const label = el("label", "Series name");
    const input = el("input");
    input.type = "search";
    input.maxLength = 150;
    input.required = true;
    input.placeholder = "Search Hardcover";
    label.append(input);
    const authorLabel = el("label", "Author (optional)");
    const authorWrap = el("span", undefined, "bsc-author-wrap");
    const authorInput = el("input");
    authorInput.type = "text";
    authorInput.maxLength = 150;
    authorInput.placeholder = "Filter by author";
    const clearAuthor = el("button", "×", "bsc-clear-author");
    clearAuthor.type = "button";
    clearAuthor.setAttribute("aria-label", "Clear author");
    clearAuthor.addEventListener("click", () => {
      authorInput.value = "";
      authorInput.focus();
    });
    authorWrap.append(authorInput, clearAuthor);
    authorLabel.append(authorWrap);
    const submit = el("button", "Search");
    submit.type = "submit";
    form.append(label, authorLabel, submit);
    main.append(form);
    const toolbar = el("div", undefined, "bsc-toolbar");
    const settings = el("button", "Settings", "bsc-link");
    settings.type = "button";
    const audible = el("a", "Search Audible ↗", "bsc-link");
    audible.target = "_blank";
    audible.rel = "noopener noreferrer";
    audible.href = "https://www.audible.com/search";
    toolbar.append(settings, audible);
    main.append(toolbar);
    main.append(el("p", "Search for a series, then choose the matching result.", "bsc-message"));
    const results = el("div", undefined, "bsc-results");
    results.setAttribute("aria-live", "polite");
    main.append(results);
    const list = el("div", undefined, "bsc-list");
    list.setAttribute("aria-live", "polite");
    main.append(list);
    const foot = el(
      "p",
      "Saved lists and checks are stored in this browser profile. BookOrbit changes only when you confirm a count update.",
      "bsc-foot",
    );
    main.append(foot);
    opener.addEventListener("click", () => {
      panel.hidden = false;
      opener.hidden = true;
      opener.setAttribute("aria-expanded", "true");
      if (!input.value) input.value = currentSeriesName();
      updateAudible();
      input.focus();
    });
    close.addEventListener("click", () => {
      panel.hidden = true;
      opener.hidden = false;
      opener.setAttribute("aria-expanded", "false");
      opener.focus();
    });
    settings.addEventListener("click", async () => {
      try {
        await send({ type: "OPEN_SETTINGS" });
      } catch (e) {
        message(e.message, "bsc-error");
      }
    });
    const updateAudible = () => {
      const url = new URL("https://www.audible.com/search");
      url.searchParams.set("keywords", input.value.trim());
      audible.href = url.href;
    };
    input.addEventListener("input", updateAudible);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const request = ++activeRequest;
      selected = null;
      clear(results);
      clear(list);
      updateAudible();
      setLoading(true);
      message("Searching Hardcover…");
      try {
        const found = await send({ type: "SEARCH", name: input.value });
        if (request !== activeRequest) return;
        const author = authorInput.value.trim().toLocaleLowerCase();
        const matches = author
          ? found.filter((entry) => (entry.author?.name || "").toLocaleLowerCase().includes(author))
          : found;
        if (!matches.length) {
          message(
            author
              ? "No matching authors among the first 30 series results. Try a different author or series name."
              : "No matching series found. Try another name or search Audible.",
          );
          return;
        }
        message(
          `Choose a series (${matches.length} result${matches.length === 1 ? "" : "s"}${
            author ? " among the first 30 series matches" : ""
          }).`,
        );
        for (const entry of matches) {
          const button = el("button", undefined, "bsc-result");
          button.type = "button";
          const author = entry.author?.name || "Author not listed";
          button.append(
            el("strong", entry.name),
            el("span", `${author} · ${entry.books_count ?? "?"} catalog entries`),
          );
          button.addEventListener("click", () => showSeries(entry));
          results.append(button);
        }
      } catch (error) {
        if (request === activeRequest) message(error.message, "bsc-error");
      } finally {
        if (request === activeRequest) setLoading(false);
      }
    });
    async function showSeries(entry) {
      const request = ++activeRequest;
      selected = null;
      clear(list);
      setLoading(true);
      message("Loading every catalog entry…");
      try {
        const [series, saved, excluded, defaults] = await Promise.all([
          send({ type: "BOOKS", id: Number(entry.id) }),
          send({ type: "GET_CHECKS", id: Number(entry.id) }),
          send({ type: "GET_EXCLUSIONS", id: Number(entry.id) }),
          send({ type: "GET_LANGUAGE_DEFAULTS" }),
        ]);
        if (request !== activeRequest) return;
        selected = series;
        checks = saved;
        exclusions = excluded || {};
        languageFilter = typeof defaults?.language === "string" ? defaults.language : "all";
        includeUnknown = typeof defaults?.includeUnknown === "boolean"
          ? defaults.includeUnknown
          : true;
        clear(results);
        renderList();
      } catch (error) {
        if (request === activeRequest) message(error.message, "bsc-error");
      } finally {
        if (request === activeRequest) setLoading(false);
      }
    }
    restoreSaved = async () => {
      if (!/^\/series\/\d+\/?$/.test(location.pathname)) return;
      const request = ++activeRequest;
      try {
        const saved = await send({ type: "GET_SAVED_LIST" });
        if (!saved || !Array.isArray(saved.entries) || request !== activeRequest) return;
        const [savedChecks, savedExclusions] = await Promise.all([
          send({ type: "GET_CHECKS", id: Number(saved.id) }),
          send({ type: "GET_EXCLUSIONS", id: Number(saved.id) }),
        ]);
        if (request !== activeRequest) return;
        selected = saved;
        checks = savedChecks;
        exclusions = savedExclusions || {};
        languageFilter = "all";
        clear(results);
        renderList();
        message(`Saved checklist: ${root.querySelector(".bsc-message").textContent}`);
      } catch (error) {
        if (request === activeRequest) message(error.message, "bsc-error");
      }
    };
    function renderLanguageFilters(available) {
      const filterLabel = el("label", "Language", "bsc-filter");
      const filter = el("select");
      filter.setAttribute("aria-label", "Filter by language");
      const options = [
        ["all", "All languages"],
        ...[...available].sort((a, b) => a[1].localeCompare(b[1])),
        ["unknown", "Unknown language only"],
      ];
      for (const [value, label] of options) {
        const option = el("option", label);
        option.value = value;
        filter.append(option);
      }
      filter.value = languageFilter;
      filterLabel.append(filter);
      list.append(filterLabel);
      filter.addEventListener("change", () => {
        languageFilter = filter.value;
        renderList();
      });
      if (languageFilter !== "all" && languageFilter !== "unknown") {
        const label = el("label", undefined, "bsc-unknown");
        const input = el("input");
        input.type = "checkbox";
        input.checked = includeUnknown;
        label.append(input, document.createTextNode(" Include entries with unknown language"));
        list.append(label);
        input.addEventListener("change", () => {
          includeUnknown = input.checked;
          renderList();
        });
      }
      list.append(
        el(
          "p",
          "Language uses Hardcover’s default audiobook, ebook, and print editions. Other editions may be available in different languages.",
          "bsc-note",
        ),
      );
      if (selected.languageWarning) {
        list.append(
          el(
            "p",
            "Some language information could not be loaded; affected entries are treated as unknown.",
            "bsc-error",
          ),
        );
      }
    }

    function renderChecklistActions(visible, included) {
      const save = el(
        "button",
        `Save checklist (${included.length} included) for this BookOrbit series`,
        "bsc-save",
      );
      save.type = "button";
      save.disabled = !included.length;
      list.append(save);
      save.addEventListener("click", async () => {
        save.disabled = true;
        try {
          await send({ type: "SAVE_LIST", series: { ...selected, entries: visible } });
          message(
            `Saved checklist with ${included.length} included entries. Excluded entries remain available to restore.`,
          );
          refreshMissing();
        } catch (error) {
          message(error.message, "bsc-error");
        } finally {
          save.disabled = false;
        }
      });
      if (!included.length) return;
      {
        const box = el("div", undefined, "bsc-sync");
        const countLabel = el("label", "Expected count in BookOrbit");
        const count = el("input");
        count.type = "number";
        count.min = "1";
        count.max = "10000";
        count.value = String(included.length);
        countLabel.append(count);
        const preview = el("button", "Review count update");
        preview.type = "button";
        const review = el("div", undefined, "bsc-review");
        box.append(countLabel, preview, review);
        list.append(box);
        box.append(
          el(
            "p",
            "Review the count: collections, fractional positions and duplicate records may affect the correct total.",
            "bsc-note",
          ),
        );
        preview.addEventListener("click", async () => {
          clear(review);
          preview.disabled = true;
          const route = location.pathname;
          const seriesId = Number(route.match(/^\/series\/(\d+)/)[1]);
          try {
            if (included.some((row) => !row.book?.id || !row.book.title)) {
              throw new Error(
                "Some included catalog entries are unavailable. Resolve the list before updating the count.",
              );
            }
            const plan = await bookorbitCounts.prepare(seriesId, Number(count.value));
            if (!box.isConnected || location.pathname !== route) return;
            review.append(
              el(
                "p",
                `BookOrbit: ${plan.seriesName} · Current: ${
                  plan.oldCount ?? "not set"
                } · Proposed: ${plan.count}`,
              ),
              el(
                "p",
                `Using ${plan.bookTitle} in ${plan.libraryName}. This changes the shared series count.`,
                "bsc-note",
              ),
            );
            if (plan.oldCount === plan.count) {
              review.append(el("p", "BookOrbit already has this count.", "bsc-note"));
              return;
            }
            const apply = el("button", "Update BookOrbit count");
            apply.type = "button";
            review.append(apply);
            count.addEventListener("input", () => clear(review), { once: true });
            apply.addEventListener("click", async (event) => {
              if (!event.isTrusted || location.pathname !== route) return;
              apply.disabled = true;
              try {
                if (
                  !await send({ type: "GET_SITE" }) || location.pathname !== route ||
                  !box.isConnected
                ) return;
                await bookorbitCounts.apply(plan);
                if (box.isConnected) {
                  clear(review);
                  review.append(
                    el(
                      "p",
                      `BookOrbit confirmed ${plan.count} for ${plan.seriesName}. Refresh the page to see updated gaps.`,
                    ),
                  );
                }
              } catch (error) {
                if (box.isConnected) {
                  clear(review);
                  review.append(el("p", error.message, "bsc-error"));
                }
              }
            });
          } catch (error) {
            if (box.isConnected) review.append(el("p", error.message, "bsc-error"));
          } finally {
            if (box.isConnected) preview.disabled = false;
          }
        });
      }
    }

    function renderBulkExclusions(visible) {
      const keys = [...new Set(visible
        .filter((row) => row?.book?.id && row.book.title)
        .map(rowKey)
        .filter(Boolean))];
      if (!keys.length) return;
      const seriesAtRender = selected;
      for (const exclude of [true, false]) {
        const pending = keys.filter((key) => Boolean(exclusions[key]) !== exclude);
        const button = el(
          "button",
          exclude ? "Exclude all visible" : "Restore all visible",
          exclude ? "bsc-exclude-all" : "bsc-restore-all",
        );
        button.type = "button";
        button.disabled = !pending.length;
        list.append(button);
        button.addEventListener("click", async () => {
          const controls = [...list.querySelectorAll(".bsc-exclude, .bsc-exclude-all, .bsc-restore-all")];
          const disabled = controls.map((control) => control.disabled);
          controls.forEach((control) => { control.disabled = true; });
          try {
            await send({
              type: exclude ? "EXCLUDE_ENTRIES" : "RESTORE_ENTRIES",
              id: Number(seriesAtRender.id),
              entryKeys: pending,
            });
            if (selected !== seriesAtRender) return;
            for (const key of pending) {
              if (exclude) exclusions[key] = true;
              else delete exclusions[key];
            }
            const scroller = list.closest(".bsc-main");
            const scrollTop = scroller?.scrollTop;
            renderList();
            if (scroller && scrollTop !== undefined) scroller.scrollTop = scrollTop;
            refreshMissing();
          } catch (error) {
            controls.forEach((control, index) => { control.disabled = disabled[index]; });
            message(error.message, "bsc-error");
          }
        });
      }
    }

    function renderEntry(row) {
      const seriesAtRender = selected;
      const book = row?.book;
      if (!book?.id || !book.title) {
        const missing = el("p", "An entry is unavailable from Hardcover.", "bsc-note");
        list.append(missing);
        return;
      }
      const key = rowKey(row);
      const isExcluded = Boolean(exclusions[key]);
      const wrap = el("div", undefined, `bsc-book${isExcluded ? " bsc-excluded" : ""}`);
      const bookLabel = el("label", undefined, "bsc-book-label");
      const check = el("input");
      check.type = "checkbox";
      check.checked = Boolean(checks[String(book.id)]);
      check.setAttribute("aria-label", `I have ${book.title}`);
      const desc = el("span");
      const num = row.position === null || row.position === undefined
        ? "Unnumbered"
        : `#${row.position}`;
      desc.append(el("strong", `${num}  ${book.title}`));
      const status = el("small", isExcluded ? "Excluded" : check.checked ? "Have" : "Missing");
      desc.append(status);
      const tags = [];
      if (row.compilation) tags.push("Collection");
      if (row.details) tags.push(row.details);
      if (book.canonical_id) tags.push("Alternate catalog entry");
      if (book.release_date) tags.push(book.release_date);
      if (tags.length) desc.append(el("small", tags.join(" · ")));
      bookLabel.append(check, desc);
      wrap.append(bookLabel);
      const toggle = el("button", isExcluded ? "Restore" : "Exclude", "bsc-exclude");
      toggle.type = "button";
      toggle.dataset.entryKey = key;
      toggle.setAttribute("aria-label", `${isExcluded ? "Restore" : "Exclude"} ${book.title}`);
      wrap.append(toggle);
      list.append(wrap);
      toggle.addEventListener("click", async () => {
        toggle.disabled = true;
        try {
          await send({
            type: "SET_EXCLUSION",
            id: Number(selected.id),
            entryKey: key,
            excluded: !isExcluded,
          });
          if (selected !== seriesAtRender) return;
          if (isExcluded) delete exclusions[key];
          else exclusions[key] = true;
          const scroller = list.closest(".bsc-main");
          const scrollTop = scroller?.scrollTop;
          const restoreFocus = root.activeElement === toggle;
          renderList();
          if (scroller && scrollTop !== undefined) scroller.scrollTop = scrollTop;
          if (restoreFocus) {
            const replacement = [...list.querySelectorAll(".bsc-exclude")]
              .find((button) => button.dataset.entryKey === key);
            replacement?.focus({ preventScroll: true });
          }
          refreshMissing();
        } catch (error) {
          toggle.disabled = false;
          message(error.message, "bsc-error");
        }
      });
      check.disabled = isExcluded;
      check.addEventListener("change", async () => {
        const value = check.checked;
        check.disabled = true;
        try {
          await send({
            type: "SET_CHECK",
            id: Number(selected.id),
            bookId: Number(book.id),
            checked: value,
          });
          if (selected !== seriesAtRender) return;
          checks[String(book.id)] = value;
          status.textContent = value ? "Have" : "Missing";
          refreshMissing();
        } catch (error) {
          check.checked = !value;
          message(error.message, "bsc-error");
        } finally {
          check.disabled = false;
        }
      });
    }

    function renderList() {
      clear(list);
      if (!selected) return;
      const entries = selected.entries;
      const languageKey = (language) => {
        const key = String(language.code2 || language.code3 || language.language || "")
          .toLowerCase();
        return key === "eng" || key === "english" ? "en" : key;
      };
      const available = new Map([["en", "English"]]);
      for (const row of entries) {
        for (const language of row.book?.languages || []) {
          const key = languageKey(language);
          if (key) available.set(key, language.language || key);
        }
      }
      if (
        languageFilter !== "all" && languageFilter !== "unknown" && !available.has(languageFilter)
      ) {
        let label = languageFilter;
        try {
          label = new Intl.DisplayNames(["en"], { type: "language" }).of(languageFilter) ||
            languageFilter;
        } catch {}
        available.set(languageFilter, label);
      }
      const visible = entries.filter((row) => {
        const languages = row.book?.languages || [];
        return languageFilter === "all" ||
          (languageFilter === "unknown"
            ? !languages.length
            : languages.some((language) => languageKey(language) === languageFilter) ||
              (!languages.length && includeUnknown));
      });
      const included = visible.filter((row) => !exclusions[rowKey(row)]);
      message(
        `${selected.name} · ${included.length} included of ${visible.length} visible catalog entries`,
      );
      const sub = el("p", selected.author?.name || "Author not listed", "bsc-sub");
      list.append(sub);
      if (!entries.length) {
        list.append(el("p", "No books were returned for this series."));
        return;
      }
      renderLanguageFilters(available);
      const note = el(
        "p",
        "Includes novellas, collections, and duplicate catalog entries when provided.",
        "bsc-note",
      );
      list.append(note);
      renderBulkExclusions(visible);
      if (SERIES_PATH.exec(location.pathname)?.[1]) renderChecklistActions(visible, included);
      if (!visible.length) {
        list.append(el("p", "No entries match this language filter.", "bsc-note"));
      }
      for (const row of visible) renderEntry(row);
      const source = el("a", "Open series on Hardcover ↗", "bsc-source");
      source.href = `https://hardcover.app/series/${encodeURIComponent(selected.slug)}`;
      source.target = "_blank";
      source.rel = "noopener noreferrer";
      list.append(source);
    }
  }
  function syncRoute() {
    globalThis.bookorbitBookDetails?.sync();
    const eligible = SERIES_PATH.test(location.pathname);
    if (!eligible) {
      if (host) host.remove();
      missingHost?.remove();
      missingHost = null;
      missingEntries = [];
      missingRequest++;
      host =
        root =
        panel =
        opener =
          null;
      lastPath = "";
      activeRequest++;
      selected = null;
      return;
    }
    if (!host?.isConnected) build();
    const route = location.pathname;
    if (route !== lastPath) {
      lastPath = route;
      activeRequest++;
      selected = null;
      clear(root.querySelector(".bsc-results"));
      clear(root.querySelector(".bsc-list"));
      const input = root.querySelector('input[type="search"]');
      input.value = "";
      message("Search for a series, then choose the matching result.");
      setLoading(false);
      restoreSaved();
      refreshMissing();
    } else attachMissing();
  }
  // BookOrbit is a single-page app; navigation may not reload the extension.
  async function start() {
    if (await send({ type: "GET_SITE" }) !== true) return;
    let scheduled = false;
    const observer = new MutationObserver(() => {
      if (!scheduled) {
        scheduled = true;
        requestAnimationFrame(() => {
          scheduled = false;
          syncRoute();
        });
      }
    });
    observer.observe(document.documentElement, { subtree: true, childList: true });
    window.addEventListener("popstate", syncRoute);
    syncRoute();
    chrome.storage?.onChanged?.addListener((changes, area) => {
      if (
        area === "local" &&
        Object.keys(changes).some((key) =>
          key.startsWith("checks:hardcover:") || key.startsWith("exclusions:hardcover:") ||
          key.startsWith("saved-list:bookorbit:")
        )
      ) refreshMissing();
    });
  }
  start().catch(() => {});
})();
