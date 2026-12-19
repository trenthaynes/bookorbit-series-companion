const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
function setup(responses) {
  const data = { hardcoverToken: "secret-token", bookOrbitOrigin: "http://192.0.2.24:3000" },
    requests = [];
  let listener;
  const chrome = {
    permissions: { contains: async () => true },
    runtime: {
      id: "test-extension",
      getURL: (p) => "chrome-extension://test-extension/" + p,
      onMessage: {
        addListener(fn) {
          listener = fn;
        },
      },
      async openOptionsPage() {
        return true;
      },
    },
    storage: {
      local: {
        async setAccessLevel() {},
        async get(key) {
          return Array.isArray(key)
            ? Object.fromEntries(key.map((k) => [k, data[k]]))
            : { [key]: data[key] };
        },
        async set(obj) {
          Object.assign(data, structuredClone(obj));
        },
        async remove(key) {
          delete data[key];
        },
      },
    },
  };
  const context = {
    chrome,
    URL,
    AbortController,
    setTimeout,
    clearTimeout,
    console,
    fetch: async (url, opts) => {
      requests.push({
        url,
        body: JSON.parse(opts.body),
        authorization: opts.headers.Authorization,
      });
      const result = responses.shift();
      return result || { status: 200, ok: true, json: async () => ({ data: {} }) };
    },
  };
  vm.createContext(context);
  context.importScripts = (...paths) =>
    paths.forEach((path) =>
      vm.runInContext(fs.readFileSync(__dirname + "/" + path, "utf8"), context)
    );
  vm.runInContext(fs.readFileSync(__dirname + "/background.js", "utf8"), context);
  function send(message, url = "http://192.0.2.24:3000/series/189") {
    return new Promise((resolve) => {
      const r = listener(message, { id: "test-extension", url, tab: { url }, frameId: 0 }, resolve);
      if (r === false) resolve(null);
    });
  }
  return { send, requests, data };
}
const reply = (data) => ({ status: 200, ok: true, json: async () => ({ data }) });
test("uses catalog search followed by series lookups, preserving search order", async () => {
  const x = setup([
    reply({ search: { ids: [2, 1], error: null } }),
    reply({ series: [{ id: 1, name: "First" }, { id: 2, name: "Ascendant" }] }),
  ]);
  const r = await x.send({ type: "SEARCH", name: " Ascendant_100% " });
  assert.equal(r.ok, true);
  assert.equal(x.requests[0].url, "https://api.hardcover.app/v1/graphql");
  assert.equal(x.requests[0].body.variables.name, "Ascendant_100%");
  assert.match(x.requests[0].body.query, /query_type: "Series"/);
  assert.doesNotMatch(x.requests[0].body.query, /_ilike/);
  assert.equal(x.requests[0].authorization, "Bearer secret-token");
  assert.equal(r.value[0].id, 2);
  assert.equal(r.value[1].id, 1);
});
test("retrieves every page and retains fractional and unnumbered entries", async () => {
  const first = Array.from(
    { length: 100 },
    (_, i) => ({ id: i + 1, position: i + 1, book: { id: i + 1, title: `Book ${i + 1}` } }),
  );
  const rest = [{ id: 101, position: 2.5, book: { id: 101, title: "Novella" } }, {
    id: 102,
    position: null,
    compilation: true,
    book: { id: 102, title: "Collection" },
  }];
  const make = (book_series) =>
    reply({ series_by_pk: { id: 1, name: "Example", slug: "example", book_series } });
  const x = setup([make(first), make(rest)]);
  const r = await x.send({ type: "BOOKS", id: 1 });
  assert.equal(r.value.entries.length, 102);
  assert.equal(r.value.entries[100].position, 2.5);
  assert.equal(r.value.entries[101].position, null);
  assert.equal(x.requests[1].body.variables.offset, 100);
});
test("simultaneous checks are preserved and scoped by series ID", async () => {
  const x = setup([]);
  await Promise.all([
    x.send({ type: "SET_CHECK", id: 3, bookId: 7, checked: true }),
    x.send({ type: "SET_CHECK", id: 3, bookId: 8, checked: true }),
  ]);
  const r = await x.send({ type: "GET_CHECKS", id: 3 });
  assert.equal(r.value["7"], true);
  assert.equal(r.value["8"], true);
  assert.deepEqual(Object.keys((await x.send({ type: "GET_CHECKS", id: 4 })).value), []);
  await x.send({ type: "SET_CHECK", id: 3, bookId: 7, checked: false });
  assert.equal((await x.send({ type: "GET_CHECKS", id: 3 })).value["7"], undefined);
});
test("rejects messages from other pages, invalid IDs and missing token", async () => {
  const x = setup([]);
  assert.equal(
    (await x.send({ type: "SEARCH", name: "Dune" }, "http://192.0.2.24:3000/book/1")).ok,
    false,
  );
  assert.equal((await x.send({ type: "BOOKS", id: -1 })).ok, false);
  delete x.data.hardcoverToken;
  assert.match((await x.send({ type: "SEARCH", name: "Dune" })).error, /token/i);
  assert.equal(x.requests.length, 0);
});
test("shows authentication and GraphQL failures without exposing token", async () => {
  const x = setup([{ status: 401, ok: false }]);
  const a = await x.send({ type: "SEARCH", name: "Dune" });
  assert.match(a.error, /token/i);
  assert.ok(!a.error.includes("secret-token"));
  const y = setup([{
    status: 200,
    ok: true,
    json: async () => ({ errors: [{ message: "sensitive internal details" }] }),
  }]);
  const b = await y.send({ type: "SEARCH", name: "Dune" });
  assert.ok(!b.error.includes("sensitive internal details"));
});

test("reports missing scopes and authentication failures separately", async () => {
  const x = setup([{
    status: 403,
    ok: false,
    json: async () => ({ error: "insufficient_scope", scope: "read:catalog:search" }),
  }]);
  let r = await x.send({ type: "SEARCH", name: "Dune" });
  assert.match(r.error, /read:catalog:search/);
  const y = setup([{ status: 401, ok: false, json: async () => ({ error: "invalid_token" }) }]);
  r = await y.send({ type: "SEARCH", name: "Dune" });
  assert.match(r.error, /401/);
});
test("loads default edition languages and treats failed lookups as unknown", async () => {
  const series = reply({
    series_by_pk: {
      id: 1,
      name: "Example",
      book_series: [{ book: { id: 1, title: "One" } }, { book: { id: 2, title: "Two" } }],
    },
  });
  const x = setup([
    series,
    reply({
      books: [{
        id: 1,
        default_audio_edition: { language: { code2: "en", language: "English" } },
        default_ebook_edition: { language: { code2: "fr", language: "French" } },
      }],
    }),
  ]);
  const r = await x.send({ type: "BOOKS", id: 1 });
  assert.equal(r.value.entries[0].book.languages.length, 2);
  assert.equal(r.value.entries[1].book.languages.length, 0);
  assert.equal(r.value.languageWarning, false);
  assert.match(x.requests[1].body.query, /default_physical_edition/);
  const y = setup([series, { status: 500, ok: false }]);
  const failure = await y.send({ type: "BOOKS", id: 1 });
  assert.equal(failure.ok, true);
  assert.equal(failure.value.languageWarning, true);
  assert.equal(failure.value.entries[0].book.languages.length, 0);
});
test("saves filtered lists scoped to the actual BookOrbit series route", async () => {
  const x = setup([]);
  const series = {
    id: 9,
    name: "Avalon",
    slug: "avalon",
    entries: [{ position: 1, book: { id: 3, title: "A" } }],
  };
  assert.equal(
    (await x.send({ type: "SAVE_LIST", series }, "http://192.0.2.24:3000/series/12")).ok,
    true,
  );
  assert.equal(
    (await x.send({ type: "GET_SAVED_LIST" }, "http://192.0.2.24:3000/series/12")).value
      .entries[0].book.title,
    "A",
  );
  assert.equal(
    (await x.send({ type: "GET_SAVED_LIST" }, "http://192.0.2.24:3000/series/13")).value,
    null,
  );
  assert.equal(
    (await x.send({ type: "SAVE_LIST", series }, "http://192.0.2.24:3000/series")).ok,
    false,
  );
  assert.equal(
    (await x.send(
      { type: "SAVE_LIST", series: { ...series, entries: [{ book: null }] } },
      "http://192.0.2.24:3000/series/12",
    )).ok,
    false,
  );
});
test("persists independent membership exclusions and supports restoring them", async () => {
  const x = setup([]);
  await Promise.all([
    x.send({ type: "SET_EXCLUSION", id: 9, entryKey: "row:4", excluded: true }),
    x.send({ type: "SET_EXCLUSION", id: 9, entryKey: "row:5", excluded: true }),
  ]);
  let value = (await x.send({ type: "GET_EXCLUSIONS", id: 9 })).value;
  assert.equal(value["row:4"], true);
  assert.equal(value["row:5"], true);
  assert.equal((await x.send({ type: "GET_EXCLUSIONS", id: 10 })).value["row:4"], undefined);
  await x.send({ type: "SET_EXCLUSION", id: 9, entryKey: "row:4", excluded: false });
  value = (await x.send({ type: "GET_EXCLUSIONS", id: 9 })).value;
  assert.equal(value["row:4"], undefined);
  assert.equal(value["row:5"], true);
  assert.equal(
    (await x.send({ type: "SET_EXCLUSION", id: 9, entryKey: "__proto__", excluded: true })).ok,
    false,
  );
});
test("returns language defaults without exposing the token", async () => {
  const x = setup([]);
  let r = await x.send({ type: "GET_LANGUAGE_DEFAULTS" });
  assert.equal(r.value.language, "all");
  assert.equal(r.value.includeUnknown, true);
  assert.equal(r.value.hardcoverToken, undefined);
  x.data.defaultLanguage = "FR";
  x.data.includeUnknownLanguage = false;
  r = await x.send({ type: "GET_LANGUAGE_DEFAULTS" });
  assert.equal(r.value.language, "fr");
  assert.equal(r.value.includeUnknown, false);
  x.data.defaultLanguage = "invalid!";
  assert.equal((await x.send({ type: "GET_LANGUAGE_DEFAULTS" })).value.language, "all");
});
