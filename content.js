const DEFAULT_STATE = Object.freeze({
  enabled: true,
  disabledSites: []
});

const HELPER_CLASS = "korea-first-helper";
const KOREA_ALIASES = new Set([
  "south korea",
  "korea south",
  "republic korea",
  "republic of korea",
  "korea republic",
  "korea republic of",
  "korea the republic of",
  "korea the republic",
  "korea south korea",
  "대한민국",
  "한국"
]);

const COUNTRY_TERMS = /\b(country|territory|nation|nationality)\b|국가|국적|영토/i;
const COUNTRY_ATTRIBUTE_TERMS = /country|territory|nation|nationality/i;
const NON_COUNTRY_TERMS = /\b(city|state|province|region|location|venue|language|currency|timezone|role|industry|job|occupation)\b|도시|지역|언어|통화|직업/i;

const ISO_REGION_CODES = `
AF AX AL DZ AS AD AO AI AQ AG AR AM AW AU AT AZ BS BH BD BB BY BE BZ BJ BM BT BO BQ BA BW BV BR IO BN BG BF BI CV KH CM CA KY CF TD CL CN CX CC CO KM CG CD CK CR CI HR CU CW CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FK FO FJ FI FR GF PF TF GA GM GE DE GH GI GR GL GD GP GU GT GG GN GW GY HT HM VA HN HK HU IS IN ID IR IQ IE IM IL IT JM JP JE JO KZ KE KI KP KR KW KG LA LV LB LS LR LY LI LT LU MO MG MW MY MV ML MT MH MQ MR MU YT MX FM MD MC MN ME MS MA MZ MM NA NR NP NL NC NZ NI NE NG NU NF MK MP NO OM PK PW PS PA PG PY PE PH PN PL PT PR QA RE RO RU RW BL SH KN LC MF PM VC WS SM ST SA SN RS SC SL SG SX SK SI SB SO ZA GS SS ES LK SD SR SJ SE CH SY TW TJ TZ TH TL TG TK TO TT TN TR TM TC TV UG UA AE GB US UM UY UZ VU VE VN VG VI WF EH YE ZM ZW
`.trim().split(/\s+/);

const originalOrders = new WeakMap();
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
    .replace(/[^a-z0-9가-힣]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function makeCountryNameSet() {
  const names = new Set(KOREA_ALIASES);

  try {
    for (const locale of ["en", "ko"]) {
      const displayNames = new Intl.DisplayNames([locale], { type: "region" });
      for (const code of ISO_REGION_CODES) {
        const name = displayNames.of(code);
        if (name) names.add(normalize(name));
      }
    }
  } catch {
    // The alias set and metadata signals still provide a useful fallback.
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

function getLabelText(select) {
  const parts = [];

  if (select.id) {
    for (const label of document.querySelectorAll("label[for]")) {
      if (label.htmlFor === select.id) parts.push(label.textContent);
    }
  }

  const closestLabel = select.closest("label");
  if (closestLabel) parts.push(closestLabel.textContent);

  for (const id of String(select.getAttribute("aria-labelledby") || "").split(/\s+/)) {
    if (id) parts.push(document.getElementById(id)?.textContent || "");
  }

  return normalize(parts.join(" "));
}

function getMetadataText(select) {
  return normalize([
    select.name,
    select.id,
    select.getAttribute("aria-label"),
    select.getAttribute("autocomplete"),
    select.className
  ].join(" "));
}

function getOptionCountryStats(select) {
  const options = [...select.options].filter((option) => !isPlaceholder(option));
  let namedCountries = 0;
  let codedCountries = 0;

  for (const option of options) {
    const text = normalize(option.textContent);
    const value = String(option.value || "").trim().toUpperCase();
    if (COUNTRY_NAMES.has(text)) namedCountries += 1;
    if (ISO_CODE_SET.has(value)) codedCountries += 1;
  }

  return {
    optionCount: options.length,
    namedCountries,
    codedCountries,
    namedRatio: options.length ? namedCountries / options.length : 0,
    codedRatio: options.length ? codedCountries / options.length : 0
  };
}

function detectCountrySelect(select) {
  const labelText = getLabelText(select);
  const metadataText = getMetadataText(select);
  const stats = getOptionCountryStats(select);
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
  const candidates = [...select.options].filter((option) => {
    const text = normalize(option.textContent);
    const value = String(option.value || "").trim().toUpperCase();
    return value === "KR" || KOREA_ALIASES.has(text);
  });

  const priority = (option) => {
    const text = normalize(option.textContent);
    if (text === "south korea") return 0;
    if (text === "republic of korea") return 1;
    if (text === "korea republic") return 2;
    if (text === "korea republic of") return 3;
    if (String(option.value || "").trim().toUpperCase() === "KR") return 4;
    return 5;
  };

  return candidates.sort((a, b) => priority(a) - priority(b))[0] || null;
}

function rememberOriginalOrder(select) {
  if (!originalOrders.has(select)) originalOrders.set(select, [...select.options]);
}

function moveKoreaToTop(select, koreaOption) {
  rememberOriginalOrder(select);
  const selectedValue = select.value;
  const placeholder = [...select.options].find(isPlaceholder);
  const reference = placeholder ? placeholder.nextElementSibling : select.firstElementChild;

  if (reference !== koreaOption) select.insertBefore(koreaOption, reference);
  select.value = selectedValue;
}

function restoreOriginalOrder(select) {
  const original = originalOrders.get(select);
  if (!original) return;

  const currentOptions = [...select.options];
  const selectedValue = select.value;

  for (const option of original) {
    if (option.parentElement === select) select.appendChild(option);
  }

  for (const option of currentOptions) {
    if (!original.includes(option) && option.parentElement === select) select.appendChild(option);
  }

  select.value = selectedValue;
}

function getHelperButton(select) {
  const candidate = select.nextElementSibling;
  return candidate?.classList.contains(HELPER_CLASS) ? candidate : null;
}

function removeHelperButton(select) {
  getHelperButton(select)?.remove();
}

function addHelperButton(select, koreaOption) {
  if (getHelperButton(select)) return;

  const button = document.createElement("button");
  button.type = "button";
  button.className = HELPER_CLASS;
  button.textContent = "한국 선택";
  button.setAttribute("aria-label", "한국을 선택");
  button.style.cssText = [
    "margin-inline-start: 0.5rem",
    "padding: 0.25rem 0.5rem",
    "border: 1px solid currentColor",
    "border-radius: 0.25rem",
    "background: transparent",
    "color: inherit",
    "font: inherit",
    "cursor: pointer",
    "white-space: nowrap"
  ].join(";");

  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (!select.isConnected || !koreaOption.isConnected) return;

    select.value = koreaOption.value;
    select.dispatchEvent(new Event("input", { bubbles: true }));
    select.dispatchEvent(new Event("change", { bubbles: true }));
    button.dataset.completed = "true";
    button.textContent = "한국 선택 완료";
    button.disabled = true;
    button.style.cursor = "default";
  });

  select.after(button);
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
    const completedForKorea =
      helper?.dataset.completed === "true" && select.value === koreaOption.value;
    if (!completedForKorea) removeHelperButton(select);
    return;
  }

  addHelperButton(select, koreaOption);
}

function scan() {
  scanTimer = 0;
  for (const select of document.querySelectorAll("select")) processSelect(select);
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

new MutationObserver(scheduleScan).observe(document.documentElement, {
  childList: true,
  subtree: true
});
