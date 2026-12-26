import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium, type Page } from "@playwright/test";

const BASE = process.env.MERIDIAN_URL ?? "http://127.0.0.1:4173";
const ROOT = resolve(import.meta.dir, "..");
const PAN_MS = 3000;

const SCENARIOS = [
  { name: "country-mercator", path: "/?v=1&c=5.2,8.6,39.6&l=pop:85,eq" },
  { name: "addis-r8-pitched", path: "/?v=1&c=10.2,9.02,38.75,0,45&l=pop:85,eq" },
  { name: "globe", path: "/?v=1&c=2.5,8.6,39.6&p=globe&l=pop:85,eq" },
  { name: "country-basemap-only", path: "/?v=1&c=5.2,8.6,39.6&l=" },
  { name: "addis-basemap-only", path: "/?v=1&c=10.2,9.02,38.75,0,45&l=" },
] as const;

interface Result {
  scenario: string;
  firstIdleMs: number;
  panFps: number;
  jsHeapMb: number;
  requests: number;
  transferKb: number;
  tileLatencyP50Ms: number;
  tileLatencyP95Ms: number;
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] ?? 0;
}

async function measurePan(page: Page): Promise<number> {
  const box = await page.getByRole("application", { name: "Map" }).boundingBox();
  if (!box) throw new Error("map has no box");
  const counting = page.evaluate(
    (duration) =>
      new Promise<number>((done) => {
        let frames = 0;
        const start = performance.now();
        const tick = (now: number) => {
          frames++;
          if (now - start < duration) requestAnimationFrame(tick);
          else done((frames * 1000) / (now - start));
        };
        requestAnimationFrame(tick);
      }),
    PAN_MS,
  );
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const started = Date.now();
  while (Date.now() - started < PAN_MS) {
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx - 200, cy - 80, { steps: 20 });
    await page.mouse.up();
  }
  return counting;
}

async function runScenario(page: Page, scenario: (typeof SCENARIOS)[number]): Promise<Result> {
  await page.goto(`${BASE}${scenario.path}`);
  await page.waitForFunction(
    () => performance.getEntriesByName("meridian:first-idle").length > 0,
    null,
    {
      timeout: 60_000,
    },
  );
  const loading = await page.evaluate(() => {
    const idle = performance.getEntriesByName("meridian:first-idle")[0]?.startTime ?? 0;
    const resources = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
    const tiles = resources.filter((entry) => /\.pmtiles|\/population\/|\.pbf/.test(entry.name));
    return {
      idle,
      requests: resources.length,
      transfer: resources.reduce((sum, entry) => sum + entry.transferSize, 0),
      tileDurations: tiles.map((entry) => entry.duration),
    };
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  const panFps = await measurePan(page);
  const { metrics } = await cdp.send("Performance.getMetrics");
  const heap = metrics.find((metric) => metric.name === "JSHeapUsedSize")?.value ?? 0;
  return {
    scenario: scenario.name,
    firstIdleMs: Math.round(loading.idle),
    panFps: Math.round(panFps * 10) / 10,
    jsHeapMb: Math.round(heap / 1e5) / 10,
    requests: loading.requests,
    transferKb: Math.round(loading.transfer / 1024),
    tileLatencyP50Ms: Math.round(percentile(loading.tileDurations, 50)),
    tileLatencyP95Ms: Math.round(percentile(loading.tileDurations, 95)),
  };
}

async function main(): Promise<void> {
  const browser = await chromium.launch({ args: ["--use-angle=gl", "--ignore-gpu-blocklist"] });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const probe = await context.newPage();
    await probe.goto(BASE);
    const renderer = await probe.evaluate(() => {
      const gl = document.createElement("canvas").getContext("webgl2");
      const info = gl?.getExtension("WEBGL_debug_renderer_info");
      return info && gl ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "unknown";
    });
    await probe.close();
    const results: Result[] = [];
    for (const scenario of SCENARIOS) {
      const page = await context.newPage();
      results.push(await runScenario(page, scenario));
      await page.close();
    }
    const commit = (await Bun.$`git -C ${ROOT} rev-parse --short HEAD`.text()).trim();
    const output = { commit, renderer, viewport: "1440x900", results };
    await mkdir(join(ROOT, "benchmarks/results"), { recursive: true });
    await Bun.write(
      join(ROOT, `benchmarks/results/${commit}.json`),
      `${JSON.stringify(output, null, 2)}\n`,
    );
    console.log(JSON.stringify(output, null, 2));
  } finally {
    await browser.close();
  }
}

await main();
