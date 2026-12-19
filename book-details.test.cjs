const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { JSDOM } = require(
  require.resolve("jsdom", { paths: [__dirname, "/usr/lib/node_modules/@bitwarden/cli"] }),
);

function setup(html, books) {
  const dom = new JSDOM(html, {
    url: "http://bookorbit.local/book/12?tab=details",
    runScripts: "outside-only",
  });
  const { window } = dom;
  const attach = window.Element.prototype.attachShadow;
  window.Element.prototype.attachShadow = function (options) {
    return attach.call(this, { ...options, mode: "open" });
  };
  window.CSSStyleSheet.prototype.replaceSync = () => {};
  const requests = [];
  window.fetch = async (path, options) => {
    requests.push({ path, options });
    return { ok: true, json: async () => books[Number(path.split("/").pop())] };
  };
  window.eval(fs.readFileSync(__dirname + "/bookorbit.js", "utf8"));
  return { window, requests, sync: () => window.bookorbitBookDetails.sync(), close: () => dom.window.close() };
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test("shows linked memberships in each identity layout and removes them off Details", async () => {
  const { window, requests, sync, close } = setup(
    "<main><div><h1>Title</h1></div><div><h1>Title</h1></div></main>",
    { 12: { id: 12, seriesMemberships: [
      { seriesId: 9, seriesName: "Saga", seriesIndex: "3.5", expectedBookCount: 8 },
      { seriesId: 10, seriesName: "Other", seriesIndex: "2", expectedBookCount: null },
      { seriesId: 11, seriesName: "Unnumbered", seriesIndex: null, expectedBookCount: 4 },
      { seriesId: 12, seriesName: "Unknown Count", seriesIndex: "1", expectedBookCount: 0 },
    ] } },
  );
  sync();
  await tick();
  const hosts = [...window.document.querySelectorAll("[data-bsc-book-series]")];
  assert.equal(hosts.length, 2);
  for (const host of hosts) {
    const links = [...host.shadowRoot.querySelectorAll("a")];
    assert.deepEqual(links.map((link) => link.textContent), ["Saga #3.5 of 8", "Other #2", "Unnumbered", "Unknown Count #1"]);
    assert.deepEqual(links.map((link) => link.getAttribute("href")), ["/series/9", "/series/10", "/series/11", "/series/12"]);
  }
  sync();
  assert.equal(window.document.querySelectorAll("[data-bsc-book-series]").length, 2);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].options.method, undefined);
  window.history.pushState({}, "", "/book/12?tab=edit");
  sync();
  assert.equal(window.document.querySelectorAll("[data-bsc-book-series]").length, 0);
  close();
});

test("leaves native series links alone and handles unlinked legacy metadata", async () => {
  const { window, sync, close } = setup(
    '<main><div><h1>Title</h1><p>Author</p><span><a href="/series/9">Saga</a></span></div></main>',
    { 12: { id: 12, seriesName: "Saga", seriesIndex: "2" } },
  );
  sync();
  await tick();
  assert.equal(window.document.querySelector("[data-bsc-book-series]"), null);
  window.document.querySelector("span").remove();
  sync();
  assert.match(window.document.querySelector("[data-bsc-book-series]").shadowRoot.textContent, /Saga #2/);
  close();
});

test("adds the saved count to BookOrbit's native series link in both Details layouts", async () => {
  const label = "Dungeon Crawler Carl #4";
  const { window, sync, close } = setup(
    `<main>
      <div><h1>The Gate of the Feral Gods</h1><p>Matt Dinniman</p><div><a href="/series/33">${label}</a></div></div>
      <div><h1>The Gate of the Feral Gods</h1><div><span>Matt Dinniman</span><a href="/series/33"><strong>${label}</strong></a>
      <a href="/series/34">Other #2</a><a href="/series/35">Already Counted #1 of 3</a></div></div>
    </main>`,
    { 12: { id: 12, seriesMemberships: [
      { seriesId: 33, seriesName: "Dungeon Crawler Carl", seriesIndex: "4", expectedBookCount: 9 },
      { seriesId: 34, seriesName: "Other", seriesIndex: "2", expectedBookCount: null },
      { seriesId: 35, seriesName: "Already Counted", seriesIndex: "1", expectedBookCount: 3 },
    ] } },
  );
  const document = window.document;
  const links = [...document.querySelectorAll('a[href="/series/33"]')];
  const emphasis = links[1].querySelector("strong");
  sync();
  await tick();
  sync();
  assert.deepEqual(links.map((link) => link.textContent), [`${label} of 9`, `${label} of 9`]);
  assert.equal(links[1].querySelector("strong"), emphasis);
  assert.equal(document.querySelector('a[href="/series/34"]').textContent, "Other #2");
  assert.equal(document.querySelector('a[href="/series/35"]').textContent, "Already Counted #1 of 3");
  assert.equal(document.querySelector("[data-bsc-book-series]"), null);
  links[0].textContent = label;
  sync();
  assert.equal(links[0].textContent, `${label} of 9`);
  window.history.pushState({}, "", "/book/12?tab=edit");
  sync();
  assert.deepEqual(links.map((link) => link.textContent), [label, label]);
  close();
});

test("ignores stale responses after navigation", async () => {
  const { window, sync, close } = setup("<main><h1>Title</h1></main>", {
    12: { id: 12, seriesName: "Old" },
  });
  sync();
  window.history.pushState({}, "", "/series/9");
  sync();
  await tick();
  assert.equal(window.document.querySelector("[data-bsc-book-series]"), null);
  close();
});
