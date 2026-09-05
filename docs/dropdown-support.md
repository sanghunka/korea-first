# Dropdown Architecture and Test Journal

Last updated: 2026-08-30

## Purpose

Korea First places South Korea at the first selectable position in country and territory pickers while preserving the current selection and leaving unrelated controls untouched.

React, Vue, Svelte, and similar names are implementation frameworks, not dropdown architectures. A framework can render a native `select`, an ARIA combobox, a portaled popup, an asynchronous result list, a virtualized list, or a web component. Support and tests are organized by behavior visible to the browser.

Version `0.1.0`, commit `d5e1ef1`, is the native-select checkpoint. Version `0.2.0` adds the broader architecture support described in the later entries in this journal.

## Status vocabulary

- `observed`: architecture inspected on a live page without claiming extension support
- `passed-live`: extension behavior verified by an assertion on a live page or a live component runtime
- `passed-fixture`: behavior verified in a deterministic local fixture with the unpacked extension loaded
- `negative-pass`: an unrelated live control was verified to remain untouched
- `blocked`: live inspection could not run, with the reason recorded

## Support contract

For every supported architecture:

1. Recognize a country or territory picker conservatively.
2. Recognize South Korea by common names, localized aliases, or the ISO `KR` code, including decorated labels such as `Korea, Republic of (KR) +82`.
3. Put South Korea at the first selectable position, after any placeholder.
4. Preserve existing values, multiple selections, selected ARIA options, and framework event behavior.
5. Keep native `optgroup` and ARIA `role="group"` semantics intact.
6. Do not reorder non-country controls.
7. Process controls and options added after initial page load.
8. Restore extension-owned ordering and helpers when the extension or current site is disabled.

## Multilingual South Korea matching

The standard-name locale set is based on the [W3Techs website content-language ranking for August 2026](https://w3techs.com/technologies/overview/content_language): English, Spanish, German, Japanese, French, Portuguese, Russian, Italian, Dutch, and Polish. Korea First additionally includes Korean and both Simplified and Traditional Chinese because they are directly relevant to the product.

The extension asks `Intl.DisplayNames` for the standard `KR` and `KP` region names in each locale. This keeps standard translations aligned with the browser instead of maintaining a duplicated translation table. Explicit aliases cover names that the standard data does not provide:

- Korean: `한국`, `남한`
- Compatibility label: exact standalone `Korea`
- Spanish compatibility: `Corea de Sur`
- Common reordered English forms such as `Korea, Republic of`
- Additional Chinese forms: `南韩`, `韓國`, `南韓`

Unicode-aware normalization preserves Japanese, Chinese, Cyrillic, and other scripts while removing punctuation and diacritics for comparison. Alias matching uses normalized token boundaries, so decorated labels such as `남한 (+82)` match while longer unrelated words are not matched merely because they contain the same characters. The ambiguous compatibility label `Korea` matches only when it is the complete option label, preventing labels such as `DPR Korea` from being treated as South Korea. Localized North Korea names are generated from `KP` and explicitly rejected before a text match can be accepted. Country-field detection recognizes the corresponding localized field terms, including `País`, `Pays`, `Land`, `Страна`, `国`, `國`, and `국가`, so support does not depend on an English `name="country"` attribute.

## Architecture matrix

### 1. Native HTML select

This includes static HTML, framework-rendered native controls, dynamically inserted controls, `optgroup`, controlled values, and `multiple` selects.

| Example | Status | What was tested |
| --- | --- | --- |
| [Expand Testing dropdown](https://practice.expandtesting.com/dropdown) | passed-live | Two unrelated selects stayed unchanged; the country select moved Korea first |
| [GlobalSQA country dropdown](https://www.globalsqa.com/demo-site/select-dropdown-menu/) | passed-live | Country select moved Korea first without changing the selected value |
| [GeoDataSource country-region demo](https://www.geodatasource.com/software/country-region-dropdown-menu-demo-ko) | passed-live | Country reordered; dependent region select stayed untouched |
| [OrangeHRM free-trial form](https://www.orangehrm.com/en/30-day-free-trial) | passed-live | Production country select moved Korea first |

Deterministic coverage also includes a React-like dynamic insertion, a controlled current value, localized Korean labels, anonymous country lists, grouped options, multiple selection, and restoration after disabling the extension.

### 2. Custom ARIA combobox or listbox

This includes select-only controls and editable comboboxes whose options are DOM nodes with `role="option"`.

| Example | Status | What was tested or observed |
| --- | --- | --- |
| [MUI Autocomplete](https://mui.com/material-ui/react-autocomplete/) | passed-live | A 248-option country list moved `Korea, Republic of (KR) +82` first while the input value stayed unchanged |
| [Radix Themes Select](https://www.radix-ui.com/themes/docs/components/select) | observed | Select-only combobox, grouped ARIA options, and body-level portal |
| [Headless UI Combobox](https://headlessui.com/react/combobox) | observed | Editable combobox and listbox inside the documentation page's example iframe |

Local fixtures verify direct options, grouped ARIA options, selected-state preservation, decorated text matching, restoration, and unrelated ARIA listboxes.

The [WAI-ARIA select-only combobox example](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/examples/combobox-select-only/) is a standards reference, but automated navigation returned HTTP 403 on 2026-08-30. It is recorded as blocked, not passed.

### 3. Portaled popup

The trigger and popup share a document but have different DOM ancestors. Association normally uses `aria-controls` or `aria-owns`.

| Example | Status | What was tested or observed |
| --- | --- | --- |
| [MUI Autocomplete](https://mui.com/material-ui/react-autocomplete/) | passed-live | `country-select-demo-listbox` appeared under `MuiPopper-root` and was reordered through its associated combobox |
| [Radix Themes Select](https://www.radix-ui.com/themes/docs/components/select) | observed | Popup parent was a direct child of `document.body`; options remained grouped |
| [Ant Design Select](https://ant.design/components/select/) | observed | Live ARIA popups plus documented `getPopupContainer`, whose default is `document.body` |

The local portal fixture verifies that the trigger value and `aria-selected` option do not change when Korea is moved.

### 4. Lazy or asynchronous options

Options appear only when the control opens or after the user types.

| Example | Status | What was tested or observed |
| --- | --- | --- |
| [React Select Async](https://react-select.com/async) | observed, negative-pass | Typing `a` produced a loading state followed by Ocean, Orange, and Slate; no Korea helper was injected |
| [MUI asynchronous Autocomplete](https://mui.com/material-ui/react-autocomplete/#asynchronous-requests) | observed | Official load-on-open and search-as-you-type controls materialize options after interaction |
| [Ant Design Select](https://ant.design/components/select/) | observed | Official remote user search demonstrates debounce, loading, and delayed options |

The deterministic positive fixture starts with a small rendered window that does not contain Korea. Korea First inserts an extension-owned first option, searches through the editable combobox using an `input` event, waits for the site's real Korea option, and clicks that option through the site's normal selection path.

### 5. Virtualized or infinite list

Only a window of options exists in the DOM. Moving visible nodes cannot move an off-screen Korea option.

| Example | Status | What was tested or observed |
| --- | --- | --- |
| [MUI Autocomplete](https://mui.com/material-ui/react-autocomplete/#virtualization) | observed | Official 10,000-option virtualized control and separate infinite-loading control |
| [Ant Design Select](https://ant.design/components/select/) | observed | Official 100,000-item virtual-scroll control |
| [Syncfusion virtual DropDownList](https://ej2.syncfusion.com/react/demos/drop-down-list/virtual-scroll/index.html) | observed | Opening the control rendered 30 options plus virtual loading rows instead of the full data set |

Editable virtualized country comboboxes use the search-and-delegate helper described above and pass the local end-to-end fixture. A non-editable virtualized control with no Korea node and no searchable input is not modified because there is no safe generic way to select an off-DOM application value.

### 6. Input with datalist

An `input[list]` references a `datalist`; the browser owns popup rendering. The extension can reorder `option` nodes but cannot inspect or style the browser popup itself.

| Example | Status | What was tested |
| --- | --- | --- |
| [MDN datalist reference](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/datalist) | passed-live | Injected country datalist reordered; typed value `Japan` stayed unchanged |
| [MDN HTMLInputElement.list reference](https://developer.mozilla.org/en-US/docs/Web/API/HTMLInputElement/list) | passed-live | Same positive association and ordering assertion |
| [WHATWG datalist specification](https://html.spec.whatwg.org/multipage/form-elements.html#the-datalist-element) | passed-live | Same positive association and ordering assertion on the living-standard page |

The earlier web.dev candidate was removed because `https://web.dev/articles/datalist` returned HTTP 404 on 2026-08-30.

### 7. Open Shadow DOM and slotted web components

Two patterns matter:

1. A native or ARIA control lives inside an open shadow root.
2. The internal control lives in shadow DOM while option custom elements are slotted from light DOM.

| Example | Status | What was tested |
| --- | --- | --- |
| [Material Web Select](https://material-web.dev/components/select/) | passed-live | Real `md-outlined-select` runtime, open shadow listbox, and slotted `md-select-option` country nodes |
| [Shoelace Select](https://shoelace.style/components/select) | passed-live | Real `sl-select` runtime with open shadow root and slotted `sl-option` country nodes |
| [Spectrum Web Components Combobox](https://opensource.adobe.com/spectrum-web-components/components/combobox/) | passed-live | Real `sp-combobox` runtime with open shadow root and `sp-menu-item` country nodes |

The local fixture also verifies a native select inserted asynchronously inside an already-observed open shadow root. Closed shadow roots cannot be inspected by a content script and remain an explicit platform boundary.

### 8. Frame boundary

Frame support is orthogonal to every dropdown architecture. Manifest `all_frames: true` runs the content script independently in eligible HTTP(S) frames.

| Example | Status | What was tested or observed |
| --- | --- | --- |
| Local same-origin iframe | passed-fixture | Native country select reordered in the child document |
| Local different-port iframe | passed-fixture | Cross-origin country select reordered without parent-document access |
| [Headless UI Combobox](https://headlessui.com/react/combobox) | observed | Official interactive combobox runs in `https://headlessui.com/examples/react-combobox` iframe |

## How testing works

### Deterministic extension suite

Command:

```bash
npm run test:e2e
```

The suite launches Chrome for Testing with the unpacked extension and serves local fixtures over HTTP. It asserts exact option order, preserved values and multiple selections, emitted input/change events, dynamic insertion, disabled-state restoration, negative controls, `optgroup`, grouped ARIA options, portals, virtual-search delegation, datalist, open Shadow DOM, same-origin frames, cross-origin frames, global disable, per-site disable, decorated Korean and Spanish aliases, standard South Korea names across all supported locales, and localized North Korea exclusions.

### Live architecture audit

Command:

```bash
npm run cft:audit
```

The audit uses Chrome for Testing with the unpacked extension. It currently contains eight passing cases:

- MUI country Autocomplete positive test
- React Select Async negative control
- Material Web, Shoelace, and Spectrum real-runtime web-component positive tests
- Two MDN and one WHATWG datalist positive tests

Each case writes a screenshot and a machine-readable report to `test-results/architectures/`.

An earlier MUI run emitted one intermittent `Cannot read properties of null (reading 'src')` error while the country assertion still passed. The final multilingual-support audit did not reproduce it, and all eight architecture cases completed without a page error.

### Native-site audit

Command:

```bash
npm run cft:sites
```

The audit compares baseline and extension-enabled profiles across eight URLs. On 2026-08-30 it produced these outcomes:

- Expand Testing: two untouched controls and one automatically reordered country control
- GlobalSQA: country control automatically reordered
- GeoDataSource: country reordered and region untouched
- OrangeHRM: country automatically reordered
- Selenium web form: unrelated native control untouched
- Proleed, QA Automation Labs, and Test Pages: no comparable native country select on the loaded page

The report and baseline/extension screenshots are stored in `test-results/sites/`.

### Architecture inspection

The gstack browser is used before adding a live case. Inspection records accessibility roles, trigger-to-popup association, popup ancestry, option count, lazy timing, virtualization window size, iframe boundaries, and open-shadow structure. A documentation claim alone is not treated as observed DOM behavior.

## Red-green implementation journal

| Slice | Red evidence | Green result |
| --- | --- | --- |
| Native `optgroup` | Korea was pulled out of its group | Korea moves first inside its group and group semantics remain intact |
| Grouped restoration | Disabling left grouped options reordered | Nested original order restores correctly |
| Datalist | Country suggestions stayed in original order | Korea moves first and typed value is preserved |
| ARIA portal and decorated label | Portaled `role="option"` nodes were ignored | `aria-controls` association works and `(KR)` labels match |
| Virtualized editable combobox | Off-screen Korea had no DOM node to move | First-option helper searches and delegates to the real option |
| Open Shadow DOM | Dynamic select inside a shadow root was invisible | Open roots are discovered recursively and observed for mutations |
| Same-origin and cross-origin frames | Capability had no regression test | Both frame fixtures pass through `all_frames` |
| Native multiple select | Plural metadata was missed and multiple selection was at risk | Plural country terms match and every selected option is preserved |
| Grouped ARIA listbox | Korea in a later `role="group"` was not moved | Korea and its semantic group move first without flattening |
| ARIA restoration | Restoring a `div[role=listbox]` threw when reading `.options` | Native selection restoration is type-specific; ARIA nodes restore cleanly |
| Slotted web-component options | Light-DOM custom options were ignored | Material, Shoelace, and Spectrum option elements reorder |
| Real custom-element metadata | Live controls stayed medium-confidence because `name` was not reflected consistently as a property | Detector reads both DOM attributes and JavaScript properties |
| Decorated short Korean alias | `남한 (+82)` stayed in its original position | Boundary-aware matching supports `남한` and decorated short Korean aliases |
| Spanish compatibility alias | `Corea de Sur (+82)` stayed in its original position | Standard and observed Spanish variants match without a `KR` option value |
| Multilingual standard names and fields | Non-English Latin, Japanese, Chinese, and Cyrillic labels stayed in place or were stripped during normalization; fully localized field metadata was not detected | `Intl.DisplayNames` supplies standard `KR` and `KP` names, Unicode-aware normalization preserves every supported script, and localized country terms identify the field without English metadata |

## Known boundaries

- Closed shadow roots are inaccessible to ordinary content scripts.
- Non-editable virtualized controls cannot be changed when Korea is absent from the rendered DOM and no searchable control is available.
- Custom widgets with neither ARIA semantics nor one of the supported exposed option elements cannot be handled safely.
- Datalist popup pixels are browser UI, so tests assert the associated DOM order rather than popup internals.
- Live documentation pages can change independently; a failed live audit must be classified as site drift, network failure, or extension regression before code is changed.
