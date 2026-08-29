import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const browserPath = process.env.KOREA_FIRST_BROWSER_PATH;
const outputDir = join(projectRoot, "test-results", "architectures");
const profileDir = await mkdtemp(join(tmpdir(), "korea-first-live-"));

if (!browserPath) {
  throw new Error("KOREA_FIRST_BROWSER_PATH is required. Run this audit through the CFT wrapper.");
}

await mkdir(outputDir, { recursive: true });

const report = [];
let context;

async function runCase(name, url, test) {
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  try {
    const response = await page.goto(url, {
      waitUntil: "domcontentloaded",
      timeout: 30_000
    });
    await test(page);
    const screenshot = join(
      outputDir,
      `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`
    );
    await page.screenshot({ path: screenshot, fullPage: true });
    report.push({ name, url, status: "passed", httpStatus: response?.status(), pageErrors, screenshot });
  } catch (error) {
    report.push({ name, url, status: "failed", error: String(error), pageErrors });
  } finally {
    await page.close();
  }
}

async function testInjectedDatalist(page) {
  await page.evaluate(() => {
    const container = document.createElement("div");
    container.innerHTML = `
      <label for="korea-first-live-datalist-input">Country</label>
      <input id="korea-first-live-datalist-input" name="country" list="korea-first-live-datalist" value="Japan">
      <datalist id="korea-first-live-datalist">
        <option value="United States"></option>
        <option value="South Korea"></option>
        <option value="Japan"></option>
      </datalist>`;
    document.body.prepend(container);
  });
  await page.waitForFunction(() =>
    document.querySelector("#korea-first-live-datalist")?.options[0]?.value === "South Korea"
  );
  assert.equal(
    await page.locator("#korea-first-live-datalist-input").inputValue(),
    "Japan"
  );
}

async function waitForCustomOptionOrder(page, selector) {
  await page.waitForFunction((optionSelector) => {
    const values = [...document.querySelectorAll(optionSelector)].map(
      (option) => option.getAttribute("value")
    );
    return JSON.stringify(values) === JSON.stringify(["KR", "US", "JP"]);
  }, selector);
}

try {
  context = await chromium.launchPersistentContext(profileDir, {
    executablePath: browserPath,
    headless: true,
    viewport: { width: 1440, height: 900 },
    args: [
      `--disable-extensions-except=${projectRoot}`,
      `--load-extension=${projectRoot}`
    ]
  });

  await runCase(
    "MUI country autocomplete",
    "https://mui.com/material-ui/react-autocomplete/",
    async (page) => {
      const control = page.locator("#country-select-demo");
      await control.waitFor();
      const valueBefore = await control.inputValue();
      await control.click();

      const listbox = page.locator("#country-select-demo-listbox");
      await listbox.waitFor();
      await page.waitForFunction(() => {
        const first = document.querySelector(
          '#country-select-demo-listbox [role="option"]'
        );
        return /Korea, Republic of.*\(KR\)/i.test(first?.textContent || "");
      });

      const firstOption = await listbox.locator('[role="option"]').first().textContent();
      assert.match(firstOption || "", /Korea, Republic of.*\(KR\)/i);
      assert.equal(await control.inputValue(), valueBefore);
    }
  );

  await runCase(
    "React Select async negative control",
    "https://react-select.com/async",
    async (page) => {
      const control = page.locator('input[role="combobox"]').nth(1);
      await control.waitFor();
      await control.fill("a");
      const listbox = page.locator('[role="listbox"]').first();
      await listbox.waitFor();
      await page.waitForFunction(() =>
        document.querySelectorAll('[role="listbox"] [role="option"]').length > 0
      );
      assert.equal(await page.locator(".korea-first-aria-option").count(), 0);
    }
  );

  await runCase(
    "Material Web slotted country options",
    "https://material-web.dev/components/select/",
    async (page) => {
      await page.evaluate(async () => {
        await customElements.whenDefined("md-outlined-select");
        const select = document.createElement("md-outlined-select");
        select.id = "korea-first-live-shadow";
        select.setAttribute("label", "Country");
        select.setAttribute("name", "country");
        select.innerHTML = `
          <md-select-option value="US"><div slot="headline">United States</div></md-select-option>
          <md-select-option value="KR"><div slot="headline">South Korea</div></md-select-option>
          <md-select-option value="JP"><div slot="headline">Japan</div></md-select-option>`;
        document.body.prepend(select);
      });
      await waitForCustomOptionOrder(
        page,
        "#korea-first-live-shadow > md-select-option"
      );
      assert.deepEqual(
        await page.locator("#korea-first-live-shadow > md-select-option").evaluateAll(
          (options) => options.map((option) => option.getAttribute("value"))
        ),
        ["KR", "US", "JP"]
      );
      assert.equal(
        await page.locator("#korea-first-live-shadow").evaluate((select) =>
          Boolean(select.shadowRoot?.querySelector('[role="listbox"]'))
        ),
        true
      );
    }
  );

  await runCase(
    "Shoelace slotted country options",
    "https://shoelace.style/components/select",
    async (page) => {
      await page.evaluate(async () => {
        await customElements.whenDefined("sl-select");
        const select = document.createElement("sl-select");
        select.id = "korea-first-live-shadow";
        select.setAttribute("label", "Country");
        select.setAttribute("name", "country");
        select.innerHTML = `
          <sl-option value="US">United States</sl-option>
          <sl-option value="KR">South Korea</sl-option>
          <sl-option value="JP">Japan</sl-option>`;
        document.body.prepend(select);
      });
      await waitForCustomOptionOrder(
        page,
        "#korea-first-live-shadow > sl-option"
      );
      assert.deepEqual(
        await page.locator("#korea-first-live-shadow > sl-option").evaluateAll(
          (options) => options.map((option) => option.getAttribute("value"))
        ),
        ["KR", "US", "JP"]
      );
      assert.equal(
        await page.locator("#korea-first-live-shadow").evaluate((select) => Boolean(select.shadowRoot)),
        true
      );
    }
  );

  await runCase(
    "Spectrum Web Components country options",
    "https://opensource.adobe.com/spectrum-web-components/components/combobox/",
    async (page) => {
      await page.evaluate(async () => {
        await customElements.whenDefined("sp-combobox");
        const select = document.createElement("sp-combobox");
        select.id = "korea-first-live-shadow";
        select.setAttribute("label", "Country");
        select.setAttribute("name", "country");
        select.innerHTML = `
          <sp-menu-item value="US">United States</sp-menu-item>
          <sp-menu-item value="KR">South Korea</sp-menu-item>
          <sp-menu-item value="JP">Japan</sp-menu-item>`;
        document.body.prepend(select);
      });
      await waitForCustomOptionOrder(
        page,
        "#korea-first-live-shadow > sp-menu-item"
      );
      assert.deepEqual(
        await page.locator("#korea-first-live-shadow > sp-menu-item").evaluateAll(
          (options) => options.map((option) => option.getAttribute("value"))
        ),
        ["KR", "US", "JP"]
      );
      assert.equal(
        await page.locator("#korea-first-live-shadow").evaluate((select) => Boolean(select.shadowRoot)),
        true
      );
    }
  );

  await runCase(
    "MDN datalist country fixture",
    "https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/datalist",
    testInjectedDatalist
  );

  await runCase(
    "MDN input list country fixture",
    "https://developer.mozilla.org/en-US/docs/Web/API/HTMLInputElement/list",
    testInjectedDatalist
  );

  await runCase(
    "WHATWG datalist country fixture",
    "https://html.spec.whatwg.org/multipage/form-elements.html#the-datalist-element",
    testInjectedDatalist
  );

  const reportPath = join(outputDir, "report.json");
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);

  const failures = report.filter((entry) => entry.status === "failed");
  console.log(JSON.stringify({ reportPath, report }, null, 2));
  assert.deepEqual(failures, []);
} finally {
  await context?.close();
  await rm(profileDir, { recursive: true, force: true });
}
