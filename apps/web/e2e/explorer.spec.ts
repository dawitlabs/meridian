import { expect, search, test, waitForMap } from "./fixtures";

test("an empty URL becomes the canonical default link", async ({ page, consoleErrors }) => {
  await page.goto("/");
  await waitForMap(page);
  await expect(page).toHaveURL(/\?v=1&c=5\.2,8\.6,39\.6&l=pop:85,eq$/);
  await expect(page.getByTestId("layer-population")).toHaveAttribute("data-status", "ready");
  await expect(page.getByTestId("layer-earthquakes")).toHaveAttribute("data-status", "ready");
  expect(consoleErrors).toEqual([]);
});

test("a full URL restores camera, projection, basemap and layers", async ({
  page,
  consoleErrors,
}) => {
  const link = "/?v=1&c=9,9.03,38.74,20,45&p=globe&b=dark&l=!pop,eq:50";
  await page.goto(link);
  await waitForMap(page);
  await expect(page).toHaveURL(link);
  await expect(page.getByTestId("layer-population").getByRole("checkbox")).not.toBeChecked();
  await expect(page.getByTestId("layer-earthquakes").getByRole("checkbox")).toBeChecked();
  expect(consoleErrors).toEqual([]);
});

test("a malformed URL falls back with a notice and still shows the map", async ({ page }) => {
  await page.goto("/?v=1&c=abc&l=pop,xyz&b=sepia");
  await waitForMap(page);
  await expect(page.getByTestId("url-issues")).toContainText("malformed-camera");
  await expect(page.getByTestId("url-issues")).toContainText("unknown-layer");
  expect(search(page).get("c")).toBe("5.2,8.6,39.6");
});

test("panning replaces the history entry instead of adding one", async ({ page }) => {
  await page.goto("/");
  await waitForMap(page);
  const before = await page.evaluate(() => history.length);
  const map = page.getByRole("application", { name: "Map" });
  const box = await map.boundingBox();
  if (!box) throw new Error("map has no box");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 - 120, box.y + box.height / 2 - 60, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => search(page).get("c")).not.toBe("5.2,8.6,39.6");
  expect(await page.evaluate(() => history.length)).toBe(before);
});

test("a discrete action adds a history entry that back undoes", async ({ page }) => {
  await page.goto("/");
  await waitForMap(page);
  await page.getByTestId("layer-population").getByRole("checkbox").uncheck();
  await expect(page).toHaveURL(/l=!pop:85,eq$/);
  await page.goBack();
  await expect(page).toHaveURL(/l=pop:85,eq$/);
});

test("a failing population source leaves the map and other layers working", async ({ page }) => {
  await page.route("**/population/**", (route) => route.fulfill({ status: 503, body: "" }));
  await page.goto("/");
  await waitForMap(page);
  await expect(page.getByTestId("layer-population")).toHaveAttribute("data-status", "failed", {
    timeout: 30_000,
  });
  await expect(page.getByTestId("layer-earthquakes")).toHaveAttribute("data-status", "ready");
  await expect(page.getByTestId("engine-status")).toContainText("engine: ready");
});

test("corrupt population bytes fail that layer only", async ({ page }) => {
  await page.route("**/population/20261201/**/*.bin", (route) =>
    route.fulfill({ status: 200, body: Buffer.from("not a pyramid file") }),
  );
  await page.goto("/");
  await waitForMap(page);
  await expect(page.getByTestId("layer-population")).toHaveAttribute("data-status", "failed", {
    timeout: 30_000,
  });
  await expect(page.getByTestId("layer-population")).toContainText("bad-magic");
  await expect(page.getByTestId("layer-earthquakes")).toHaveAttribute("data-status", "ready");
});

test("a browser without WebGL 2 gets an explanation, not a blank page", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args) {
      if (args[0] === "webgl2") return null;
      return original.apply(this, args as Parameters<typeof original>);
    } as typeof original;
  });
  await page.goto("/");
  await expect(page.getByText("This map needs WebGL 2")).toBeVisible();
});

for (const width of [375, 390, 430]) {
  test(`fills a ${width}px phone screen without horizontal overflow`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await waitForMap(page);
    const box = await page.getByRole("application", { name: "Map" }).boundingBox();
    expect(box?.width).toBe(width);
    expect(box?.height).toBe(844);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}
