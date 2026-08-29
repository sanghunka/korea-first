# Korea First Product Requirements Document

## 1. Product Summary

Korea First is a privacy-first Chrome-family extension that makes South Korea easier to find in country and territory dropdowns.

The P1 release supports native HTML `<select>` controls only. Custom dropdowns are explicitly deferred to P2.

## 2. Problem

Websites use different names for South Korea, including `South Korea`, `Republic of Korea`, `Korea, Republic of`, and `Korea, South`. These labels can appear in different alphabetical positions, forcing Korean users to search multiple sections of a long country list.

## 3. Goals

- Detect country or territory `<select>` controls across ordinary HTTP and HTTPS pages.
- Move the South Korea option immediately below a placeholder when detection is high confidence.
- Show a nearby `한국 선택` helper button when the control is plausibly a country selector but confidence is not high enough for automatic reordering.
- Select South Korea immediately when the helper button is clicked.
- Preserve the existing selected value and the option values used for form submission.
- Process every detected country selector on a page.
- Detect selectors added or replaced after initial page load.
- Give users global and per-site controls.
- Collect no extension-specific data and make no external network requests.

## 4. Non-goals for P1

- Custom React, Vue, or other non-native dropdown widgets.
- Support for countries other than South Korea as a user-configurable preference.
- Automatic selection of South Korea without an explicit user action.
- A backend, account system, analytics pipeline, advertising, or remote configuration.
- Automatic publishing to the Chrome Web Store.

## 5. Users

The primary users are Korean people who complete international forms in English or other languages. The first release is intentionally focused on the South Korea naming problem rather than becoming a general country preference tool.

## 6. Functional Requirements

### FR-1. Page coverage

The content script runs automatically on `http` and `https` pages. It may run in frames where Chrome permits content-script execution.

### FR-2. Country selector detection

The detector must combine metadata and option-list signals instead of relying on one exact label. Signals include:

- `autocomplete="country"` or `autocomplete="country-name"`.
- Country-related terms in an associated label or ARIA label.
- Country-related terms in `name`, `id`, or class attributes.
- A high proportion of options matching browser-generated ISO region names.
- ISO alpha-2 option values.
- Negative signals for city, state, language, currency, role, and similar fields.

The detector must return `high`, `medium`, or `none` confidence.

### FR-3. South Korea matching

The matcher must recognize common English and Korean labels, including:

- `South Korea`
- `Republic of Korea`
- `Korea, Republic of`
- `Korea, South`
- `대한민국`
- `한국`
- ISO value `KR`

The matcher must not inject a replacement option when no South Korea option exists.

### FR-4. High-confidence behavior

For a high-confidence country selector, move the matched South Korea option immediately below the first placeholder option. If there is no placeholder, place it first.

The selected value must be restored after reordering so the extension does not change an existing selection.

### FR-5. Medium-confidence behavior

For a medium-confidence country selector with no current value, insert a visually compact adjacent button labeled `한국 선택`. Do not insert the button into the native `<select>` options.

### FR-6. Helper button behavior

Clicking `한국 선택` must:

1. Select the matched South Korea option.
2. Dispatch bubbling `input` and `change` events.
3. Disable the button and change its label to `한국 선택 완료`.

If the selector already has a value, the helper button must not be shown.

### FR-7. Dynamic content

Use a `MutationObserver` to rescan for selectors added or changed after initial page load. The implementation must debounce scans and avoid duplicate helper buttons.

### FR-8. Multiple selectors

Process every country selector on the page, including multiple shipping, billing, profile, or registration fields.

### FR-9. Settings

The popup must provide:

- A global enable or disable switch.
- A current-site enable or disable switch.

Settings must be stored in `chrome.storage.local` only.

### FR-10. Disabled-state behavior

When the extension is disabled globally or for the current site, remove helper buttons and restore the original option order for selectors modified during the current page session.

## 7. Privacy and Security Requirements

- No network requests initiated by extension code.
- No analytics, telemetry, advertising, remote logging, or remote configuration.
- No storage of page content, URLs, form values, or selected country values.
- Only the global flag and disabled-site origins may be stored locally.
- The source must remain readable without a build step.

## 8. Technical Design

- Manifest V3.
- Vanilla JavaScript, HTML, and CSS.
- No package manager, build tool, runtime dependency, or third-party library.
- `content.js` handles detection, reordering, helper buttons, and dynamic DOM changes.
- `popup.html`, `popup.css`, and `popup.js` handle settings.
- `chrome.storage.local` stores settings.

## 9. Acceptance Criteria

- On a page with a long native country list, South Korea appears immediately below the placeholder.
- `South Korea`, `Republic of Korea`, `Korea, Republic of`, and an option with value `KR` are recognized.
- A non-country selector such as event location or job role is not modified.
- A medium-confidence selector shows one adjacent `한국 선택` button only when empty.
- Clicking the button selects South Korea and fires both required events.
- Existing non-empty selections are preserved.
- Dynamically inserted selectors are processed without a page reload.
- All detected country selectors on the page are handled.
- Global disable and per-site disable stop active behavior and remove helper UI.
- No extension-specific data leaves the browser.

## 10. Future Work

- P2 support for custom dropdown widgets.
- Optional user-configurable preferred countries.
- More precise site-specific adapters only when generic detection fails.
- Accessibility and visual regression testing across more Chrome-family browsers.
