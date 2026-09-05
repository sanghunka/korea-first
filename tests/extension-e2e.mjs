import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, mkdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const extensionPath = projectRoot;
const outputDir = join(projectRoot, "test-results");
const profileDir = await mkdtemp(join(tmpdir(), "korea-first-playwright-"));

await mkdir(outputDir, { recursive: true });

const requestHandler = async (request, response) => {
  const pathname = new URL(request.url, "http://127.0.0.1").pathname;
  const fixture = pathname === "/" ? "tests/fixture.html" : pathname.slice(1);

  if (!["tests/fixture.html", "tests/frame-fixture.html"].includes(fixture)) {
    response.writeHead(404).end("Not found");
    return;
  }

  try {
    const body = await readFile(join(projectRoot, fixture));
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(body);
  } catch (error) {
    response.writeHead(500).end(String(error));
  }
};

const server = createServer(requestHandler);
const crossOriginServer = createServer(requestHandler);

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
await new Promise((resolve) => crossOriginServer.listen(0, "127.0.0.1", resolve));
const address = server.address();
const crossOriginAddress = crossOriginServer.address();
const baseUrl = `http://127.0.0.1:${address.port}`;
const crossOriginUrl = `http://127.0.0.1:${crossOriginAddress.port}`;

let context;

try {
  const browserPath = process.env.KOREA_FIRST_BROWSER_PATH;
  context = await chromium.launchPersistentContext(profileDir, {
    ...(browserPath ? { executablePath: browserPath } : { channel: "chromium" }),
    headless: process.env.KOREA_FIRST_HEADFUL !== "1",
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`
    ]
  });

  const page = context.pages()[0] || await context.newPage();
  const pageErrors = [];
  const executionContexts = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  const cdp = await context.newCDPSession(page);
  cdp.on("Runtime.executionContextCreated", ({ context: executionContext }) => {
    executionContexts.push(executionContext);
  });
  await cdp.send("Runtime.enable");

  await page.goto(baseUrl, { waitUntil: "networkidle" });

  await page.waitForFunction(() => {
    const select = document.querySelector("#clear-country");
    return select?.options[1]?.value === "KR";
  });

  const clearOrder = await page.locator("#clear-country option").evaluateAll(
    (options) => options.map((option) => option.value)
  );
  assert.deepEqual(clearOrder, ["", "KR", "US", "JP"]);

  const helper = page.locator("#uncertain-country + .korea-first-helper");
  await helper.waitFor();
  assert.equal(await helper.textContent(), "한국 선택");
  const helperLayout = await page.locator("#uncertain-country").evaluate((select) => {
    const button = select.nextElementSibling;
    const selectRect = select.getBoundingClientRect();
    const buttonRect = button.getBoundingClientRect();
    return {
      buttonHeight: buttonRect.height,
      buttonLeft: buttonRect.left,
      fontSize: getComputedStyle(button).fontSize,
      overlapsVertically:
        buttonRect.top < selectRect.bottom && buttonRect.bottom > selectRect.top,
      selectRight: selectRect.right
    };
  });
  assert.equal(helperLayout.buttonLeft >= helperLayout.selectRight + 5, true);
  assert.equal(helperLayout.overlapsVertically, true);
  assert.equal(helperLayout.buttonHeight, 28);
  assert.equal(helperLayout.fontSize, "13px");
  const helperStyleBeforeClick = await helper.evaluate((button) => {
    const rect = button.getBoundingClientRect();
    const style = getComputedStyle(button);
    return {
      boxShadow: style.boxShadow,
      fontFamily: style.fontFamily,
      fontSize: style.fontSize,
      fontWeight: style.fontWeight,
      height: rect.height,
      lineHeight: style.lineHeight,
      width: rect.width
    };
  });
  await page.locator("#uncertain-country").locator("..").screenshot({
    path: join(outputDir, "helper-button.png")
  });

  await page.waitForFunction(() =>
    document.querySelectorAll("#helper-theme-gallery .korea-first-helper").length === 4
  );
  const helperThemes = await page.locator("#helper-theme-gallery .theme-card").evaluateAll(
    (cards) => cards.map((card) => {
      const select = card.querySelector("select");
      const button = card.querySelector(".korea-first-helper");
      const selectRect = select.getBoundingClientRect();
      const buttonRect = button.getBoundingClientRect();
      const buttonStyle = getComputedStyle(button);
      return {
        background: buttonStyle.backgroundColor,
        buttonHeight: buttonRect.height,
        buttonLeft: buttonRect.left,
        color: buttonStyle.color,
        overlapsVertically:
          buttonRect.top < selectRect.bottom && buttonRect.bottom > selectRect.top,
        selectRight: selectRect.right,
        theme: card.className
      };
    })
  );
  assert.equal(helperThemes.every((theme) => theme.buttonHeight === 28), true);
  assert.equal(
    helperThemes.every((theme) =>
      theme.buttonLeft >= theme.selectRight + 5 && theme.overlapsVertically
    ),
    true
  );
  assert.deepEqual(
    helperThemes.map(({ background }) => background),
    ["rgb(255, 255, 255)", "rgb(31, 41, 55)", "rgb(31, 41, 55)", "rgb(255, 255, 255)"]
  );
  await page.locator("#helper-theme-gallery").screenshot({
    path: join(outputDir, "helper-themes.png")
  });

  await page.evaluate(() => {
    const select = document.querySelector("#uncertain-country");
    window.__koreaFirstEvents = [];
    select.addEventListener("input", () => window.__koreaFirstEvents.push("input"));
    select.addEventListener("change", () => window.__koreaFirstEvents.push("change"));
  });
  await helper.click();
  assert.equal(await page.locator("#uncertain-country").inputValue(), "KR");
  assert.deepEqual(await page.evaluate(() => window.__koreaFirstEvents), ["input", "change"]);
  assert.equal(await helper.textContent(), "한국 선택됨");
  assert.equal(await helper.isDisabled(), false);
  await page.waitForTimeout(150);
  const helperStyleAfterClick = await helper.evaluate((button) => {
    const rect = button.getBoundingClientRect();
    const style = getComputedStyle(button);
    return {
      boxShadow: style.boxShadow,
      fontFamily: style.fontFamily,
      fontSize: style.fontSize,
      fontWeight: style.fontWeight,
      height: rect.height,
      lineHeight: style.lineHeight,
      width: rect.width
    };
  });
  assert.deepEqual(
    {
      fontFamily: helperStyleAfterClick.fontFamily,
      fontSize: helperStyleAfterClick.fontSize,
      fontWeight: helperStyleAfterClick.fontWeight,
      height: helperStyleAfterClick.height,
      lineHeight: helperStyleAfterClick.lineHeight,
      width: helperStyleAfterClick.width
    },
    {
      fontFamily: helperStyleBeforeClick.fontFamily,
      fontSize: helperStyleBeforeClick.fontSize,
      fontWeight: helperStyleBeforeClick.fontWeight,
      height: helperStyleBeforeClick.height,
      lineHeight: helperStyleBeforeClick.lineHeight,
      width: helperStyleBeforeClick.width
    }
  );
  assert.equal(helperStyleAfterClick.boxShadow, helperStyleBeforeClick.boxShadow);
  await page.locator("#uncertain-country").locator("..").screenshot({
    path: join(outputDir, "helper-button-selected.png")
  });
  await page.locator("#uncertain-country").selectOption("US");
  assert.equal(await helper.textContent(), "한국 선택");
  assert.equal(await helper.isDisabled(), false);
  await helper.click();
  assert.equal(await page.locator("#uncertain-country").inputValue(), "KR");
  assert.equal(await helper.textContent(), "한국 선택됨");
  await page.waitForTimeout(150);
  assert.equal(await helper.count(), 1);
  assert.equal(await helper.textContent(), "한국 선택됨");

  const locationOrder = await page.locator("#event-location option").evaluateAll(
    (options) => options.map((option) => option.value)
  );
  assert.deepEqual(locationOrder, ["", "seoul", "tokyo", "london"]);
  assert.equal(await page.locator("#event-location + .korea-first-helper").count(), 0);

  const languageOrder = await page.locator("#preferred-language option").evaluateAll(
    (options) => options.map((option) => option.value)
  );
  assert.deepEqual(languageOrder, ["", "EN", "KR", "JA"]);
  assert.equal(await page.locator("#preferred-language + .korea-first-helper").count(), 0);

  assert.equal(await page.locator("#prefilled-country").inputValue(), "KR");
  assert.equal(await page.locator("#prefilled-country + .korea-first-helper").count(), 0);

  await page.waitForFunction(() => {
    const group = document.querySelector("#asia-group");
    return group?.querySelector("option")?.value === "KR";
  });
  assert.equal(
    await page.locator("#grouped-country option[value=KR]").evaluate(
      (option) => option.parentElement?.id
    ),
    "asia-group"
  );
  assert.equal(await page.locator("#grouped-country").inputValue(), "");

  assert.deepEqual(
    await page.locator("#multiple-country option").evaluateAll(
      (options) => options.map((option) => option.value)
    ),
    ["KR", "US", "JP", "CA"]
  );
  assert.deepEqual(
    await page.locator("#multiple-country option:checked").evaluateAll(
      (options) => options.map((option) => option.value)
    ),
    ["US", "JP"]
  );

  await page.waitForFunction(() => {
    const list = document.querySelector("#country-list");
    return list?.options[0]?.value === "South Korea";
  });
  assert.deepEqual(
    await page.locator("#country-list option").evaluateAll(
      (options) => options.map((option) => option.value)
    ),
    ["South Korea", "United States", "Japan"]
  );
  assert.equal(await page.locator("#country-suggestion").inputValue(), "Japan");
  assert.deepEqual(
    await page.locator("#city-list option").evaluateAll(
      (options) => options.map((option) => option.value)
    ),
    ["Seoul", "Tokyo", "London"]
  );

  await page.locator("#portal-country-control").click();
  await page.waitForFunction(() => {
    const listbox = document.querySelector("#portal-country-listbox");
    return listbox?.querySelector('[role="option"]')?.dataset.value === "KR";
  });
  assert.deepEqual(
    await page.locator("#portal-country-listbox [role=option]").evaluateAll(
      (options) => options.map((option) => option.dataset.value)
    ),
    ["KR", "US", "JP"]
  );
  assert.equal(
    await page.locator("#portal-country-listbox [aria-selected=true]").getAttribute("data-value"),
    "JP"
  );
  assert.deepEqual(
    await page.locator("#portal-language-listbox [role=option]").allTextContents(),
    ["English", "Korean", "Japanese"]
  );
  await page.waitForFunction(() => {
    const listbox = document.querySelector("#grouped-aria-country-listbox");
    return listbox?.firstElementChild?.id === "aria-asia-group" &&
      listbox.querySelector('[role="option"]')?.dataset.value === "KR";
  });
  assert.equal(
    await page.locator("#grouped-aria-country-listbox [data-value=KR]").evaluate(
      (option) => option.parentElement?.id
    ),
    "aria-asia-group"
  );

  await page.locator("#virtual-country-control").click();
  const virtualKorea = page.locator(
    "#virtual-country-listbox > .korea-first-aria-option"
  );
  await virtualKorea.waitFor();
  assert.equal(await virtualKorea.textContent(), "South Korea");
  await virtualKorea.click();
  await page.waitForFunction(() => window.__virtualCountrySelected === "KR");
  assert.equal(await page.locator("#virtual-country-control").inputValue(), "South Korea");

  await page.waitForFunction(() => {
    const picker = document.querySelector("#shadow-country-picker");
    const select = picker?.shadowRoot?.querySelector("#shadow-country");
    return select?.options[1]?.value === "KR";
  });
  assert.deepEqual(
    await page.locator("#shadow-country-picker").evaluate((picker) =>
      [...picker.shadowRoot.querySelector("#shadow-country").options].map(
        (option) => option.value
      )
    ),
    ["", "KR", "US", "JP"]
  );
  await page.waitForFunction(() => {
    const picker = document.querySelector("#slotted-country-picker");
    return picker?.children[1]?.getAttribute("value") === "KR";
  });
  assert.deepEqual(
    await page.locator("#slotted-country-picker > sl-option").evaluateAll(
      (options) => options.map((option) => option.getAttribute("value"))
    ),
    ["", "KR", "US", "JP"]
  );

  await page.evaluate((url) => {
    const iframe = document.createElement("iframe");
    iframe.id = "cross-origin-frame";
    iframe.title = "Cross-origin country picker";
    iframe.src = `${url}/tests/frame-fixture.html`;
    document.querySelector("#cross-origin-frame-mount").appendChild(iframe);
  }, crossOriginUrl);

  for (const frameSelector of ["#same-origin-frame", "#cross-origin-frame"]) {
    const options = page.frameLocator(frameSelector).locator("#frame-country option");
    await options.nth(1).filter({ hasText: "South Korea" }).waitFor({ state: "attached" });
    assert.deepEqual(
      await options.evaluateAll((items) => items.map((option) => option.value)),
      ["", "KR", "US", "JP"]
    );
  }

  await page.locator("#add-dynamic").click();
  await page.waitForFunction(() => {
    const select = document.querySelector("#dynamic-country");
    return select?.options[1]?.value === "KR";
  });
  const dynamicOrder = await page.locator("#dynamic-country option").evaluateAll(
    (options) => options.map((option) => option.value)
  );
  assert.deepEqual(dynamicOrder, ["", "KR", "US", "AU"]);

  const anonymousSelection = await page.evaluate(() => {
    const codes = `
      AF AX AL DZ AS AD AO AI AQ AG AR AM AW AU AT AZ BS BH BD BB BY BE BZ BJ BM
      BT BO BQ BA BW BV BR IO BN BG BF BI CV KH CM CA KY CF TD CL CN CX CC CO KM
      CG CD CK CR CI HR CU CW CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FK FO FJ
      FI FR GF PF TF GA GM GE DE GH GI GR GL GD GP GU GT GG GN GW GY HT HM VA HN
      HK HU IS IN ID IR IQ IE IM IL IT JM JP JE JO KZ KE KI KP KR KW KG LA LV LB
      LS LR LY LI LT LU MO MG MW MY MV ML MT MH MQ MR MU YT MX FM MD MC MN ME MS
      MA MZ MM NA NR NP NL NC NZ NI NE NG NU NF MK MP NO OM PK PW PS PA PG PY PE
      PH PN PL PT PR QA RE RO RU RW BL SH KN LC MF PM VC WS SM ST SA SN RS SC SL
      SG SX SK SI SB SO ZA GS SS ES LK SD SR SJ SE CH SY TW TJ TZ TH TL TG TK TO
      TT TN TR TM TC TV UG UA AE GB US UM UY UZ VU VE VN VG VI WF EH YE ZM ZW
    `.trim().split(/\s+/);
    const names = new Intl.DisplayNames(["en"], { type: "region" });
    const select = document.createElement("select");
    select.id = "anonymous-list";
    for (const [index, code] of codes.entries()) {
      const option = document.createElement("option");
      option.value = `value-${index}`;
      option.textContent = names.of(code);
      select.appendChild(option);
    }
    document.body.appendChild(select);
    return select.value;
  });
  await page.waitForFunction(() => {
    const select = document.querySelector("#anonymous-list");
    return select?.options[0]?.textContent === "South Korea";
  });
  assert.equal(await page.locator("#anonymous-list").inputValue(), anonymousSelection);

  await page.evaluate(() => {
    const label = document.createElement("label");
    label.htmlFor = "localized-country";
    label.textContent = "국가";
    const select = document.createElement("select");
    select.id = "localized-country";
    select.innerHTML = `
      <option value="">선택</option>
      <option value="USA">미국</option>
      <option value="KOR">남한 (+82)</option>
      <option value="JPN">일본</option>
    `;
    const spanishLabel = document.createElement("label");
    spanishLabel.htmlFor = "spanish-country";
    spanishLabel.textContent = "País";
    const spanishSelect = document.createElement("select");
    spanishSelect.id = "spanish-country";
    spanishSelect.name = "country";
    spanishSelect.autocomplete = "country";
    spanishSelect.innerHTML = `
      <option value="">Seleccione</option>
      <option value="USA">Estados Unidos</option>
      <option value="KOR">Corea de Sur (+82)</option>
      <option value="JPN">Japón</option>
    `;
    const standaloneLabel = document.createElement("label");
    standaloneLabel.htmlFor = "standalone-korea-country";
    standaloneLabel.textContent = "Country";
    const standaloneSelect = document.createElement("select");
    standaloneSelect.id = "standalone-korea-country";
    standaloneSelect.name = "country";
    standaloneSelect.innerHTML = `
      <option value="">Select</option>
      <option value="USA">United States</option>
      <option value="PRK">DPR Korea</option>
      <option value="KOR">Korea</option>
      <option value="JPN">Japan</option>
    `;
    document.body.append(
      label,
      select,
      spanishLabel,
      spanishSelect,
      standaloneLabel,
      standaloneSelect
    );

    const localizedNames = [
      ["en", "South Korea", "North Korea", "Country"],
      ["es", "Corea del Sur", "Corea del Norte", "País"],
      ["de", "Südkorea", "Nordkorea", "Land"],
      ["ja", "韓国", "北朝鮮", "国"],
      ["fr", "Corée du Sud", "Corée du Nord", "Pays"],
      ["pt", "Coreia do Sul", "Coreia do Norte", "País"],
      ["ru", "Республика Корея", "КНДР", "Страна"],
      ["it", "Corea del Sud", "Corea del Nord", "Paese"],
      ["nl", "Zuid-Korea", "Noord-Korea", "Land"],
      ["pl", "Korea Południowa", "Korea Północna", "Kraj"],
      ["zh-Hans", "韩国", "朝鲜", "国家"],
      ["zh-Hant", "南韓", "北韓", "國家"],
      ["ko", "대한민국", "북한", "국가"]
    ];
    for (const [index, [locale, koreaName, northKoreaName, countryTerm]] of localizedNames.entries()) {
      const localizedLabel = document.createElement("label");
      localizedLabel.htmlFor = `multilingual-country-${index}`;
      localizedLabel.textContent = countryTerm;
      const localizedSelect = document.createElement("select");
      localizedSelect.id = `multilingual-country-${index}`;
      localizedSelect.name = countryTerm;
      localizedSelect.dataset.locale = locale;
      localizedSelect.innerHTML = `
        <option value="">Select</option>
        <option value="USA">United States</option>
        <option value="PRK">${northKoreaName}</option>
        <option value="KOR">${koreaName}</option>
        <option value="JPN">Japan</option>
      `;
      document.body.append(localizedLabel, localizedSelect);
    }
  });
  await page.waitForFunction(() => {
    const select = document.querySelector("#localized-country");
    return select?.options[1]?.textContent.trim() === "남한 (+82)";
  });
  assert.deepEqual(
    await page.locator("#localized-country option").allTextContents(),
    ["선택", "남한 (+82)", "미국", "일본"]
  );
  assert.deepEqual(
    await page.locator("#spanish-country option").allTextContents(),
    ["Seleccione", "Corea de Sur (+82)", "Estados Unidos", "Japón"]
  );
  assert.deepEqual(
    await page.locator("#standalone-korea-country option").allTextContents(),
    ["Select", "Korea", "United States", "DPR Korea", "Japan"]
  );
  assert.deepEqual(
    await page.locator("select[data-locale]").evaluateAll((selects) =>
      selects.map((select) => ({
        locale: select.dataset.locale,
        order: [...select.options].map((option) => option.value)
      }))
    ),
    [
      "en", "es", "de", "ja", "fr", "pt", "ru",
      "it", "nl", "pl", "zh-Hans", "zh-Hant", "ko"
    ].map((locale) => ({ locale, order: ["", "KOR", "USA", "PRK", "JPN"] }))
  );

  const extensionOrigin = executionContexts.find(
    (executionContext) => executionContext.name === "Korea First"
  )?.origin;
  assert.match(extensionOrigin || "", /^chrome-extension:\/\/[a-z]+$/);

  const popup = await context.newPage();
  const popupErrors = [];
  popup.on("pageerror", (error) => popupErrors.push(error.message));
  await popup.goto(`${extensionOrigin}/popup.html`);
  const globalToggle = popup.locator("#global-enabled");
  const globalSlider = popup.locator(".setting-global .slider");
  await globalToggle.waitFor({ state: "attached" });
  assert.equal(await globalToggle.isChecked(), true);

  await globalSlider.click();
  await page.waitForFunction(() => {
    const select = document.querySelector("#clear-country");
    return select?.options[1]?.value === "US" &&
      document.querySelectorAll(".korea-first-helper").length === 0;
  });
  assert.deepEqual(
    await page.locator("#asia-group option").evaluateAll(
      (options) => options.map((option) => option.value)
    ),
    ["JP", "KR"]
  );
  assert.deepEqual(
    await page.locator("#country-list option").evaluateAll(
      (options) => options.map((option) => option.value)
    ),
    ["United States", "South Korea", "Japan"]
  );
  assert.deepEqual(
    await page.locator("#portal-country-listbox [role=option]").evaluateAll(
      (options) => options.map((option) => option.dataset.value)
    ),
    ["US", "KR", "JP"]
  );
  assert.equal(
    await page.locator("#grouped-aria-country-listbox > [role=group]").first().getAttribute("id"),
    "aria-americas-group"
  );
  assert.deepEqual(
    await page.locator("#aria-asia-group [role=option]").evaluateAll(
      (options) => options.map((option) => option.dataset.value)
    ),
    ["JP", "KR"]
  );
  assert.equal(await popup.locator("#global-status").textContent(), "꺼짐");

  await globalSlider.click();
  await page.waitForFunction(() => {
    const select = document.querySelector("#clear-country");
    return select?.options[1]?.value === "KR";
  });
  assert.equal(await popup.locator("#global-status").textContent(), "켜짐");

  await popup.evaluate((site) => chrome.storage.local.set({ disabledSites: [site] }), baseUrl);
  await page.waitForFunction(() => {
    const select = document.querySelector("#clear-country");
    return select?.options[1]?.value === "US";
  });
  await popup.evaluate(() => chrome.storage.local.set({ disabledSites: [] }));
  await page.waitForFunction(() => {
    const select = document.querySelector("#clear-country");
    return select?.options[1]?.value === "KR";
  });
  await popup.close();

  await page.screenshot({
    path: join(outputDir, "local-fixture.png"),
    fullPage: true
  });

  assert.deepEqual(pageErrors, []);
  assert.deepEqual(popupErrors, []);
  console.log(JSON.stringify({
    status: "passed",
    clearOrder,
    locationOrder,
    languageOrder,
    dynamicOrder,
    anonymousCountryList: "reordered-with-selection-preserved",
    koreanAlias: "decorated 남한 label matched by text",
    standaloneKoreaAlias: "exact Korea label matched without matching DPR Korea",
    multilingualAliases: "13 locale variants matched with localized North Korea excluded",
    settings: "global and per-site disable restore original order",
    screenshot: join(outputDir, "local-fixture.png")
  }, null, 2));
} finally {
  await context?.close();
  await new Promise((resolve) => server.close(resolve));
  await new Promise((resolve) => crossOriginServer.close(resolve));
  await rm(profileDir, { recursive: true, force: true });
}
