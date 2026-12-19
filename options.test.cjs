const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { JSDOM } = require(
  require.resolve("jsdom", { paths: [__dirname, "/usr/lib/node_modules/@bitwarden/cli"] }),
);
const pause = () => new Promise((r) => setTimeout(r, 20));
test("saves language settings separately from the token and supports other language codes", async () => {
  const dom = new JSDOM(fs.readFileSync(__dirname + "/options.html", "utf8"), {
    runScripts: "outside-only",
  });
  const { window } = dom;
  const data = { hardcoverToken: "unchanged" };
  window.chrome = {
    storage: {
      local: {
        get: async (keys) =>
          Object.fromEntries((Array.isArray(keys) ? keys : [keys]).map((k) => [k, data[k]])),
        set: async (values) => Object.assign(data, values),
        remove: async (key) => delete data[key],
      },
    },
    runtime: { sendMessage: async () => ({ ok: true }) },
  };
  window.eval(
    ["server.js", "local-config.js", "options.js"].map((file) =>
      fs.readFileSync(__dirname + "/" + file, "utf8")
    ).join("\n"),
  );
  await pause();
  const select = window.document.querySelector("#default-language"),
    unknown = window.document.querySelector("#include-unknown"),
    form = window.document.querySelector("#language-settings");
  assert.equal(select.value, "all");
  assert.equal(unknown.checked, true);
  select.value = "en";
  unknown.checked = false;
  form.dispatchEvent(new window.Event("submit", { cancelable: true }));
  await pause();
  assert.equal(data.defaultLanguage, "en");
  assert.equal(data.includeUnknownLanguage, false);
  assert.equal(data.hardcoverToken, "unchanged");
  select.value = "other";
  select.dispatchEvent(new window.Event("change"));
  assert.equal(window.document.querySelector("#other-language-wrap").hidden, false);
  window.document.querySelector("#other-language").value = "SV";
  form.dispatchEvent(new window.Event("submit", { cancelable: true }));
  await pause();
  assert.equal(data.defaultLanguage, "sv");
  window.document.querySelector("#other-language").value = "!";
  form.dispatchEvent(new window.Event("submit", { cancelable: true }));
  await pause();
  assert.equal(data.defaultLanguage, "sv");
  assert.match(
    window.document.querySelector("#language-state").textContent,
    /two- or three-letter/,
  );
});

test("grants access only to the configured host, including local HTTP", async () => {
  const dom = new JSDOM(fs.readFileSync(__dirname + "/options.html", "utf8"), {
    runScripts: "outside-only",
  });
  const { window } = dom;
  const data = {};
  const requested = [], removed = [];
  let script;
  window.chrome = {
    storage: {
      local: {
        get: async () => data,
        set: async (values) => Object.assign(data, values),
        remove: async (key) => delete data[key],
      },
    },
    permissions: {
      request: async ({ origins }) => (requested.push(...origins), true),
      remove: async ({ origins }) => (removed.push(...origins), true),
    },
    scripting: {
      getRegisteredContentScripts: async () => script ? [script] : [],
      registerContentScripts: async ([value]) => {
        script = value;
      },
      updateContentScripts: async ([value]) => {
        script = value;
      },
      unregisterContentScripts: async () => {
        script = undefined;
      },
    },
  };
  window.eval(
    ["server.js", "local-config.js", "options.js"].map((file) =>
      fs.readFileSync(__dirname + "/" + file, "utf8")
    ).join("\n"),
  );
  await pause();
  const input = window.document.querySelector("#server-url");
  const form = window.document.querySelector("#server-settings");
  const connect = async (url) => {
    input.value = url;
    form.dispatchEvent(new window.Event("submit", { cancelable: true }));
    await pause();
  };
  await connect("http://192.168.1.17:8090");
  assert.equal(data.bookOrbitOrigin, "http://192.168.1.17:8090");
  assert.deepEqual(requested, ["http://192.168.1.17/*"]);
  assert.equal(script.matches[0], requested[0]);
  await connect("http://example.org");
  assert.equal(requested.length, 1);
  await connect("https://books.example.org");
  assert.equal(data.bookOrbitOrigin, "https://books.example.org");
  assert.deepEqual(removed, ["http://192.168.1.17/*"]);
  window.document.querySelector("#disconnect-server").click();
  await pause();
  assert.equal(data.bookOrbitOrigin, undefined);
  assert.equal(script, undefined);
});
