import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const outputDir = join(projectRoot, "test-results", "sites");
const profileDir = await mkdtemp(join(tmpdir(), "korea-first-sites-"));
const navigationTimeout = Number(process.env.SITE_TIMEOUT_MS || 25_000);
const browserPath = process.env.KOREA_FIRST_BROWSER_PATH;

const sites = [
  {
    name: "Expand Testing dropdown",
    url: "https://practice.expandtesting.com/dropdown"
  },
  {
    name: "GlobalSQA country dropdown",
    url: "https://www.globalsqa.com/demo-site/select-dropdown-menu/"
  },
  {
    name: "GeoDataSource Korean country-region demo",
    url: "https://www.geodatasource.com/software/country-region-dropdown-menu-demo-ko"
  },
  {
    name: "Proleed practice form",
    url: "https://proleed.academy/exercises/selenium/automation-practice-form-with-radio-button-check-boxes-and-drop-down.php"
  },
  {
    name: "QA Automation Labs dropdown demo",
    url: "https://qaautomationlabs.com/testing/dropdown.php"
  },
  {
    name: "OrangeHRM free-trial form",
    url: "https://www.orangehrm.com/en/30-day-free-trial"
  },
  {
    name: "Selenium web form negative control",
    url: "https://www.selenium.dev/selenium/web/web-form.html"
  },
  {
    name: "Test Pages basic form negative control",
    url: "https://testpages.herokuapp.com/styled/basic-html-form-test.html"
  }
];

await mkdir(outputDir, { recursive: true });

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

const koreaAliases = new Set([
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

function isKoreaOption(option) {
  return String(option.value || "").trim().toUpperCase() === "KR" ||
    koreaAliases.has(normalize(option.text));
}

function isPlaceholder(option) {
  if (!option || !String(option.value || "").trim()) return true;
  return /^(select|choose|please select|선택)/i.test(normalize(option.text));
}

async function inspectPage(page) {
  const frames = [];

  for (const [frameIndex, frame] of page.frames().entries()) {
    try {
      const selects = await frame.evaluate(() => [...document.querySelectorAll("select")].map(
        (select, selectIndex) => ({
          selectIndex,
          id: select.id,
          name: select.name,
          className: typeof select.className === "string" ? select.className : "",
          ariaLabel: select.getAttribute("aria-label"),
          autocomplete: select.getAttribute("autocomplete"),
          labels: [...(select.labels || [])].map((label) => label.textContent.trim()),
          selectedValue: select.value,
          visible: Boolean(select.getClientRects().length),
          helper: select.nextElementSibling?.classList.contains("korea-first-helper")
            ? {
                text: select.nextElementSibling.textContent.trim(),
                disabled: select.nextElementSibling.disabled,
                visible: Boolean(select.nextElementSibling.getClientRects().length)
              }
            : null,
          options: [...select.options].map((option) => ({
            text: option.textContent.trim(),
            value: option.value,
            selected: option.selected
          }))
        })
      ));
      if (selects.length) frames.push({ frameIndex, url: frame.url(), selects });
    } catch (error) {
      frames.push({ frameIndex, url: frame.url(), error: String(error), selects: [] });
    }
  }

  return frames;
}

async function visit(context, site, mode) {
  const page = await context.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });

  try {
    const response = await page.goto(site.url, {
      waitUntil: "domcontentloaded",
      timeout: navigationTimeout
    });
    await page.waitForTimeout(5000);
    const frames = await inspectPage(page);
    const screenshotPath = join(
      outputDir,
      `${site.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${mode}.png`
    );
    await page.screenshot({ path: screenshotPath, fullPage: true });

    return {
      status: response?.status() ?? null,
      finalUrl: page.url(),
      title: await page.title(),
      frames,
      pageErrors,
      consoleErrors,
      screenshotPath
    };
  } catch (error) {
    return {
      error: String(error),
      finalUrl: page.url(),
      pageErrors,
      consoleErrors
    };
  } finally {
    await page.close();
  }
}

function flattenFrames(frames = []) {
  return frames.flatMap((frame) => frame.selects.map((select) => ({
    ...select,
    frameIndex: frame.frameIndex,
    frameUrl: frame.url,
    key: `${frame.frameIndex}:${select.id || select.name || select.selectIndex}`
  })));
}

function summarizeSite(site, baseline, extension) {
  const before = flattenFrames(baseline.frames);
  const after = flattenFrames(extension.frames);
  const results = [];

  if ((baseline.status || 0) >= 400 || (extension.status || 0) >= 400) {
    return {
      name: site.name,
      url: site.url,
      baselineStatus: baseline.status,
      extensionStatus: extension.status,
      nativeSelectCount: 0,
      koreaSelectCount: 0,
      results: [],
      errors: {
        baseline: baseline.error || `HTTP ${baseline.status}`,
        extension: extension.error || `HTTP ${extension.status}`
      },
      screenshots: {
        baseline: baseline.screenshotPath || null,
        extension: extension.screenshotPath || null
      }
    };
  }

  for (const original of before) {
    const current = after.find((candidate) => candidate.key === original.key);
    const koreaBefore = original.options.findIndex(isKoreaOption);

    if (!current) {
      results.push({ key: original.key, outcome: "not-comparable", reason: "select missing after reload" });
      continue;
    }

    const koreaAfter = current.options.findIndex(isKoreaOption);
    const placeholderIndex = original.options.findIndex(isPlaceholder);
    const targetIndex = placeholderIndex >= 0 ? placeholderIndex + 1 : 0;
    const orderChanged = JSON.stringify(original.options.map(({ text, value }) => ({ text, value }))) !==
      JSON.stringify(current.options.map(({ text, value }) => ({ text, value })));

    if (original.selectedValue !== current.selectedValue) {
      results.push({
        key: original.key,
        outcome: "fail-selection-changed",
        before: original.selectedValue,
        after: current.selectedValue
      });
      continue;
    }

    if (koreaBefore < 0) {
      results.push({
        key: original.key,
        outcome: orderChanged ? "fail-non-korea-order-changed" : "pass-untouched",
        labels: original.labels,
        id: original.id,
        name: original.name
      });
      continue;
    }

    let outcome = "missed-country-select";
    if (koreaAfter === targetIndex) outcome = "pass-auto-reordered";
    else if (current.helper) outcome = "pass-helper-shown";
    else if (original.selectedValue) outcome = "unchanged-preselected";

    results.push({
      key: original.key,
      outcome,
      labels: original.labels,
      id: original.id,
      name: original.name,
      optionCount: original.options.length,
      koreaBefore,
      koreaAfter,
      targetIndex,
      helper: current.helper
    });
  }

  return {
    name: site.name,
    url: site.url,
    baselineStatus: baseline.status,
    extensionStatus: extension.status,
    nativeSelectCount: before.length,
    koreaSelectCount: before.filter((select) => select.options.some(isKoreaOption)).length,
    results,
    errors: {
      baseline: baseline.error || null,
      extension: extension.error || null
    },
    screenshots: {
      baseline: baseline.screenshotPath || null,
      extension: extension.screenshotPath || null
    }
  };
}

let baselineBrowser;
let extensionContext;

try {
  baselineBrowser = await chromium.launch({
    ...(browserPath ? { executablePath: browserPath } : { channel: "chromium" }),
    headless: true
  });
  const baselineContext = await baselineBrowser.newContext({ viewport: { width: 1440, height: 900 } });
  extensionContext = await chromium.launchPersistentContext(profileDir, {
    ...(browserPath ? { executablePath: browserPath } : { channel: "chromium" }),
    headless: true,
    viewport: { width: 1440, height: 900 },
    args: [
      `--disable-extensions-except=${projectRoot}`,
      `--load-extension=${projectRoot}`
    ]
  });

  const report = [];
  for (const site of sites) {
    const baseline = await visit(baselineContext, site, "baseline");
    const extension = await visit(extensionContext, site, "extension");
    report.push(summarizeSite(site, baseline, extension));
    console.log(`${site.name}: ${report.at(-1).results.map((result) => result.outcome).join(", ") || "no native selects"}`);
  }

  const reportPath = join(outputDir, "report.json");
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify({ reportPath, sites: report.length }, null, 2));
} finally {
  await extensionContext?.close();
  await baselineBrowser?.close();
  await rm(profileDir, { recursive: true, force: true });
}
