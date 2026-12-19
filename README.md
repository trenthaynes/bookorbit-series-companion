# BookOrbit Series Companion

A Chromium extension for self-hosted BookOrbit servers. On Browse Series and individual series pages, it opens a panel that searches Hardcover, displays the catalog entries in series order, and lets you check off books manually. An optional, reviewed action updates a series count in BookOrbit.

## Install in Chrome, Chromium, or Edge

1. Open `chrome://extensions` (or `edge://extensions` in Edge).
2. Turn on **Developer mode**.
3. Choose **Load unpacked**, then select the `bookorbit-series-companion` folder.
4. Click the extension’s toolbar icon or open **Extension options**. Enter your BookOrbit base address and choose **Connect server**. HTTPS and local HTTP addresses with custom ports are supported. Chrome asks for access to the selected host.
5. Paste a token from [Hardcover API settings](https://hardcover.app/account/api), save it, then select **Test connection**. Use `read:catalog` or both `read:catalog:search` and `read:catalog:data`.
6. Open or refresh your server’s Series page and choose **Series checklist**. On a series detail page, the search field starts with that series name.

When upgrading the unpacked prototype in place, connect to the previously configured server address to reopen its saved checklists. Chrome Web Store installs use their own extension profile storage.

## What it does

- On a book’s Details tab, adds the saved expected count to the series link, such as `Dungeon Crawler Carl #4 of 9`. If BookOrbit omits the series link, the helper displays the series and position beneath the title and links to the series page when available.

- Uses the [Hardcover GraphQL API](https://github.com/hardcoverapp/hardcover-sdk) for read-only catalog searches and paged series listings. You choose the series match; names alone are not assumed to identify a series.
- An optional author field filters the first 30 series results by the author listed by Hardcover. Results with no listed author cannot match an author filter, and a matching series outside those first 30 results will not appear; try a more specific series name or search without the author if needed.
- Displays every returned membership, including fractional or missing positions, compilations, and alternate catalog records. The order and completeness are Hardcover's, not an assertion that a series is complete. Very long catalogs are capped at 10,000 entries and produce an error rather than silently truncating.
- After choosing a series, filter its entries by language. The filter uses language metadata for Hardcover's default audiobook, ebook, and print editions, not every available edition; a book may have other translations. Entries without language data remain visible by default and can be excluded or shown alone. If the language lookup fails, affected entries are shown as unknown and a warning appears. The filter does not alter checkmarks.
- In **Settings**, choose a default language and whether to include entries with unknown language. These defaults apply when opening a new Hardcover search result; the in-panel controls can override them for that search. An existing saved checklist reopens as saved. For languages outside the menu, enter the two- or three-letter code used by Hardcover. Initially the defaults remain **All languages** and **include unknown**.
- Saves checkmarks in `chrome.storage.local` by Hardcover series ID and book ID, in the current browser profile. They persist through page reloads and browser restarts; they do not sync automatically to other browsers or devices. Clearing extension data or uninstalling the extension removes them. A future catalog merge that changes IDs may require rechecking titles.
- On an individual BookOrbit series page, **Save checklist** captures the currently filtered Hardcover list and links it to that BookOrbit series in extension-local storage. Reopen the series to restore the list. Check a book to mark **Have**; unchecked entries are labeled **Missing** based on your own checklist, not an automatic library comparison. Saving again replaces the saved list for that BookOrbit series. This does not create missing books or update the count in BookOrbit.
- Use **Exclude** on a catalog entry such as a collected edition to remove it from the included count; **Restore** reverses the choice. Exclusions are stored locally by Hardcover series and catalog membership, and apply when that Hardcover series is reopened. Saved checklists retain excluded entries so they can be restored; they are not included in the checklist count. This does not change Have/Missing checkmarks or BookOrbit data.
- A saved checklist also shows its unchecked, non-excluded titles in a **Missing from your checklist** section in BookOrbit's series books card. The display reflects your manual checkmarks, not an automatic match against the library. Check or exclude a title in the companion to update it. These are extension display elements, not BookOrbit book records; they are visible only in the browser profile that saved the checklist.
- Provides an **Audible search** link as a manual fallback. It opens Audible in a separate tab; the prototype does not automatically scrape Audible or import an Audible list. Checklist items currently come from Hardcover only.
- On an individual BookOrbit series page, **Review count update** proposes the number of included catalog entries; edit it if needed, then review the BookOrbit series name, existing and proposed totals, and the book and library used. **Update BookOrbit count** writes the shared series count only after that explicit action. The extension rechecks the book, its memberships and the library's write/rename settings before saving; it refuses when a writable library has either automatic file write or rename enabled. BookOrbit can still change between the final check and save. A book must already exist in the BookOrbit series. Checklists and exclusions remain in the extension, not in BookOrbit, and this action does not create missing books.
- Does not write to your Hardcover account. Opening **Search Audible** sends the entered search text to Audible; a Hardcover search sends the entered search text to Hardcover.

## Privacy and access

The Hardcover token is stored in extension-local storage, not embedded in the code, and is sent only to `https://api.hardcover.app/v1/graphql`. The extension asks Chrome to restrict storage access to trusted extension contexts, so content scripts do not read the token. Checkmarks are also local. It does not use the Hardcover credentials already stored in BookOrbit; enter your own token in the extension's settings.

Chrome's local extension storage is not a dedicated encrypted secrets vault. Anyone with access to your browser profile may be able to access the token. Use a catalog-read-only token if available, and remove it from settings when no longer needed.

The helper runs on series pages and numeric `/book/<id>` Details pages on the exact configured origin, including its port. Chrome grants access at the host level. Access can be removed in the extension settings or Chrome’s site access controls. Local HTTP traffic to a user-configured server is unencrypted.

## Verification and release packaging

From the parent folder, run:

```sh
node --test bookorbit-series-companion/*.test.cjs
python bookorbit-series-companion/package_release.py
```

The UI tests use jsdom. They accept a local `jsdom` installation or the available workspace fallback. See [release notes](STORE-SUBMISSION.md) and the [privacy policy](PRIVACY.md) for the listing. The ZIP contains only extension runtime files and icons.
