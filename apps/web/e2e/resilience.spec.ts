import type { Page } from "@playwright/test";
import { expect, test, waitForMap } from "./fixtures";

const VIEW = "/?v=1&c=6,9,39.5&l=pop:85,eq";

async function meanDifference(page: Page, before: Buffer, after: Buffer): Promise<number> {
  return page.evaluate(
    async ([a, b]) => {
      const load = async (base64: string) => {
        const image = new Image();
        image.src = `data:image/png;base64,${base64}`;
        await image.decode();
        const canvas = new OffscreenCanvas(image.width, image.height);
        const context = canvas.getContext("2d");
        if (!context) throw new Error("2d context unavailable");
        context.drawImage(image, 0, 0);
        return context.getImageData(0, 0, image.width, image.height).data;
      };
      const [x, y] = await Promise.all([load(a), load(b)]);
      let total = 0;
      for (let index = 0; index < x.length; index += 4) {
        total += Math.abs((x[index] ?? 0) - (y[index] ?? 0));
        total += Math.abs((x[index + 1] ?? 0) - (y[index + 1] ?? 0));
        total += Math.abs((x[index + 2] ?? 0) - (y[index + 2] ?? 0));
      }
      return total / ((x.length / 4) * 3);
    },
    [before.toString("base64"), after.toString("base64")] as const,
  );
}

async function loseAndRestoreContexts(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const extensions = [...document.querySelectorAll("canvas")]
      .map((canvas) => canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context"))
      .filter((extension): extension is WEBGL_lose_context => Boolean(extension));
    if (extensions.length === 0) throw new Error("no WebGL canvases found");
    for (const extension of extensions) extension.loseContext();
    await new Promise((done) => setTimeout(done, 1500));
    for (const extension of extensions) extension.restoreContext();
  });
}

test("the map and its data layers recover after the GPU context is lost", async ({
  page,
  consoleErrors,
}) => {
  await page.goto(VIEW);
  await waitForMap(page);
  await page.waitForTimeout(2000);
  const map = page.getByRole("application", { name: "Map" });
  const before = await map.screenshot();

  await loseAndRestoreContexts(page);
  await expect(page.getByTestId("engine-status")).toContainText("engine: ready");
  await page.waitForTimeout(4000);
  const after = await map.screenshot();

  expect(await meanDifference(page, before, after)).toBeLessThan(3);
  expect(consoleErrors.filter((error) => !/context lost|CONTEXT_LOST/i.test(error))).toEqual([]);
});
