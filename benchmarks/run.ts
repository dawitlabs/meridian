import { mkdir } from "node:fs/promises";
import { availableParallelism, loadavg } from "node:os";
import { join, resolve } from "node:path";
import { type BrowserContext, chromium, type Page } from "@playwright/test";

const BASE = process.env.MERIDIAN_URL ?? "http://127.0.0.1:4173";
const ROOT = resolve(import.meta.dir, "..");
const REPETITIONS = Number(process.env.MERIDIAN_REPETITIONS ?? 5);
const PAN_MS = 3000;

const SCENARIOS = [
  { name: "country-mercator", path: "/?v=1&c=5.2,8.6,39.6&l=pop:85,eq" },
  { name: "addis-r8-pitched", path: "/?v=1&c=10.2,9.02,38.75,0,45&l=pop:85,eq" },
  { name: "globe", path: "/?v=1&c=2.5,8.6,39.6&p=globe&l=pop:85,eq" },
  { name: "country-basemap-only", path: "/?v=1&c=5.2,8.6,39.6&l=" },
  { name: "addis-basemap-only", path: "/?v=1&c=10.2,9.02,38.75,0,45&l=" },
] as const;

interface Sample {
  firstIdleMs: number;
  panFps: number;
  mainThreadBusy: number;
  jsHeapMb: number;
  requests: number;
  loadAverage: number;
}

function stats(values: number[]): { median: number; min: number; max: number } {
  const sorted = [...values].sort((a, b) => a - b);
  const round = (value: number) => Math.round(value * 10) / 10;
  return {
    median: round(sorted[Math.floor(sorted.length / 2)] ?? 0),
    min: round(sorted[0] ?? 0),
    max: round(sorted.at(-1) ?? 0),
  };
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

async function sample(context: BrowserContext, path: string): Promise<Sample> {
  const page = await context.newPage();
  try {
    const loadAverage = loadavg()[0] ?? 0;
    await page.goto(`${BASE}${path}`);
    await page.waitForFunction(
      () => performance.getEntriesByName("meridian:first-idle").length > 0,
      null,
      { timeout: 60_000 },
    );
    const loading = await page.evaluate(() => ({
      idle: performance.getEntriesByName("meridian:first-idle")[0]?.startTime ?? 0,
      requests: performance.getEntriesByType("resource").length,
    }));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Performance.enable");
    const metric = async (name: string) =>
      (await cdp.send("Performance.getMetrics")).metrics.find((entry) => entry.name === name)
        ?.value ?? 0;
    const busyBefore = await metric("TaskDuration");
    const panFps = await measurePan(page);
    const busy = ((await metric("TaskDuration")) - busyBefore) / (PAN_MS / 1000);
    return {
      firstIdleMs: Math.round(loading.idle),
      panFps,
      mainThreadBusy: Math.min(1, busy),
      jsHeapMb: (await metric("JSHeapUsedSize")) / 1e6,
      requests: loading.requests,
      loadAverage,
    };
  } finally {
    await page.close();
  }
}

// A low frame rate with an idle main thread means the GPU is the limit; a busy main thread
// means JavaScript is; a load average above the core count means other processes interfered.
function classify(fps: number, busy: number, load: number, cores: number): string {
  if (load > cores * 1.5) return "contended";
  if (fps >= 50) return "within-budget";
  return busy < 0.5 ? "gpu-bound" : "cpu-bound";
}

async function main(): Promise<void> {
  const browser = await chromium.launch({ args: ["--use-angle=gl", "--ignore-gpu-blocklist"] });
  const cores = availableParallelism();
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
    const results = [];
    for (const scenario of SCENARIOS) {
      const samples: Sample[] = [];
      for (let repetition = 0; repetition < REPETITIONS; repetition++) {
        samples.push(await sample(context, scenario.path));
      }
      const fps = stats(samples.map((entry) => entry.panFps));
      const busy = stats(samples.map((entry) => entry.mainThreadBusy));
      const load = stats(samples.map((entry) => entry.loadAverage));
      results.push({
        scenario: scenario.name,
        panFps: fps,
        mainThreadBusy: busy,
        loadAverage: load,
        firstIdleMs: stats(samples.map((entry) => entry.firstIdleMs)),
        jsHeapMb: stats(samples.map((entry) => entry.jsHeapMb)),
        requests: stats(samples.map((entry) => entry.requests)),
        verdict: classify(fps.median, busy.median, load.median, cores),
      });
    }
    const commit = (await Bun.$`git -C ${ROOT} rev-parse --short HEAD`.text()).trim();
    const output = { commit, renderer, cores, repetitions: REPETITIONS, results };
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
