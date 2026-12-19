const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { JSDOM } = require(
  require.resolve("jsdom", { paths: [__dirname, "/usr/lib/node_modules/@bitwarden/cli"] }),
);
const pause = () => new Promise((r) => setTimeout(r, 35));
async function loadContent(window) {
  const original = window.Element.prototype.attachShadow;
  window.Element.prototype.attachShadow = function (options) {
    return original.call(this, { ...options, mode: "open" });
  };
  window.CSSStyleSheet.prototype.replaceSync = () => {};
  const sendMessage = window.chrome.runtime.sendMessage;
  window.chrome.runtime.sendMessage = (message) =>
    message.type === "GET_SITE" ? Promise.resolve({ ok: true, value: true }) : sendMessage(message);
  window.eval(
    ["server.js", "panel-style.js", "content.js"].map((file) =>
      fs.readFileSync(__dirname + "/" + file, "utf8")
    ).join("\n"),
  );
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}
test("opens on series pages, searches, displays all entries, and stores checks across SPA navigation", async () => {
  const dom = new JSDOM(
    "<!doctype html><html><body><main><h1>Ascendant</h1></main></body></html>",
    {
      url: "http://192.0.2.24:3000/series/189",
      runScripts: "outside-only",
      pretendToBeVisual: true,
    },
  );
  const { window } = dom;
  const calls = [], saved = {};
  window.chrome = {
    runtime: {
      getURL: (p) => "chrome-extension://test/" + p,
      sendMessage: async (m) => {
        calls.push(m);
        if (m.type === "SEARCH") {
          return {
            ok: true,
            value: [{
              id: 8,
              name: "Ascendant",
              author: { name: "Craig Alanson" },
              books_count: 3,
            }],
          };
        }
        if (m.type === "BOOKS") {
          return {
            ok: true,
            value: {
              id: 8,
              name: "Ascendant",
              slug: "ascendant",
              entries: [{ position: 1, book: { id: 1, title: "Ascendant" } }, {
                position: 2.5,
                book: { id: 2, title: "A novella" },
              }, { position: null, compilation: true, book: { id: 3, title: "Collection" } }],
            },
          };
        }
        if (m.type === "GET_CHECKS") return { ok: true, value: { ...saved } };
        if (m.type === "SET_CHECK") {
          saved[m.bookId] = m.checked;
          return { ok: true, value: true };
        }
        return { ok: true, value: true };
      },
    },
  };
  await loadContent(window);
  let host = window.document.querySelector("#bookorbit-series-companion");
  assert.ok(host);
  let root = host.shadowRoot;
  root.querySelector(".bsc-launch").click();
  assert.equal(root.querySelector("input[type=search]").value, "Ascendant");
  root.querySelector("form").dispatchEvent(
    new window.Event("submit", { bubbles: true, cancelable: true }),
  );
  await pause();
  assert.match(root.querySelector(".bsc-result").textContent, /Craig Alanson/);
  root.querySelector(".bsc-result").click();
  await pause();
  assert.equal(root.querySelectorAll(".bsc-book").length, 3);
  assert.match(root.querySelector(".bsc-list").textContent, /#2.5/);
  assert.match(root.querySelector(".bsc-list").textContent, /Unnumbered/);
  const checkbox = root.querySelector(".bsc-book input");
  checkbox.checked = true;
  checkbox.dispatchEvent(new window.Event("change", { bubbles: true }));
  await pause();
  assert.equal(saved[1], true);
  window.history.pushState({}, "", "/book/1");
  window.document.body.append(window.document.createElement("div"));
  await pause();
  assert.equal(window.document.querySelector("#bookorbit-series-companion"), null);
  window.history.pushState({}, "", "/series/189");
  window.document.body.append(window.document.createElement("div"));
  await pause();
  host = window.document.querySelector("#bookorbit-series-companion");
  assert.ok(host);
  root = host.shadowRoot;
  root.querySelector(".bsc-launch").click();
  root.querySelector("form").dispatchEvent(
    new window.Event("submit", { bubbles: true, cancelable: true }),
  );
  await pause();
  root.querySelector(".bsc-result").click();
  await pause();
  assert.equal(root.querySelector(".bsc-book input").checked, true);
  await pause();
});
test("filters known languages while preserving unknown entries and checks", async () => {
  const dom = new JSDOM("<!doctype html><body></body>", {
    url: "http://192.0.2.24:3000/series",
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const { window } = dom;
  const saved = { 1: true };
  window.chrome = {
    runtime: {
      getURL: (p) => p,
      sendMessage: async (m) => ({
        ok: true,
        value: m.type === "SEARCH" ? [{ id: 8, name: "Series" }] : m.type === "BOOKS"
          ? {
            id: 8,
            name: "Series",
            slug: "series",
            entries: [{
              book: { id: 1, title: "English", languages: [{ code2: "en", language: "English" }] },
            }, {
              book: { id: 2, title: "French", languages: [{ code2: "fr", language: "French" }] },
            }, { book: { id: 3, title: "Unknown", languages: [] } }],
          }
          : m.type === "GET_CHECKS"
          ? saved
          : true,
      }),
    },
  };
  await loadContent(window);
  const root = window.document.querySelector("#bookorbit-series-companion").shadowRoot;
  root.querySelector("form").dispatchEvent(
    new window.Event("submit", { bubbles: true, cancelable: true }),
  );
  await pause();
  root.querySelector(".bsc-result").click();
  await pause();
  let filter = root.querySelector("select");
  filter.value = "en";
  filter.dispatchEvent(new window.Event("change"));
  assert.equal(root.querySelectorAll(".bsc-book").length, 2);
  assert.equal(root.querySelector(".bsc-book input").checked, true);
  let unknown = root.querySelector(".bsc-unknown input");
  unknown.checked = false;
  unknown.dispatchEvent(new window.Event("change"));
  assert.equal(root.querySelectorAll(".bsc-book").length, 1);
  filter = root.querySelector("select");
  filter.value = "unknown";
  filter.dispatchEvent(new window.Event("change"));
  assert.match(root.querySelector(".bsc-book").textContent, /Unknown/);
  filter = root.querySelector("select");
  filter.value = "all";
  filter.dispatchEvent(new window.Event("change"));
  assert.equal(root.querySelectorAll(".bsc-book").length, 3);
  assert.equal(root.querySelector(".bsc-book input").checked, true);
  await pause();
});
test("filters series by the optional author without changing the series query", async () => {
  const dom = new JSDOM("<!doctype html><body></body>", {
    url: "http://192.0.2.24:3000/series",
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const { window } = dom;
  let query;
  window.chrome = {
    runtime: {
      getURL: (p) => p,
      sendMessage: async (m) => {
        query = m;
        return {
          ok: true,
          value: [{ id: 1, name: "Avalon", author: { name: "Marion Zimmer Bradley" } }, {
            id: 2,
            name: "Avalon",
            author: { name: "Another Author" },
          }, { id: 3, name: "Avalon" }],
        };
      },
    },
  };
  await loadContent(window);
  const root = window.document.querySelector("#bookorbit-series-companion").shadowRoot;
  root.querySelector("input[type=search]").value = "Avalon";
  root.querySelector("input[type=text]").value = "BRADLEY";
  root.querySelector("form").dispatchEvent(
    new window.Event("submit", { bubbles: true, cancelable: true }),
  );
  await pause();
  assert.equal(query.name, "Avalon");
  assert.equal(root.querySelectorAll(".bsc-result").length, 1);
  assert.match(root.querySelector(".bsc-result").textContent, /Marion Zimmer Bradley/);
  assert.match(root.querySelector(".bsc-message").textContent, /first 30/);
  await pause();
});
test("clears author and restores the saved filtered list with Have and Missing states", async () => {
  const dom = new JSDOM("<!doctype html><body></body>", {
    url: "http://192.0.2.24:3000/series/12",
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const { window } = dom;
  let saved = null;
  const checks = { 1: true };
  const series = {
    id: 9,
    name: "Avalon",
    slug: "avalon",
    entries: [{
      position: 1,
      book: { id: 1, title: "One", languages: [{ code2: "en", language: "English" }] },
    }, {
      position: 2,
      book: { id: 2, title: "Two", languages: [{ code2: "en", language: "English" }] },
    }, {
      position: 3,
      book: { id: 3, title: "French", languages: [{ code2: "fr", language: "French" }] },
    }],
  };
  window.chrome = {
    runtime: {
      getURL: (p) => p,
      sendMessage: async (m) => ({
        ok: true,
        value: m.type === "GET_SAVED_LIST"
          ? saved
          : m.type === "SAVE_LIST"
          ? (saved = structuredClone(m.series), true)
          : m.type === "SEARCH"
          ? [{ id: 9, name: "Avalon" }]
          : m.type === "BOOKS"
          ? series
          : m.type === "GET_CHECKS"
          ? checks
          : true,
      }),
    },
  };
  await loadContent(window);
  const root = window.document.querySelector("#bookorbit-series-companion").shadowRoot;
  const author = root.querySelector("input[type=text]");
  author.value = "Bradley";
  root.querySelector(".bsc-clear-author").click();
  assert.equal(author.value, "");
  root.querySelector("form").dispatchEvent(
    new window.Event("submit", { bubbles: true, cancelable: true }),
  );
  await pause();
  root.querySelector(".bsc-result").click();
  await pause();
  const filter = root.querySelector("select");
  filter.value = "en";
  filter.dispatchEvent(new window.Event("change"));
  root.querySelector(".bsc-save").click();
  await pause();
  assert.equal(saved.entries.length, 2);
  assert.match(root.querySelector(".bsc-book").textContent, /Have/);
  assert.match(root.querySelectorAll(".bsc-book")[1].textContent, /Missing/);
  window.history.pushState({}, "", "/series/13");
  window.document.body.append(window.document.createElement("div"));
  await pause();
  window.history.pushState({}, "", "/series/12");
  window.document.body.append(window.document.createElement("div"));
  await pause();
  assert.equal(root.querySelectorAll(".bsc-book").length, 2);
  assert.match(root.querySelector(".bsc-message").textContent, /Saved checklist/);
  await pause();
});
test("excludes a collection from the count, persists it with the checklist, and restores it", async () => {
  const dom = new JSDOM("<!doctype html><body></body>", {
    url: "http://192.0.2.24:3000/series/12",
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const { window } = dom;
  let saved = null;
  const exclusions = {};
  const checks = { 1: true };
  const series = {
    id: 9,
    name: "Arc of a Scythe",
    slug: "scythe",
    entries: [{ id: 10, position: 1, book: { id: 1, title: "Scythe" } }, {
      id: 11,
      position: 2,
      book: { id: 2, title: "Thunderhead" },
    }, { id: 12, position: 3, compilation: true, book: { id: 3, title: "Collection" } }],
  };
  window.chrome = {
    runtime: {
      getURL: (p) => p,
      sendMessage: async (m) => {
        let value = true;
        if (m.type === "GET_SAVED_LIST") value = saved;
        if (m.type === "SEARCH") value = [{ id: 9, name: series.name }];
        if (m.type === "BOOKS") value = series;
        if (m.type === "GET_CHECKS") value = checks;
        if (m.type === "GET_EXCLUSIONS") value = { ...exclusions };
        if (m.type === "SET_EXCLUSION") {
          if (m.excluded) exclusions[m.entryKey] = true;
          else delete exclusions[m.entryKey];
        }
        if (m.type === "SAVE_LIST") saved = structuredClone(m.series);
        return { ok: true, value };
      },
    },
  };
  await loadContent(window);
  const root = window.document.querySelector("#bookorbit-series-companion").shadowRoot;
  root.querySelector("form").dispatchEvent(
    new window.Event("submit", { bubbles: true, cancelable: true }),
  );
  await pause();
  root.querySelector(".bsc-result").click();
  await pause();
  root.querySelectorAll(".bsc-exclude")[2].click();
  await pause();
  assert.match(root.querySelector(".bsc-message").textContent, /2 included/);
  assert.match(root.querySelector(".bsc-excluded").textContent, /Collection/);
  assert.equal(root.querySelector(".bsc-book input").checked, true);
  root.querySelector(".bsc-save").click();
  await pause();
  assert.equal(saved.entries.length, 3);
  window.history.pushState({}, "", "/series/13");
  window.document.body.append(window.document.createElement("div"));
  await pause();
  window.history.pushState({}, "", "/series/12");
  window.document.body.append(window.document.createElement("div"));
  await pause();
  assert.match(root.querySelector(".bsc-message").textContent, /2 included/);
  root.querySelector(".bsc-excluded .bsc-exclude").click();
  await pause();
  assert.match(root.querySelector(".bsc-message").textContent, /3 included/);
  assert.equal(root.querySelector(".bsc-book input").checked, true);
  await pause();
});
test("previews the included count and ignores synthetic write clicks", async () => {
  const dom = new JSDOM("<!doctype html><body></body>", {
    url: "http://192.0.2.24:3000/series/12",
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const { window } = dom;
  let applied = 0;
  const plan = {
    seriesName: "Avalon",
    oldCount: 3,
    count: 2,
    bookTitle: "Mists",
    libraryName: "Review",
  };
  window.bookorbitCounts = {
    prepare: async (id, count) => {
      assert.equal(id, 12);
      assert.equal(count, 2);
      return plan;
    },
    apply: async (p) => {
      assert.equal(p, plan);
      applied++;
    },
  };
  window.chrome = {
    runtime: {
      getURL: (p) => p,
      sendMessage: async (m) => ({
        ok: true,
        value: m.type === "GET_SAVED_LIST"
          ? null
          : m.type === "SEARCH"
          ? [{ id: 9, name: "Avalon" }]
          : m.type === "BOOKS"
          ? {
            id: 9,
            name: "Avalon",
            slug: "avalon",
            entries: [{ id: 1, book: { id: 1, title: "One" } }, {
              id: 2,
              book: { id: 2, title: "Two" },
            }],
          }
          : m.type === "GET_CHECKS" || m.type === "GET_EXCLUSIONS"
          ? {}
          : true,
      }),
    },
  };
  await loadContent(window);
  const root = window.document.querySelector("#bookorbit-series-companion").shadowRoot;
  root.querySelector("form").dispatchEvent(
    new window.Event("submit", { bubbles: true, cancelable: true }),
  );
  await pause();
  root.querySelector(".bsc-result").click();
  await pause();
  assert.equal(applied, 0);
  root.querySelector(".bsc-sync button").click();
  await pause();
  assert.match(root.querySelector(".bsc-review").textContent, /Current: 3.*Proposed: 2/);
  assert.equal(applied, 0);
  root.querySelector(".bsc-review button").click();
  await pause();
  assert.equal(applied, 0);
  await pause();
});
test("renders saved unchecked and non-excluded titles in the series books card, including when it loads late", async () => {
  const dom = new JSDOM("<!doctype html><body><main></main></body>", {
    url: "http://192.0.2.24:3000/series/12",
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const { window } = dom;
  let saved = {
    id: 9,
    name: "Avalon",
    slug: "avalon",
    entries: [{ id: 10, position: 1, book: { id: 1, title: "Owned" } }, {
      id: 11,
      position: 2,
      book: { id: 2, title: "Missing Title" },
    }, { id: 12, position: 3, book: { id: 3, title: "Collection" } }],
  };
  const checks = { 1: true };
  const exclusions = { "row:12": true };
  let storageListener;
  window.chrome = {
    storage: {
      onChanged: {
        addListener(fn) {
          storageListener = fn;
        },
      },
    },
    runtime: {
      getURL: (p) => p,
      sendMessage: async (m) => ({
        ok: true,
        value: m.type === "GET_SAVED_LIST"
          ? saved
          : m.type === "GET_CHECKS"
          ? { ...checks }
          : m.type === "GET_EXCLUSIONS"
          ? { ...exclusions }
          : true,
      }),
    },
  };
  await loadContent(window);
  await pause();
  const container = window.document.createElement("section");
  container.innerHTML = '<div data-testid="series-books-sentinel"></div>';
  window.document.querySelector("main").append(container);
  await pause();
  let host = container.querySelector("#bookorbit-companion-missing");
  assert.ok(host);
  assert.match(host.shadowRoot.textContent, /Missing Title/);
  assert.doesNotMatch(host.shadowRoot.textContent, /Owned|Collection/);
  assert.match(host.shadowRoot.textContent, /not an automatic BookOrbit library match/);
  checks[2] = true;
  storageListener({ "checks:hardcover:9": {} }, "local");
  await pause();
  assert.equal(container.querySelector("#bookorbit-companion-missing"), null);
  checks[2] = false;
  storageListener({ "checks:hardcover:9": {} }, "local");
  await pause();
  assert.ok(container.querySelector("#bookorbit-companion-missing"));
  window.history.pushState({}, "", "/book/1");
  window.document.body.append(window.document.createElement("div"));
  await pause();
  assert.equal(container.querySelector("#bookorbit-companion-missing"), null);
  await pause();
});
test("applies saved language defaults to each new series, including a language absent from the data", async () => {
  const dom = new JSDOM("<!doctype html><body></body>", {
    url: "http://192.0.2.24:3000/series",
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const { window } = dom;
  let language = "fr";
  const entries = [
    { book: { id: 1, title: "English", languages: [{ code2: "en", language: "English" }] } },
    { book: { id: 2, title: "French", languages: [{ code2: "fr", language: "French" }] } },
    { book: { id: 3, title: "Unknown", languages: [] } },
  ];
  window.chrome = {
    runtime: {
      getURL: (p) => p,
      sendMessage: async (m) => ({
        ok: true,
        value: m.type === "SEARCH"
          ? [{ id: 9, name: "Series" }]
          : m.type === "BOOKS"
          ? { id: 9, name: "Series", slug: "series", entries }
          : m.type === "GET_LANGUAGE_DEFAULTS"
          ? { language, includeUnknown: false }
          : m.type === "GET_CHECKS" || m.type === "GET_EXCLUSIONS"
          ? {}
          : true,
      }),
    },
  };
  await loadContent(window);
  const root = window.document.querySelector("#bookorbit-series-companion").shadowRoot;
  const search = async () => {
    root.querySelector("form").dispatchEvent(
      new window.Event("submit", { bubbles: true, cancelable: true }),
    );
    await pause();
    root.querySelector(".bsc-result").click();
    await pause();
  };
  await search();
  assert.equal(root.querySelector("select").value, "fr");
  assert.equal(root.querySelector(".bsc-unknown input").checked, false);
  assert.equal(root.querySelectorAll(".bsc-book").length, 1);
  assert.match(root.querySelector(".bsc-book").textContent, /French/);
  language = "ja";
  await search();
  assert.equal(root.querySelector("select").value, "ja");
  assert.equal(root.querySelectorAll(".bsc-book").length, 0);
  assert.match(root.textContent, /No entries match/);
  await pause();
});
