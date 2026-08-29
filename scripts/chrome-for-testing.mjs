#!/usr/bin/env node

import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  Browser,
  BrowserTag,
  detectBrowserPlatform,
  install,
  resolveBuildId
} from "@puppeteer/browsers";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const cacheDir = join(projectRoot, "node_modules", ".cache", "chrome-for-testing");
const profileDir = join(projectRoot, "node_modules", ".cache", "korea-first-cft-profile");
const command = process.argv[2] || "launch";

async function ensureChromeForTesting() {
  const platform = detectBrowserPlatform();
  if (!platform) throw new Error("Unsupported platform for Chrome for Testing");

  await mkdir(cacheDir, { recursive: true });
  const buildId = await resolveBuildId(Browser.CHROME, platform, BrowserTag.STABLE);
  const installed = await install({
    browser: Browser.CHROME,
    buildId,
    buildIdAlias: "stable",
    cacheDir,
    platform,
    downloadProgressCallback: "default"
  });

  return { buildId, executablePath: installed.executablePath };
}

const browser = await ensureChromeForTesting();

if (command === "install") {
  console.log(JSON.stringify({ status: "installed", ...browser }, null, 2));
} else if (command === "verify") {
  process.env.KOREA_FIRST_BROWSER_PATH = browser.executablePath;
  await import(pathToFileURL(join(projectRoot, "tests", "extension-e2e.mjs")));
} else if (command === "audit") {
  process.env.KOREA_FIRST_BROWSER_PATH = browser.executablePath;
  await import(pathToFileURL(join(projectRoot, "tests", "live-architecture-audit.mjs")));
} else if (command === "sites") {
  process.env.KOREA_FIRST_BROWSER_PATH = browser.executablePath;
  await import(pathToFileURL(join(projectRoot, "tests", "site-audit.mjs")));
} else if (command === "launch") {
  await mkdir(profileDir, { recursive: true });
  const child = spawn(browser.executablePath, [
    `--user-data-dir=${profileDir}`,
    `--load-extension=${projectRoot}`,
    "--no-first-run",
    "--no-default-browser-check",
    "chrome://extensions/"
  ], {
    detached: true,
    stdio: "ignore"
  });
  child.unref();
  console.log(JSON.stringify({
    status: "launched",
    buildId: browser.buildId,
    executablePath: browser.executablePath,
    profileDir,
    extensionPath: projectRoot,
    pid: child.pid
  }, null, 2));
} else {
  throw new Error(`Unknown command: ${command}. Use install, verify, audit, sites, or launch.`);
}
