"use strict";
importScripts("server.js", "local-config.js");

const ENDPOINT = "https://api.hardcover.app/v1/graphql";
const PAGE_SIZE = 100;
const MAX_PAGES = 100;
const SEARCH = `query SeriesSearch($name: String!) {
  search(query: $name, query_type: "Series", per_page: 30, page: 1) { ids error }
}`;
const SERIES_BY_IDS = `query SeriesByIds($ids: [Int!]!) {
  series(where: {id: {_in: $ids}}) { id name slug books_count primary_books_count author { name } }
}`;
const CONNECTION_TEST = `query CatalogAccessTest { series(limit: 1) { id } }`;
const BOOKS = `query SeriesBooks($id: Int!, $limit: Int!, $offset: Int!) {
  series_by_pk(id: $id) { id name slug author { name }
    book_series(limit: $limit, offset: $offset, order_by: [{position: asc_nulls_last}, {id: asc}]) {
      id position compilation details book { id title slug release_date canonical_id }
    }
  }
}`;
const BOOK_LANGUAGES = `query BookLanguages($ids: [Int!]!) {
  books(where: {id: {_in: $ids}}) {
    id
    default_audio_edition { language { code2 code3 language } }
    default_ebook_edition { language { code2 code3 language } }
    default_physical_edition { language { code2 code3 language } }
  }
}`;

// Restrict stored credentials and checklist data to extension pages and the worker.
const privateStorage = chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" })
  .then(() => true, () => false);
async function queryGraphQL(query, variables) {
  const { hardcoverToken } = await chrome.storage.local.get("hardcoverToken");
  if (!hardcoverToken) throw new Error("Add your Hardcover API token in Settings first.");
  const token = hardcoverToken.trim().replace(/^authorization\s*:\s*/i, "").replace(
    /^bearer\s+/i,
    "",
  ).trim();
  if (/^hc_(rt|ac)_/i.test(token)) {
    throw new Error(
      "This is a refresh token or authorization code. Use a personal access token or access token instead.",
    );
  }
  if (!token || /\s/.test(token)) {
    throw new Error(
      "The saved token contains unexpected whitespace. Paste just the token in Settings.",
    );
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  let response;
  try {
    response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
      body: JSON.stringify({ query, variables }),
      signal: controller.signal,
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
    });
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error("Hardcover did not respond in time. Try again.");
    }
    throw new Error("Could not reach Hardcover. Check your connection and try again.");
  } finally {
    clearTimeout(timer);
  }
  if (response.status === 429) {
    throw new Error("Hardcover rate limit reached. Wait a little and try again.");
  }
  let payload;
  try {
    payload = await response.json();
  } catch {
    payload = {};
  }
  if (response.status === 401) {
    throw new Error(
      "Hardcover could not authenticate this token (HTTP 401). Check that it is an active personal access token.",
    );
  }
  if (response.status === 403) {
    if (payload.error === "insufficient_scope") {
      const scopes =
        typeof payload.scope === "string" && /^[a-z0-9:_ -]{1,150}$/i.test(payload.scope)
          ? payload.scope
          : "read:catalog";
      throw new Error(
        `Hardcover reports missing permission: ${scopes}. Add it to the token and try again.`,
      );
    }
    if (payload.error === "unsupported_operation") {
      throw new Error("Hardcover does not allow this operation for the token (HTTP 403).");
    }
    throw new Error(
      "Hardcover denied this request (HTTP 403). Check the token’s catalog permissions.",
    );
  }
  if (!response.ok) throw new Error(`Hardcover returned HTTP ${response.status}.`);
  if (payload.errors?.length) {
    throw new Error(
      "Hardcover could not complete this lookup. Check your token permissions or try again.",
    );
  }
  if (!payload.data) throw new Error("Hardcover returned an empty response.");
  return payload.data;
}
async function searchSeries(name) {
  const clean = String(name || "").trim();
  if (clean.length < 2 || clean.length > 150) {
    throw new Error("Enter a series name of 2–150 characters.");
  }
  const search = await queryGraphQL(SEARCH, { name: clean });
  if (search.search?.error) throw new Error("Hardcover series search failed. Please try again.");
  const ids = search.search?.ids;
  if (!Array.isArray(ids)) {
    throw new Error("Hardcover returned an unexpected series search result.");
  }
  const validIds = [...new Set(ids.map(Number).filter((id) => Number.isSafeInteger(id) && id > 0))];
  if (!validIds.length) return [];
  const data = await queryGraphQL(SERIES_BY_IDS, { ids: validIds });
  if (!Array.isArray(data.series)) {
    throw new Error("Hardcover returned an unexpected series search result.");
  }
  const byId = new Map(data.series.map((series) => [Number(series.id), series]));
  return validIds.map((id) => byId.get(id)).filter(Boolean);
}
async function getSeries(id) {
  if (!Number.isSafeInteger(id) || id < 1) throw new Error("Invalid series selection.");
  const entries = [];
  let series;
  for (let page = 0; page < MAX_PAGES; page++) {
    const data = await queryGraphQL(BOOKS, { id, limit: PAGE_SIZE, offset: page * PAGE_SIZE });
    const found = data.series_by_pk;
    if (!found || !Array.isArray(found.book_series)) {
      throw new Error("Hardcover could not find that series.");
    }
    series = { id: found.id, name: found.name, slug: found.slug, author: found.author };
    entries.push(...found.book_series);
    if (found.book_series.length < PAGE_SIZE) {
      const ids = [
        ...new Set(
          entries.map((row) => Number(row.book?.id)).filter((id) =>
            Number.isSafeInteger(id) && id > 0
          ),
        ),
      ];
      const languages = new Map();
      let languageWarning = false;
      for (let i = 0; i < ids.length; i += PAGE_SIZE) {
        try {
          const data = await queryGraphQL(BOOK_LANGUAGES, { ids: ids.slice(i, i + PAGE_SIZE) });
          if (!Array.isArray(data.books)) throw new Error("Invalid language data");
          for (const book of data.books) {
            const foundLanguages = [
              book.default_audio_edition,
              book.default_ebook_edition,
              book.default_physical_edition,
            ]
              .map((edition) => edition?.language).filter((language) =>
                language && (language.code2 || language.code3 || language.language)
              );
            languages.set(Number(book.id), foundLanguages);
          }
        } catch {
          languageWarning = true;
        }
      }
      for (const row of entries) {
        if (row.book) row.book.languages = languages.get(Number(row.book.id)) || [];
      }
      return { ...series, entries, languageWarning };
    }
  }
  throw new Error("This series has more catalog entries than the extension can load.");
}
async function bookOrbitPage(sender) {
  if (sender.frameId !== 0 || !sender.url || !sender.tab?.url) return null;
  const { bookOrbitOrigin } = await chrome.storage.local.get("bookOrbitOrigin");
  const page = new URL(sender.tab.url);
  if (page.origin !== bookOrbitOrigin || new URL(sender.url).origin !== page.origin) return null;
  if (!await chrome.permissions.contains({ origins: [hostPattern(page)] })) return null;
  return page;
}
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return false;
  const optionsSender = sender.url === chrome.runtime.getURL("options.html");
  (async () => {
    if (!await privateStorage) {
      throw new Error("Could not protect local extension storage. Reload the extension.");
    }
    const page = optionsSender ? null : await bookOrbitPage(sender);
    if (message?.type === "GET_SITE") return Boolean(page);
    const match = page?.pathname.match(SERIES_PATH);
    if (!match && !(optionsSender && message?.type === "TEST_CONNECTION")) {
      throw new Error("Open a series page on your connected BookOrbit server.");
    }
    if (message?.type === "TEST_CONNECTION") {
      await queryGraphQL(CONNECTION_TEST, {});
      const testSearch = await queryGraphQL(SEARCH, { name: "Ascendant" });
      if (!testSearch.search || testSearch.search.error || !Array.isArray(testSearch.search.ids)) {
        throw new Error("Hardcover search did not return a valid response.");
      }
      return true;
    }
    if (message?.type === "SEARCH") return await searchSeries(message.name);
    if (message?.type === "BOOKS") return await getSeries(message.id);
    if (message?.type === "GET_LANGUAGE_DEFAULTS") {
      const settings = await chrome.storage.local.get([
        "defaultLanguage",
        "includeUnknownLanguage",
      ]);
      const language = typeof settings.defaultLanguage === "string"
        ? settings.defaultLanguage.toLowerCase()
        : "all";
      return {
        language: language === "all" || /^[a-z]{2,3}$/.test(language) ? language : "all",
        includeUnknown: typeof settings.includeUnknownLanguage === "boolean"
          ? settings.includeUnknownLanguage
          : true,
      };
    }
    if (["GET_EXCLUSIONS", "SET_EXCLUSION", "EXCLUDE_ENTRIES", "RESTORE_ENTRIES"].includes(
      message?.type,
    )) {
      if (!Number.isSafeInteger(message.id) || message.id < 1) {
        throw new Error("Invalid series selection.");
      }
      const key = `exclusions:hardcover:${message.id}`;
      if (message.type === "GET_EXCLUSIONS") {
        return (await chrome.storage.local.get(key))[key] || {};
      }
      const keys = message.type === "SET_EXCLUSION" ? [message.entryKey] : message.entryKeys;
      if (
        !Array.isArray(keys) || !keys.length || keys.length > 10000 ||
        keys.some((entryKey) => typeof entryKey !== "string" ||
          !/^(row|book):[1-9][0-9]*$/.test(entryKey)) ||
        (message.type === "SET_EXCLUSION" && typeof message.excluded !== "boolean")
      ) throw new Error("Invalid catalog entry.");
      exclusionQueue = exclusionQueue.catch(() => {}).then(async () => {
        const exclusions = (await chrome.storage.local.get(key))[key] || {};
        for (const entryKey of keys) {
          if (message.type === "EXCLUDE_ENTRIES" || message.excluded) exclusions[entryKey] = true;
          else delete exclusions[entryKey];
        }
        await chrome.storage.local.set({ [key]: exclusions });
      });
      await exclusionQueue;
      return true;
    }
    if (message?.type === "GET_SAVED_LIST" || message?.type === "SAVE_LIST") {
      const id = Number(match[1]);
      if (!Number.isSafeInteger(id) || id < 1) {
        throw new Error("Open a BookOrbit series page to save a checklist.");
      }
      const key = `saved-list:bookorbit:${page.origin}:${id}`;
      if (message.type === "GET_SAVED_LIST") {
        const legacyKey = `saved-list:bookorbit:${id}`;
        const values = await chrome.storage.local.get([key, legacyKey]);
        if (values[key]) return values[key];
        if (
          typeof LEGACY_BOOKORBIT_ORIGIN !== "undefined" && page.origin === LEGACY_BOOKORBIT_ORIGIN
        ) {
          return values[legacyKey] || null;
        }
        return null;
      }
      const value = message.series;
      if (
        !value || !Number.isSafeInteger(Number(value.id)) || Number(value.id) < 1 ||
        typeof value.name !== "string" || typeof value.slug !== "string" ||
        !Array.isArray(value.entries) || !value.entries.length || value.entries.length > 10000 ||
        value.entries.some((row) =>
          !Number.isSafeInteger(Number(row?.book?.id)) || Number(row.book.id) < 1 ||
          typeof row.book.title !== "string"
        )
      ) throw new Error("The list contains unavailable entries and cannot be saved.");
      await chrome.storage.local.set({ [key]: value });
      return true;
    }
    if (message?.type === "GET_CHECKS") {
      if (!Number.isSafeInteger(message.id) || message.id < 1) {
        throw new Error("Invalid series selection.");
      }
      const key = `checks:hardcover:${message.id}`;
      return (await chrome.storage.local.get(key))[key] || {};
    }
    if (message?.type === "SET_CHECK") {
      if (
        !Number.isSafeInteger(message.id) || message.id < 1 ||
        !Number.isSafeInteger(message.bookId) || message.bookId < 1 ||
        typeof message.checked !== "boolean"
      ) throw new Error("Invalid checklist entry.");
      const key = `checks:hardcover:${message.id}`;
      // Serialize changes so quick consecutive clicks do not erase one another.
      checkQueue = checkQueue.catch(() => {}).then(async () => {
        const checks = (await chrome.storage.local.get(key))[key] || {};
        if (message.checked) checks[String(message.bookId)] = true;
        else delete checks[String(message.bookId)];
        await chrome.storage.local.set({ [key]: checks });
      });
      await checkQueue;
      return true;
    }
    if (message?.type === "OPEN_SETTINGS") {
      await chrome.runtime.openOptionsPage();
      return true;
    }
    throw new Error("Unknown request.");
  })().then(
    (value) => sendResponse({ ok: true, value }),
    (error) => sendResponse({ ok: false, error: error.message || "Unexpected error." }),
  );
  return true;
});
let checkQueue = Promise.resolve();
let exclusionQueue = Promise.resolve();
chrome.action?.onClicked.addListener(() => chrome.runtime.openOptionsPage());
