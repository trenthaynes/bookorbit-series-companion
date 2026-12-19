# Chrome Web Store submission

**Name** BookOrbit Series Companion

**Single purpose** Compare a series in a self-hosted BookOrbit library with the Hardcover catalog and track collection gaps.

**Listing description**

Look up BookOrbit series in Hardcover, filter by language, and build a checklist of the books you have and the ones you’re missing. Save a checklist to see missing titles alongside your BookOrbit series. Review and confirm an expected book count update when you want BookOrbit to show the revised total.

Requires a BookOrbit server and a Hardcover catalog API token. Connect to your own HTTPS or local HTTP server in the extension settings. No affiliation with BookOrbit, Hardcover, or Audible.

**Dashboard privacy disclosures**

- Authentication information includes a user-supplied Hardcover API token and use of the existing BookOrbit browser session during count reviews and updates.
- Website content includes BookOrbit series and book details and Hardcover catalog information. The extension uses the configured server address and current series path to locate the matching checklist. User entries include search text, preferences and checklist choices. Disclose this handling even for data kept in the browser.
- `storage` saves credentials, preferences and checklists locally. `scripting` loads the companion on the BookOrbit host the user grants. Optional HTTP and HTTPS host permissions cover self-hosted instances. At runtime, the permission request names only the entered host. Required access to `api.hardcover.app` is for catalog lookups. Audible opens as a normal browser link.
- All executable code ships in the ZIP. BookOrbit and Hardcover responses supply data.
- Local HTTP is explicitly selected by the user for their own BookOrbit server. Describe that behavior in the listing and review notes so reviewers can assess it under Chrome’s user-specified server guidance.

**Before submitting**

1. Host [PRIVACY.md](PRIVACY.md) at a public HTTPS URL and add that URL and a support contact in the developer dashboard.
2. Upload the ZIP from `dist/`. Use the included [listing screenshot](dist/bookorbit-series-companion-listing.png), captured in Chromium with a demo library. An additional [settings screenshot](dist/bookorbit-series-companion-settings.png) is available.
3. If review needs a demo instance, provide a dedicated BookOrbit test server and a revocable catalog-only test token in the dashboard’s reviewer instructions. Never use a personal library or token for public listing material.
4. The Chromium smoke test exercised connection setup, checklist rendering, confirmed count update and disconnect against a loopback HTTP fixture with host access granted in the test manifest. Before submission, test the permission prompt and a live Hardcover search and BookOrbit count update using the final unpacked ZIP.

[Publish in the Chrome Web Store](https://developer.chrome.com/docs/webstore/publish) · [User Data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq) · [Listing image requirements](https://developer.chrome.com/docs/webstore/images)
