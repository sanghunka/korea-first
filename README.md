# Korea First

Korea First is a privacy-friendly browser extension that makes South Korea easier to find in country and region dropdowns.

## What it does

Country controls use many labels and UI architectures. Korea First detects country fields, finds the existing South Korea option, and moves or presents it near the top without creating a replacement value.

Version 0.2.1 supports:

- Native HTML `<select>` controls.
- ARIA listboxes and comboboxes.
- React, Vue, and other framework-rendered controls.
- Dropdowns rendered in portals or added after page load.
- Same-origin and cross-origin frames where extension access is permitted.
- Shadow DOM controls, including dynamically attached open shadow roots.
- Common South Korea labels in 13 locales, explicit compatibility aliases, and ISO value `KR`.
- Localized North Korea exclusions to prevent false matches.

The full architecture matrix and live test evidence are documented in [docs/dropdown-support.md](docs/dropdown-support.md).

## Detection and behavior

The extension combines several signals rather than trusting one exact label:

1. `autocomplete="country"` or `autocomplete="country-name"`.
2. Country-related terms in labels, ARIA metadata, `name`, `id`, and class attributes.
3. Option lists that resemble real country lists.
4. ISO alpha-2 option values.
5. Negative signals for unrelated fields such as city, language, currency, and job role.

High-confidence controls are handled automatically. Medium-confidence empty controls receive a compact `한국 선택` helper button. Low-confidence controls are left unchanged. Existing selections are preserved.

## Privacy

- No server or backend.
- No collection of visited URLs, form values, or selections.
- No analytics, advertising, remote logging, or external network requests.
- Only extension settings and per-site disable rules are stored locally.

See the [privacy policy](PRIVACY.md) for details.

## Local installation

1. Open `chrome://extensions` in Chrome, Brave, Edge, or another Chromium browser.
2. Enable Developer mode.
3. Choose **Load unpacked**.
4. Select this repository directory.
5. Refresh the page you want to test.

The broad page-access permission is required so the extension can run automatically on ordinary web pages. Data obtained through that permission is neither retained nor transmitted.

## Tests

Install dependencies and the Playwright browser once:

```bash
npm install
npx playwright install chromium
```

Run the deterministic extension suite:

```bash
npm run test:e2e
```

Run the Chrome for Testing architecture and public-site audits:

```bash
npm run cft:audit
npm run cft:sites
```

Open a visible Chrome for Testing session with the unpacked extension:

```bash
npm run cft:run
```

Generated reports and screenshots are written to the ignored `test-results/` directory. Public websites may occasionally block automated access, so blocked observations are recorded separately from behavioral passes.

## License

Distributed under the [MIT License](LICENSE).
