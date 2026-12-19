const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
test("all extension files named in the manifest exist", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, "manifest.json"), "utf8"));
  const resources = [manifest.background.service_worker, manifest.options_ui.page];
  for (const script of manifest.content_scripts || []) {
    resources.push(...(script.js || []), ...(script.css || []));
  }
  for (const group of manifest.web_accessible_resources || []) resources.push(...group.resources);
  for (const file of resources) {
    assert.ok(
      fs.statSync(path.join(__dirname, file)).isFile(),
      `Missing extension resource: ${file}`,
    );
  }
});
