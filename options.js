"use strict";
const form = document.querySelector("#settings"),
  input = document.querySelector("#token"),
  state = document.querySelector("#state");
async function updateState() {
  const { hardcoverToken } = await chrome.storage.local.get("hardcoverToken");
  state.textContent = hardcoverToken
    ? "A token is saved. Enter a new one to replace it."
    : "No token saved.";
}
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const token = input.value.trim();
  if (!token) {
    state.textContent = "Enter a token first.";
    return;
  }
  await chrome.storage.local.set({ hardcoverToken: token });
  input.value = "";
  state.textContent = "Token saved.";
});
document.querySelector("#remove").addEventListener("click", async () => {
  await chrome.storage.local.remove("hardcoverToken");
  input.value = "";
  state.textContent = "Token removed.";
});
document.querySelector("#test").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  state.textContent = "Testing catalog access…";
  try {
    const result = await chrome.runtime.sendMessage({ type: "TEST_CONNECTION" });
    state.textContent = result?.ok
      ? "Connection succeeded. Catalog lookup and search are accessible."
      : (result?.error || "Connection failed.");
  } catch {
    state.textContent =
      "The extension could not run the connection test. Reload the extension and try again.";
  } finally {
    button.disabled = false;
  }
});
updateState();
const languageForm = document.querySelector("#language-settings"),
  languageSelect = document.querySelector("#default-language"),
  otherWrap = document.querySelector("#other-language-wrap"),
  otherLanguage = document.querySelector("#other-language"),
  includeUnknownInput = document.querySelector("#include-unknown"),
  languageState = document.querySelector("#language-state");
function toggleOther() {
  otherWrap.hidden = languageSelect.value !== "other";
}
languageSelect.addEventListener("change", toggleOther);
async function loadLanguageDefaults() {
  const settings = await chrome.storage.local.get(["defaultLanguage", "includeUnknownLanguage"]);
  const value = typeof settings.defaultLanguage === "string" &&
      (settings.defaultLanguage === "all" || /^[a-z]{2,3}$/.test(settings.defaultLanguage))
    ? settings.defaultLanguage
    : "all";
  const known = [...languageSelect.options].some((option) => option.value === value);
  languageSelect.value = known ? value : "other";
  otherLanguage.value = known ? "" : value;
  includeUnknownInput.checked = typeof settings.includeUnknownLanguage === "boolean"
    ? settings.includeUnknownLanguage
    : true;
  toggleOther();
}
languageForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const language = languageSelect.value === "other"
    ? otherLanguage.value.trim().toLowerCase()
    : languageSelect.value;
  if (language !== "all" && !/^[a-z]{2,3}$/.test(language)) {
    languageState.textContent = "Enter a two- or three-letter language code.";
    return;
  }
  try {
    await chrome.storage.local.set({
      defaultLanguage: language,
      includeUnknownLanguage: includeUnknownInput.checked,
    });
    languageState.textContent = "Language defaults saved.";
  } catch {
    languageState.textContent = "Could not save language defaults. Try again.";
  }
});
loadLanguageDefaults();

const serverForm = document.querySelector("#server-settings");
const serverInput = document.querySelector("#server-url");
const serverState = document.querySelector("#server-state");
const connectButton = serverForm.querySelector('[type="submit"]');
const disconnectButton = document.querySelector("#disconnect-server");
let connectedOrigin = "";

async function loadServer() {
  const { bookOrbitOrigin } = await chrome.storage.local.get("bookOrbitOrigin");
  connectedOrigin = bookOrbitOrigin || "";
  serverInput.value = connectedOrigin || LEGACY_BOOKORBIT_ORIGIN;
  disconnectButton.disabled = !connectedOrigin;
  serverState.textContent = connectedOrigin
    ? `Connected to ${connectedOrigin}`
    : "Choose the server to connect.";
}

async function configureScript(url) {
  const [registered] = await chrome.scripting.getRegisteredContentScripts({
    ids: [BOOKORBIT_SCRIPT],
  });
  if (!url) {
    if (registered) await chrome.scripting.unregisterContentScripts({ ids: [BOOKORBIT_SCRIPT] });
    return;
  }
  const script = {
    id: BOOKORBIT_SCRIPT,
    matches: [hostPattern(url)],
    js: ["server.js", "bookorbit.js", "panel-style.js", "content.js"],
    runAt: "document_idle",
    persistAcrossSessions: true,
  };
  if (registered) await chrome.scripting.updateContentScripts([script]);
  else await chrome.scripting.registerContentScripts([script]);
}

serverForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  let url;
  try {
    url = parseBookOrbitOrigin(serverInput.value);
  } catch (error) {
    serverState.textContent = error.message;
    return;
  }
  connectButton.disabled = disconnectButton.disabled = true;
  const previous = connectedOrigin ? new URL(connectedOrigin) : null;
  const pattern = hostPattern(url);
  try {
    // Chrome requires a direct user gesture for the permission prompt.
    if (!await chrome.permissions.request({ origins: [pattern] })) {
      serverState.textContent = "Site access was declined.";
      return;
    }
    try {
      await configureScript(url);
      await chrome.storage.local.set({ bookOrbitOrigin: url.origin });
    } catch (error) {
      await configureScript(previous).catch(() => {});
      if (!previous || pattern !== hostPattern(previous)) {
        await chrome.permissions.remove({ origins: [pattern] }).catch(() => {});
      }
      throw error;
    }
    connectedOrigin = url.origin;
    serverInput.value = url.origin;
    if (previous && pattern !== hostPattern(previous)) {
      await chrome.permissions.remove({ origins: [hostPattern(previous)] });
    }
    serverState.textContent = `Connected to ${url.origin}. Open or reload its Series page.`;
  } catch {
    serverState.textContent = "Could not finish connecting to the server. Try again.";
  } finally {
    connectButton.disabled = false;
    disconnectButton.disabled = !connectedOrigin;
  }
});

disconnectButton.addEventListener("click", async () => {
  connectButton.disabled = disconnectButton.disabled = true;
  try {
    await chrome.storage.local.remove("bookOrbitOrigin");
    const previous = connectedOrigin;
    connectedOrigin = "";
    await configureScript(null);
    if (previous) await chrome.permissions.remove({ origins: [hostPattern(new URL(previous))] });
    serverState.textContent = "Disconnected. Your saved checklists remain in this browser.";
  } catch {
    serverState.textContent =
      "Could not finish disconnecting. Check the extension’s site access in Chrome.";
  } finally {
    connectButton.disabled = false;
    disconnectButton.disabled = !connectedOrigin;
  }
});

loadServer().catch(() => {
  serverState.textContent = "Could not load the saved server.";
});
