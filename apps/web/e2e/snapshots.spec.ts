import { expect, test, waitForMap } from "./fixtures";

const ID = "AbCdEfGhIjKlMnOpQrStUv";
const STATE = {
  camera: { lng: 38.74, lat: 9.03, zoom: 9, pitch: 0, bearing: 0 },
  projection: "mercator",
  basemap: "dark",
  layers: [{ id: "earthquakes", opacity: 1, visible: true }],
};

test("a snapshot link opens the full map URL it stands for", async ({ page, consoleErrors }) => {
  await page.route(`**/api/snapshots/${ID}`, (route) =>
    route.fulfill({ json: { state: STATE, expiresAt: "2027-01-25T12:00:00.000Z" } }),
  );
  await page.goto(`/s/${ID}`);
  await expect(page).toHaveURL("/?v=1&c=9,9.03,38.74&b=dark&l=eq");
  await waitForMap(page);
  expect(consoleErrors).toEqual([]);
});

for (const [status, message] of [
  [410, "This shared map has expired."],
  [404, "This shared map does not exist."],
] as const) {
  test(`a ${status} snapshot explains itself and links back to the map`, async ({ page }) => {
    await page.route(`**/api/snapshots/${ID}`, (route) =>
      route.fulfill({ status, json: { error: "x" } }),
    );
    await page.goto(`/s/${ID}`);
    await expect(page.getByRole("alert")).toContainText(message);
    await expect(page.getByRole("link", { name: "Open the map" })).toHaveAttribute("href", "/");
  });
}

test("a network failure offers a retry", async ({ page }) => {
  let isHealthy = false;
  await page.route(`**/api/snapshots/${ID}`, (route) =>
    isHealthy
      ? route.fulfill({ json: { state: STATE, expiresAt: null } })
      : route.fulfill({ status: 503, body: "" }),
  );
  await page.goto(`/s/${ID}`);
  const retry = page.getByRole("button", { name: "Try again" });
  await expect(retry).toBeVisible();
  isHealthy = true;
  await retry.click();
  await expect(page).toHaveURL("/?v=1&c=9,9.03,38.74&b=dark&l=eq");
});
