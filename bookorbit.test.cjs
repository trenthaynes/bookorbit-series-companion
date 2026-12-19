const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
function setup() {
  const state = {
    series: { seriesInfo: { id: 360, name: "Avalon", expectedBookCount: 3 }, items: [{ id: 185 }] },
    book: {
      id: 185,
      title: "Mists",
      libraryId: 4,
      updatedAt: "version-1",
      seriesMemberships: [{
        seriesId: 360,
        seriesName: "Avalon",
        seriesIndex: "1",
        unit: null,
        volumeIndex: null,
        expectedBookCount: 3,
      }, {
        seriesId: 99,
        seriesName: "Another",
        seriesIndex: "2.5",
        unit: "volume",
        volumeIndex: null,
        expectedBookCount: 12,
      }],
    },
    library: {
      id: 4,
      name: "Review",
      readOnly: false,
      fileWriteEnabled: false,
      fileRenameEnabled: false,
    },
    requests: [],
  };
  const fetch = async (path, options) => {
    state.requests.push({ path, options });
    let value;
    if (path.startsWith("/api/v1/series/")) value = state.series;
    else if (path.startsWith("/api/v1/libraries/")) value = state.library;
    else if (options.method === "PATCH") {
      state.series.seriesInfo.expectedBookCount =
        JSON.parse(options.body).seriesMemberships[0].expectedBookCount;
      value = { book: state.book };
    } else value = state.book;
    return { ok: true, json: async () => structuredClone(value) };
  };
  const context = { fetch, AbortSignal };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(__dirname + "/bookorbit.js", "utf8"), context);
  return { state, api: context.bookorbitCounts };
}
test("previews and writes only the count, preserving all series memberships", async () => {
  const { state, api } = setup();
  const plan = await api.prepare(360, 7);
  assert.equal(plan.oldCount, 3);
  assert.equal(state.requests.some((r) => r.options.method === "PATCH"), false);
  await api.apply(plan);
  const patch = state.requests.find((r) => r.options.method === "PATCH");
  const payload = JSON.parse(patch.options.body);
  assert.equal(payload.seriesMemberships[0].expectedBookCount, 7);
  assert.equal(payload.seriesMemberships[1].seriesName, "Another");
  assert.equal(payload.seriesMemberships[1].seriesIndex, "2.5");
  assert.equal(payload.seriesMemberships[1].unit, "volume");
  assert.equal("expectedBookCount" in payload.seriesMemberships[1], false);
  assert.deepEqual(Object.keys(payload), ["seriesMemberships"]);
  assert.equal(state.series.seriesInfo.expectedBookCount, 7);
});
test("rejects unsafe library settings, stale previews and missing memberships", async () => {
  const { state, api } = setup();
  state.library.fileRenameEnabled = true;
  await assert.rejects(() => api.prepare(360, 7), /rename/);
  state.library.fileRenameEnabled = false;
  state.library.fileWriteEnabled = true;
  await assert.rejects(() => api.prepare(360, 7), /write/);
  state.library.fileWriteEnabled = false;
  const plan = await api.prepare(360, 7);
  state.book.updatedAt = "version-2";
  await assert.rejects(() => api.apply(plan), /changed/);
  assert.equal(state.requests.some((r) => r.options.method === "PATCH"), false);
  state.book.seriesMemberships = [];
  await assert.rejects(() => api.prepare(360, 7), /memberships/);
});
