const DEFAULT_STATE = Object.freeze({
  enabled: true,
  disabledSites: []
});

const HELPER_CLASS = "korea-first-helper";
const ARIA_OPTION_CLASS = "korea-first-aria-option";
const CUSTOM_SELECT_SELECTOR = [
  "md-filled-select",
  "md-outlined-select",
  "sl-select",
  "sp-combobox",
  "sp-picker"
].join(", ");
const CUSTOM_OPTION_SELECTOR = "md-select-option, sl-option, sp-menu-item";
const REGION_NAME_LOCALES = Object.freeze([
  "en",
  "es",
  "de",
  "ja",
  "fr",
  "pt",
  "ru",
  "it",
  "nl",
  "pl",
  "zh-Hans",
  "zh-Hant",
  "ko"
]);
const BASE_KOREA_ALIASES = Object.freeze([
  "south korea",
  "korea south",
  "republic korea",
  "republic of korea",
  "korea republic",
  "korea republic of",
  "korea the republic of",
  "korea the republic",
  "korea south korea",
  "corea del sur",
  "corea de sur",
  "republica de corea",
  "대한민국",
  "한국",
  "남한",
  "韩国",
  "南韩",
  "韓國",
  "南韓"
]);
const EXACT_KOREA_ALIASES = new Set(["korea"]);
const BASE_NORTH_KOREA_ALIASES = Object.freeze([
  "north korea",
  "democratic peoples republic of korea",
  "korea democratic peoples republic of",
  "korea democratic",
  "corea del norte",
  "corea de norte",
  "republica popular democratica de corea",
  "북한",
  "북조선"
]);

const COUNTRY_TERMS = /\b(countr(?:y|ies)|territor(?:y|ies)|nations?|nationalit(?:y|ies)|pais(?:es)?|pays|land|paese|paesi|kraj|kraje)\b|страна|страны|国|國|국가|국적|영토/i;
const COUNTRY_ATTRIBUTE_TERMS = COUNTRY_TERMS;
const NON_COUNTRY_TERMS = /\b(city|state|province|region|location|venue|language|currency|timezone|role|industry|job|occupation)\b|도시|지역|언어|통화|직업/i;

const ISO_REGION_CODES = `
AF AX AL DZ AS AD AO AI AQ AG AR AM AW AU AT AZ BS BH BD BB BY BE BZ BJ BM BT BO BQ BA BW BV BR IO BN BG BF BI CV KH CM CA KY CF TD CL CN CX CC CO KM CG CD CK CR CI HR CU CW CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FK FO FJ FI FR GF PF TF GA GM GE DE GH GI GR GL GD GP GU GT GG GN GW GY HT HM VA HN HK HU IS IN ID IR IQ IE IM IL IT JM JP JE JO KZ KE KI KP KR KW KG LA LV LB LS LR LY LI LT LU MO MG MW MY MV ML MT MH MQ MR MU YT MX FM MD MC MN ME MS MA MZ MM NA NR NP NL NC NZ NI NE NG NU NF MK MP NO OM PK PW PS PA PG PY PE PH PN PL PT PR QA RE RO RU RW BL SH KN LC MF PM VC WS SM ST SA SN RS SC SL SG SX SK SI SB SO ZA GS SS ES LK SD SR SJ SE CH SY TW TJ TZ TH TL TG TK TO TT TN TR TM TC TV UG UA AE GB US UM UY UZ VU VE VN VG VI WF EH YE ZM ZW
`.trim().split(/\s+/);

const originalOrders = new WeakMap();
const observedRoots = new WeakSet();
const helperControllers = new WeakMap();
let currentState = { ...DEFAULT_STATE };
let scanTimer = 0;

function normalize(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function makeRegionNameSet(regionCode, aliases) {
  const names = new Set(aliases.map(normalize).filter(Boolean));

  for (const locale of REGION_NAME_LOCALES) {
    try {
      const displayNames = new Intl.DisplayNames([locale], { type: "region" });
      const name = displayNames.of(regionCode);
      if (name) names.add(normalize(name));
    } catch {
      // Continue when a browser lacks one requested locale.
    }
  }

  return names;
}

const KOREA_ALIASES = makeRegionNameSet("KR", BASE_KOREA_ALIASES);
const NORTH_KOREA_ALIASES = makeRegionNameSet("KP", BASE_NORTH_KOREA_ALIASES);

function makeCountryNameSet() {
  const names = new Set([...KOREA_ALIASES, ...EXACT_KOREA_ALIASES]);

  for (const locale of REGION_NAME_LOCALES) {
    try {
      const displayNames = new Intl.DisplayNames([locale], { type: "region" });
      for (const code of ISO_REGION_CODES) {
        const name = displayNames.of(code);
        if (name) names.add(normalize(name));
      }
    } catch {
      // Other locales and metadata signals still provide a useful fallback.
    }
  }

  return names;
}

const COUNTRY_NAMES = makeCountryNameSet();
const ISO_CODE_SET = new Set(ISO_REGION_CODES);

function isPlaceholder(option) {
  if (!option) return true;
  if (!String(option.value || "").trim()) return true;
  return /^(select|choose|please select|선택)/i.test(normalize(option.textContent));
}

function isChoicePlaceholder(choice) {
  if (choice instanceof HTMLOptionElement) return isPlaceholder(choice);

  const explicitValue = choice.getAttribute?.("value");
  const text = getChoiceText(choice);
  if (explicitValue !== null && !String(explicitValue).trim()) return true;
  if (!text) return true;
  return /^(select|choose|please select|선택)/i.test(text);
}

function getChoiceText(choice) {
  return normalize(
    choice.getAttribute?.("aria-label") ||
    choice.label ||
    choice.textContent ||
    choice.value
  );
}

function getChoiceCodes(choice) {
  return [
    choice.value,
    choice.getAttribute?.("value"),
    choice.getAttribute?.("data-value"),
    choice.getAttribute?.("data-code"),
    choice.getAttribute?.("data-country-code")
  ]
    .map((value) => String(value || "").trim().toUpperCase())
    .filter(Boolean);
}

function matchesAnyAlias(text, aliases) {
  for (const alias of aliases) {
    if (
      text === alias ||
      text.startsWith(`${alias} `) ||
      text.endsWith(` ${alias}`) ||
      text.includes(` ${alias} `)
    ) return true;
  }
  return false;
}

function isKoreaChoice(choice) {
  const text = getChoiceText(choice);
  const codes = getChoiceCodes(choice);

  if (codes.includes("KR")) return true;
  if (matchesAnyAlias(text, NORTH_KOREA_ALIASES)) return false;
  if (EXACT_KOREA_ALIASES.has(text)) return true;

  return matchesAnyAlias(text, KOREA_ALIASES);
}

function isKnownCountryChoice(choice) {
  const text = getChoiceText(choice);
  if (COUNTRY_NAMES.has(text)) return true;

  return [...COUNTRY_NAMES].some(
    (country) => country.length >= 4 &&
      (text.startsWith(`${country} `) || text.endsWith(` ${country}`))
  );
}

function getLabelText(select) {
  const parts = [];
  const root = select.getRootNode();
  const queryRoot = root?.querySelectorAll ? root : document;

  if (select.matches('[role="combobox"], [role="listbox"]')) {
    parts.push(select.getAttribute("aria-label") || "");
  }
  if (select.localName.includes("-")) {
    parts.push(select.getAttribute("label") || "");
  }

  if (select.id) {
    for (const label of queryRoot.querySelectorAll("label[for]")) {
      if (label.htmlFor === select.id) parts.push(label.textContent);
    }
  }

  const closestLabel = select.closest("label");
  if (closestLabel) parts.push(closestLabel.textContent);

  for (const id of String(select.getAttribute("aria-labelledby") || "").split(/\s+/)) {
    if (id) parts.push(queryRoot.getElementById?.(id)?.textContent || "");
  }

  return normalize(parts.join(" "));
}

function getMetadataText(select) {
  return normalize([
    select.name,
    select.id,
    select.getAttribute("name"),
    select.getAttribute("id"),
    select.getAttribute("autocomplete"),
    select.className
  ].join(" "));
}

function getOptionCountryStats(source) {
  const options = (source.options ? [...source.options] : [...source]).filter((option) => {
    if (option.getAttribute?.("role") === "option" && !(option instanceof HTMLOptionElement)) {
      return !/^(select|choose|please select|선택)/i.test(getChoiceText(option));
    }
    return !isChoicePlaceholder(option);
  });
  let namedCountries = 0;
  let codedCountries = 0;

  for (const option of options) {
    if (isKnownCountryChoice(option)) namedCountries += 1;
    if (getChoiceCodes(option).some((code) => ISO_CODE_SET.has(code))) codedCountries += 1;
  }

  return {
    optionCount: options.length,
    namedCountries,
    codedCountries,
    namedRatio: options.length ? namedCountries / options.length : 0,
    codedRatio: options.length ? codedCountries / options.length : 0
  };
}

function detectCountrySelect(select, optionOwner = select) {
  const labelText = getLabelText(select);
  const metadataText = getMetadataText(select);
  const stats = getOptionCountryStats(optionOwner);
  const hasAutocompleteCountry = /^(country|country-name)$/i.test(
    select.getAttribute("autocomplete") || ""
  );
  const hasCountryLabel = COUNTRY_TERMS.test(labelText);
  const hasCountryMetadata = COUNTRY_ATTRIBUTE_TERMS.test(metadataText);
  const hasNonCountryMetadata = NON_COUNTRY_TERMS.test(metadataText) && !hasCountryMetadata;

  let score = 0;
  if (hasAutocompleteCountry) score += 6;
  if (hasCountryLabel) score += 5;
  if (hasCountryMetadata) score += 4;
  if (stats.optionCount >= 100 && stats.namedRatio >= 0.75) score += 3;
  if (stats.optionCount >= 20 && stats.namedRatio >= 0.45) score += 4;
  if (stats.optionCount >= 8 && stats.namedRatio >= 0.6) score += 3;
  if (stats.codedRatio >= 0.5) score += 2;
  if (hasNonCountryMetadata) score -= 5;

  let confidence = "none";
  if (score >= 9) confidence = "high";
  else if (score >= 4) confidence = "medium";

  return { confidence, score, stats };
}

function findKoreaOption(select) {
  const options = select.options ? [...select.options] : [...select];
  const candidates = options.filter(isKoreaChoice);

  const priority = (option) => {
    const text = getChoiceText(option);
    if (text === "south korea") return 0;
    if (text === "republic of korea") return 1;
    if (text === "korea republic") return 2;
    if (text === "korea republic of") return 3;
    if (getChoiceCodes(option).includes("KR")) return 4;
    return 5;
  };

  return candidates.sort((a, b) => priority(a) - priority(b))[0] || null;
}

function rememberOriginalOrder(select) {
  if (originalOrders.has(select)) return;

  const containers = [
    select,
    ...select.querySelectorAll('optgroup, [role="group"]')
  ];
  originalOrders.set(
    select,
    new Map(containers.map((container) => [container, [...container.children]]))
  );
}

function getSelectedOptions(select) {
  if (!select.options) return null;
  return new Set([...select.options].filter((option) => option.selected));
}

function restoreSelectedOptions(select, selectedOptions) {
  if (!select.options || !selectedOptions) return;
  for (const option of select.options) option.selected = selectedOptions.has(option);
}

function moveKoreaToTop(select, koreaOption) {
  rememberOriginalOrder(select);
  const selectedOptions = getSelectedOptions(select);
  const placeholder = [...select.options].find(isPlaceholder);
  const optionContainer = koreaOption.parentElement;

  if (optionContainer instanceof HTMLOptGroupElement) {
    const groupPlaceholder = [...optionContainer.children].find(isPlaceholder);
    const optionReference = groupPlaceholder
      ? groupPlaceholder.nextElementSibling
      : optionContainer.firstElementChild;
    if (optionReference !== koreaOption) {
      optionContainer.insertBefore(koreaOption, optionReference);
    }

    const topLevelReference = placeholder?.parentElement === select
      ? placeholder.nextElementSibling
      : select.firstElementChild;
    if (topLevelReference !== optionContainer) {
      select.insertBefore(optionContainer, topLevelReference);
    }
  } else {
    const reference = placeholder?.parentElement === select
      ? placeholder.nextElementSibling
      : select.firstElementChild;
    if (reference !== koreaOption) select.insertBefore(koreaOption, reference);
  }
  restoreSelectedOptions(select, selectedOptions);
}

function restoreOriginalOrder(select) {
  const original = originalOrders.get(select);
  if (!original) return;

  const selectedOptions = getSelectedOptions(select);

  for (const [container, originalChildren] of original) {
    if (!container.isConnected) continue;
    const currentChildren = [...container.children];

    for (const child of originalChildren) {
      if (child.isConnected) container.appendChild(child);
    }

    for (const child of currentChildren) {
      if (!originalChildren.includes(child) && child.parentElement === container) {
        container.appendChild(child);
      }
    }
  }

  restoreSelectedOptions(select, selectedOptions);
}

function getHelperButton(select) {
  const candidate = select.nextElementSibling;
  return candidate?.classList.contains(HELPER_CLASS) ? candidate : null;
}

function removeHelperButton(select) {
  getHelperButton(select)?.remove();
  helperControllers.get(select)?.abort();
  helperControllers.delete(select);
}

function getHelperPalette(select) {
  let element = select;

  while (element) {
    const color = getComputedStyle(element).backgroundColor;
    const channels = color.match(/[\d.]+/g)?.map(Number);

    if (channels?.length >= 3 && (channels[3] ?? 1) > 0.05) {
      const [red, green, blue] = channels;
      const luminance = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
      if (luminance < 0.45) {
        return {
          background: "#1f2937",
          backgroundHover: "#344054",
          border: "#475467",
          color: "#f8fafc",
          focus: "#84adff"
        };
      }
      break;
    }

    element = element.parentElement;
  }

  return {
    background: "#ffffff",
    backgroundHover: "#f8fafc",
    border: "#c7cdd4",
    color: "#344054",
    focus: "#2563eb"
  };
}

function addHelperButton(select, koreaOption) {
  if (getHelperButton(select)) return;

  const button = document.createElement("button");
  const controller = new AbortController();
  const palette = getHelperPalette(select);
  button.type = "button";
  button.className = HELPER_CLASS;
  button.textContent = "한국 선택";
  button.setAttribute("aria-label", "한국을 선택");
  button.style.cssText = [
    "all: initial",
    "appearance: none",
    "box-sizing: border-box",
    "display: inline-flex",
    "align-items: center",
    "justify-content: center",
    "vertical-align: middle",
    "height: 28px",
    "min-width: 88px",
    "margin: 0 0 0 6px",
    "padding: 0 10px",
    `border: 1px solid ${palette.border}`,
    "border-radius: 6px",
    `background: ${palette.background}`,
    `color: ${palette.color}`,
    "box-shadow: 0 1px 2px rgba(16, 24, 40, 0.08)",
    "font-family: -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif",
    "font-size: 13px",
    "font-weight: 500",
    "line-height: 1",
    "letter-spacing: normal",
    "text-align: center",
    "text-decoration: none",
    "text-transform: none",
    "cursor: pointer",
    "white-space: nowrap",
    "transition: background-color 120ms ease, border-color 120ms ease, box-shadow 120ms ease"
  ].join(";");

  button.addEventListener("mouseenter", () => {
    if (!button.disabled) button.style.background = palette.backgroundHover;
  }, { signal: controller.signal });
  button.addEventListener("mouseleave", () => {
    button.style.background = palette.background;
  }, { signal: controller.signal });
  button.addEventListener("focus", () => {
    button.style.boxShadow = button.matches(":focus-visible")
      ? `0 0 0 2px ${palette.focus}`
      : "0 1px 2px rgba(16, 24, 40, 0.08)";
  }, { signal: controller.signal });
  button.addEventListener("blur", () => {
    button.style.boxShadow = "0 1px 2px rgba(16, 24, 40, 0.08)";
  }, { signal: controller.signal });

  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (!select.isConnected || !koreaOption.isConnected) return;

    select.value = koreaOption.value;
    select.dispatchEvent(new Event("input", { bubbles: true }));
    select.dispatchEvent(new Event("change", { bubbles: true }));
    button.dataset.activated = "true";
    button.textContent = "한국 선택됨";
    button.setAttribute("aria-label", "한국이 선택되어 있습니다");
  }, { signal: controller.signal });

  select.addEventListener("change", () => {
    const isKoreaSelected = select.value === koreaOption.value;
    button.textContent = isKoreaSelected ? "한국 선택됨" : "한국 선택";
    button.setAttribute(
      "aria-label",
      isKoreaSelected ? "한국이 선택되어 있습니다" : "한국을 선택"
    );
  }, { signal: controller.signal });

  select.after(button);
  helperControllers.set(select, controller);
}

function getSiteKey() {
  const ancestorOrigins = [...(location.ancestorOrigins || [])];
  return ancestorOrigins[ancestorOrigins.length - 1] || location.origin;
}

function isSiteDisabled() {
  return currentState.disabledSites.includes(getSiteKey());
}

function processSelect(select) {
  if (isSiteDisabled() || !currentState.enabled) {
    restoreOriginalOrder(select);
    removeHelperButton(select);
    return;
  }

  const detection = detectCountrySelect(select);
  const koreaOption = findKoreaOption(select);

  if (detection.confidence === "none" || !koreaOption) {
    removeHelperButton(select);
    return;
  }

  if (detection.confidence === "high") {
    moveKoreaToTop(select, koreaOption);
    removeHelperButton(select);
    return;
  }

  if (select.value) {
    const helper = getHelperButton(select);
    if (helper?.dataset.activated !== "true") removeHelperButton(select);
    return;
  }

  addHelperButton(select, koreaOption);
}

function processDatalist(datalist) {
  if (isSiteDisabled() || !currentState.enabled) {
    restoreOriginalOrder(datalist);
    return;
  }

  const root = datalist.getRootNode();
  const controls = [...root.querySelectorAll("input[list]")].filter(
    (input) => input.list === datalist
  );
  const isHighConfidenceCountryList = controls.some(
    (input) => detectCountrySelect(input, datalist).confidence === "high"
  );
  const koreaOption = findKoreaOption(datalist);

  if (!isHighConfidenceCountryList || !koreaOption) return;

  rememberOriginalOrder(datalist);
  if (datalist.firstElementChild !== koreaOption) {
    datalist.insertBefore(koreaOption, datalist.firstElementChild);
  }
}

function processCustomSelect(select) {
  if (isSiteDisabled() || !currentState.enabled) {
    restoreOriginalOrder(select);
    return;
  }

  const options = [...select.querySelectorAll(CUSTOM_OPTION_SELECTOR)];
  if (!options.length) return;

  const detection = detectCountrySelect(select, options);
  const koreaOption = findKoreaOption(options);
  const placeholder = options.find(isChoicePlaceholder);
  const firstOption = options.find((option) => !isChoicePlaceholder(option));

  if (detection.confidence !== "high" || !koreaOption || !firstOption) return;
  if (koreaOption.parentElement !== firstOption.parentElement) return;

  rememberOriginalOrder(select);
  const reference = placeholder?.parentElement === koreaOption.parentElement
    ? placeholder.nextElementSibling
    : firstOption;
  if (reference !== koreaOption) {
    koreaOption.parentElement.insertBefore(koreaOption, reference);
  }
}

function getListboxControls(listbox) {
  if (!listbox.id) return [listbox];

  const root = listbox.getRootNode();
  const controls = [...root.querySelectorAll("[aria-controls], [aria-owns]")].filter(
    (control) => ["aria-controls", "aria-owns"].some((attribute) =>
      String(control.getAttribute(attribute) || "").split(/\s+/).includes(listbox.id)
    )
  );

  return controls.length ? controls : [listbox];
}

function setEditableValue(control, value) {
  const prototype = control instanceof HTMLTextAreaElement
    ? HTMLTextAreaElement.prototype
    : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;

  if (setter) setter.call(control, value);
  else control.value = value;

  control.dispatchEvent(new InputEvent("input", {
    bubbles: true,
    inputType: "insertText",
    data: value
  }));
}

function selectRealKoreaOption(control, attemptsLeft = 40) {
  const listboxes = [...document.querySelectorAll('[role="listbox"]')].filter(
    (listbox) => getListboxControls(listbox).includes(control)
  );
  const realOptions = listboxes.flatMap((listbox) =>
    [...listbox.querySelectorAll('[role="option"]')].filter(
      (option) => !option.classList.contains(ARIA_OPTION_CLASS)
    )
  );
  const koreaOption = findKoreaOption(realOptions);

  if (koreaOption) {
    koreaOption.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    koreaOption.click();
    return;
  }

  if (attemptsLeft > 0) {
    window.setTimeout(() => selectRealKoreaOption(control, attemptsLeft - 1), 50);
  }
}

function addAriaKoreaOption(listbox, control, firstOption) {
  if (listbox.querySelector(`.${ARIA_OPTION_CLASS}`)) return;

  const option = document.createElement("div");
  option.className = ARIA_OPTION_CLASS;
  option.setAttribute("role", "option");
  option.setAttribute("aria-selected", "false");
  option.textContent = "South Korea";
  option.style.cssText = [
    "padding: 0.5rem 0.75rem",
    "cursor: pointer",
    "font: inherit",
    "color: inherit",
    "background: inherit"
  ].join(";");

  option.addEventListener("mousedown", (event) => event.preventDefault());
  option.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    control.focus();
    setEditableValue(control, "South Korea");
    option.remove();
    window.setTimeout(() => selectRealKoreaOption(control), 0);
  });

  firstOption.parentElement.insertBefore(option, firstOption);
}

function getTopLevelChild(element, container) {
  let current = element;
  while (current.parentElement && current.parentElement !== container) {
    current = current.parentElement;
  }
  return current.parentElement === container ? current : null;
}

function processListbox(listbox) {
  if (isSiteDisabled() || !currentState.enabled) {
    restoreOriginalOrder(listbox);
    listbox.querySelectorAll(`.${ARIA_OPTION_CLASS}`).forEach((option) => option.remove());
    return;
  }

  const controls = getListboxControls(listbox);
  const options = [...listbox.querySelectorAll('[role="option"]')];
  if (!options.length) return;

  const isHighConfidenceCountryList = controls.some(
    (control) => detectCountrySelect(control, options).confidence === "high"
  );
  const realOptions = options.filter((option) => !option.classList.contains(ARIA_OPTION_CLASS));
  const koreaOption = findKoreaOption(realOptions);
  const firstOption = realOptions[0];

  if (!isHighConfidenceCountryList || !firstOption) return;

  if (!koreaOption) {
    const editableControl = controls.find((control) =>
      control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement
    );
    if (editableControl) addAriaKoreaOption(listbox, editableControl, firstOption);
    return;
  }

  listbox.querySelectorAll(`.${ARIA_OPTION_CLASS}`).forEach((option) => option.remove());

  rememberOriginalOrder(listbox);

  if (koreaOption.parentElement === firstOption.parentElement) {
    if (koreaOption !== firstOption) {
      koreaOption.parentElement.insertBefore(koreaOption, firstOption);
    }
    return;
  }

  const koreaGroup = koreaOption.closest('[role="group"]');
  const firstGroup = firstOption.closest('[role="group"]');
  if (!koreaGroup || !firstGroup) return;

  const firstInKoreaGroup = koreaGroup.querySelector('[role="option"]');
  if (firstInKoreaGroup && firstInKoreaGroup !== koreaOption) {
    koreaOption.parentElement.insertBefore(koreaOption, firstInKoreaGroup);
  }

  const koreaTopLevel = getTopLevelChild(koreaGroup, listbox);
  const firstTopLevel = getTopLevelChild(firstGroup, listbox);
  if (koreaTopLevel && firstTopLevel && koreaTopLevel !== firstTopLevel) {
    listbox.insertBefore(koreaTopLevel, firstTopLevel);
  }
}

function observeRoot(root) {
  if (observedRoots.has(root)) return;
  observedRoots.add(root);

  const target = root === document ? document.documentElement : root;
  new MutationObserver(scheduleScan).observe(target, {
    childList: true,
    subtree: true
  });
}

function scanRoot(root) {
  observeRoot(root);
  for (const select of root.querySelectorAll("select")) processSelect(select);
  for (const datalist of root.querySelectorAll("datalist")) processDatalist(datalist);
  for (const select of root.querySelectorAll(CUSTOM_SELECT_SELECTOR)) processCustomSelect(select);
  for (const listbox of root.querySelectorAll('[role="listbox"]')) processListbox(listbox);

  for (const element of root.querySelectorAll("*")) {
    if (element.shadowRoot) scanRoot(element.shadowRoot);
  }
}

function scan() {
  scanTimer = 0;
  scanRoot(document);
}

function scheduleScan() {
  if (scanTimer) return;
  scanTimer = window.setTimeout(scan, 50);
}

function applyState(nextState) {
  currentState = {
    enabled: nextState.enabled !== false,
    disabledSites: Array.isArray(nextState.disabledSites) ? nextState.disabledSites : []
  };
  scan();
}

chrome.storage.local.get(DEFAULT_STATE).then(applyState);
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local") return;
  const nextState = {
    enabled: changes.enabled?.newValue ?? currentState.enabled,
    disabledSites: changes.disabledSites?.newValue ?? currentState.disabledSites
  };
  applyState(nextState);
});

observeRoot(document);
