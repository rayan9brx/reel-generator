// Renders every JSON in ./scripts to ./out/<id>.mp4
import { readdirSync, readFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import type { ReelScript } from "./src/types.ts";

const root = import.meta.dirname;
const scriptsDir = path.join(root, "scripts");
const outDir = path.join(root, "out");
mkdirSync(outDir, { recursive: true });

const files = readdirSync(scriptsDir).filter((f) => f.endsWith(".json")).sort();
if (files.length === 0) {
  console.log("No JSON files in /scripts.");
  process.exit(0);
}

console.log("Bundling…");
const serveUrl = await bundle({ entryPoint: path.join(root, "src/index.ts") });

let failed = 0;
for (const file of files) {
  const script = JSON.parse(readFileSync(path.join(scriptsDir, file), "utf8")) as ReelScript;
  const outputLocation = path.join(outDir, `${script.id}.mp4`);
  try {
    const inputProps = script as unknown as Record<string, unknown>;
    const composition = await selectComposition({ serveUrl, id: "Reel", inputProps });
    await renderMedia({
      composition,
      serveUrl,
      codec: "h264",
      outputLocation,
      inputProps,
      onProgress: ({ progress }) =>
        process.stdout.write(`\r${file}: ${Math.round(progress * 100)}%   `),
    });
    console.log(`\n✔ ${path.relative(root, outputLocation)}`);
  } catch (err) {
    failed++;
    console.error(`\n✘ ${file}:`, err instanceof Error ? err.message : err);
  }
}

process.exit(failed > 0 ? 1 : 0);
