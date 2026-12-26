import { cp, mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { datasetById } from "@meridian/contracts";

const REPO_ROOT = resolve(import.meta.dir, "../../../..");
export const FONT_STACKS = ["Noto Sans Regular", "Noto Sans Medium", "Noto Sans Italic"];

async function main(): Promise<void> {
  const dataset = datasetById("protomaps-basemap-assets");
  const archive = join(REPO_ROOT, "data/raw", `${dataset.id}-${dataset.version}.tar.gz`);
  const bytes = await Bun.file(archive).bytes();
  const sha256 = new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
  if (sha256 !== dataset.sha256) {
    throw new Error(`Checksum mismatch for ${archive}: expected ${dataset.sha256}, got ${sha256}`);
  }

  const scratch = await mkdtemp(join(tmpdir(), "meridian-assets-"));
  try {
    await Bun.$`tar -xzf ${archive} -C ${scratch}`.quiet();
    const [root] = await readdir(scratch);
    if (!root) throw new Error("The assets archive is empty");
    const source = join(scratch, root);
    const target = join(REPO_ROOT, "data/build/basemap-assets", dataset.version);
    await rm(target, { recursive: true, force: true });
    await mkdir(join(target, "fonts"), { recursive: true });
    for (const stack of FONT_STACKS) {
      await cp(join(source, "fonts", stack), join(target, "fonts", stack), { recursive: true });
    }
    await cp(join(source, "fonts", "OFL.txt"), join(target, "fonts", "OFL.txt"));
    await cp(join(source, "sprites", "v4"), join(target, "sprites", "v4"), { recursive: true });
    console.log(
      JSON.stringify({ event: "basemap-assets.installed", version: dataset.version, target }),
    );
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

await main();
