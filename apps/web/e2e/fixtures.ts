import { test as base, expect, type Page } from "@playwright/test";

const QUAKES = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      id: "us7000test1",
      geometry: { type: "Point", coordinates: [40.1, 9.4, 10] },
      properties: { mag: 4.6, place: "Main Ethiopian Rift", time: 1_798_000_000_000 },
    },
    {
      type: "Feature",
      id: "us7000test2",
      geometry: { type: "Point", coordinates: [41.8, 12.6, 120] },
      properties: { mag: 5.1, place: "Afar", time: 1_798_000_100_000 },
    },
  ],
};

export const test = base.extend<{ consoleErrors: string[] }>({
  consoleErrors: async ({ page }, use) => {
    const errors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("https://earthquake.usgs.gov/**", (route) =>
      route.fulfill({ json: QUAKES, headers: { "access-control-allow-origin": "*" } }),
    );
    await use(errors);
  },
});

export async function waitForMap(page: Page): Promise<void> {
  await expect(page.getByTestId("engine-status")).toContainText("engine: ready");
  await page.waitForFunction(() => performance.getEntriesByName("meridian:first-idle").length > 0);
}

export function search(page: Page): URLSearchParams {
  return new URL(page.url()).searchParams;
}

export { expect };
