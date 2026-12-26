import { readdir, readFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

const BASE = process.env.MERIDIAN_URL ?? "http://127.0.0.1:4173";
const CYCLES = Number(process.env.MERIDIAN_SOAK_CYCLES ?? 60);
const VIEWS = [
  "/?v=1&c=5.2,8.6,39.6&l=pop:85,eq",
  "/?v=1&c=10.2,9.02,38.75,0,45&l=pop:85,eq",
  "/?v=1&c=9,7.06,38.48&l=pop:85,eq",
  "/?v=1&c=2.5,8.6,39.6&p=globe&l=pop:85,eq",
];

async function processTree(rootPid: number): Promise<{ pid: number; cmdline: string }[]> {
  const entries = await readdir("/proc");
  const table: { pid: number; ppid: number; cmdline: string }[] = [];
  for (const entry of entries) {
    if (!/^\d+$/.test(entry)) continue;
    try {
      const stat = await readFile(`/proc/${entry}/stat`, "utf8");
      const ppid = Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[1]);
      const cmdline = (await readFile(`/proc/${entry}/cmdline`, "utf8")).replaceAll("\0", " ");
      table.push({ pid: Number(entry), ppid, cmdline });
    } catch {
      // A process can exit between readdir and readFile; it is simply not part of the tree.
    }
  }
  const tree = new Set([rootPid]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const row of table) {
      if (tree.has(row.ppid) && !tree.has(row.pid)) {
        tree.add(row.pid);
        grew = true;
      }
    }
  }
  return table.filter((row) => tree.has(row.pid));
}

async function rssMb(pid: number): Promise<number> {
  const status = await readFile(`/proc/${pid}/status`, "utf8");
  return Number(/VmRSS:\s+(\d+)/.exec(status)?.[1] ?? 0) / 1024;
}

async function main(): Promise<void> {
  const server = await chromium.launchServer({
    args: ["--use-angle=gl", "--ignore-gpu-blocklist"],
  });
  const rootPid = server.process().pid;
  if (!rootPid) throw new Error("browser process id unavailable");
  const browser = await chromium.connect(server.wsEndpoint());
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Performance.enable");
    await page.goto(`${BASE}${VIEWS[0]}`);
    await page.waitForFunction(
      () => performance.getEntriesByName("meridian:first-idle").length > 0,
      null,
      { timeout: 60_000 },
    );
    const samples = [];
    for (let cycle = 0; cycle <= CYCLES; cycle++) {
      if (cycle % 10 === 0) {
        await cdp.send("HeapProfiler.collectGarbage");
        const heap = (await cdp.send("Performance.getMetrics")).metrics.find(
          (entry) => entry.name === "JSHeapUsedSize",
        );
        const gpu = (await processTree(rootPid)).find((row) =>
          row.cmdline.includes("--type=gpu-process"),
        );
        samples.push({
          cycle,
          jsHeapMb: Math.round(((heap?.value ?? 0) / 1e6) * 10) / 10,
          gpuProcessRssMb: gpu ? Math.round((await rssMb(gpu.pid)) * 10) / 10 : null,
        });
      }
      const view = VIEWS[cycle % VIEWS.length] ?? VIEWS[0];
      await page.evaluate((url) => {
        history.pushState({}, "", url);
        dispatchEvent(new PopStateEvent("popstate"));
      }, view);
      await page.waitForTimeout(1500);
    }
    console.log(JSON.stringify({ cycles: CYCLES, samples }, null, 2));
  } finally {
    await browser.close();
    await server.close();
  }
}

await main();
