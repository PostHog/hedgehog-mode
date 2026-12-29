import { build, context } from "esbuild";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { pixiEvalFree } from "./pixi-eval-free.mjs";

const root = dirname(fileURLToPath(import.meta.url));
const watch = process.argv.includes("--watch");
const artifacts = join(root, "artifacts");

const options = {
  entryPoints: {
    content: join(root, "src/content.jsx"),
    popup: join(root, "src/popup.jsx"),
    background: join(root, "src/background.js"),
  },
  outdir: join(root, "dist"),
  bundle: true,
  format: "iife",
  jsx: "automatic",
  target: ["chrome110", "firefox142"],
  minify: true,
  sourcemap: false,
  // React (and its deps) gate dev-only code on this; without it `process` is undefined at runtime.
  define: { "process.env.NODE_ENV": '"production"' },
  logLevel: "info",
  plugins: [
    pixiEvalFree(),
    {
      name: "package-extensions",
      setup: (b) => b.onEnd(packageExtensions),
    },
  ],
};

async function copyAssets() {
  const from = join(root, "node_modules/@posthog/hedgehog-mode/assets");
  const to = join(root, "assets");
  await mkdir(to, { recursive: true });
  // Hog Wars' sounds and the arena's art and music come too.
  for (const file of ["sprites.png", "sprites.json", "sounds", "arena"]) {
    await cp(join(from, file), join(to, file), { recursive: true });
  }
}

async function packageExtensions() {
  await copyAssets();

  const chromeManifest = JSON.parse(
    await readFile(join(root, "manifest.json"), "utf8")
  );
  const { version } = JSON.parse(
    await readFile(join(root, "package.json"), "utf8")
  );
  if (chromeManifest.version !== version) {
    throw new Error(
      `manifest.json is at ${chromeManifest.version} but package.json is at ${version}: bump both`
    );
  }
  const firefoxManifest = {
    ...chromeManifest,
    background: { scripts: ["dist/background.js"] },
    browser_specific_settings: {
      gecko: {
        id: "hedgehog-mode-anywhere@posthog.com",
        strict_min_version: "142.0",
        data_collection_permissions: { required: ["none"] },
      },
    },
  };

  await Promise.all([
    packageExtension("chrome", chromeManifest),
    packageExtension("firefox", firefoxManifest),
  ]);
}

async function packageExtension(browser, manifest) {
  const destination = join(artifacts, browser);
  await rm(destination, { recursive: true, force: true });
  await mkdir(destination, { recursive: true });
  await Promise.all(
    ["assets", "dist", "icons"].map((directory) =>
      cp(join(root, directory), join(destination, directory), {
        recursive: true,
      })
    )
  );
  await cp(join(root, "popup.html"), join(destination, "popup.html"));
  await writeFile(
    join(destination, "manifest.json"),
    `${JSON.stringify(manifest, null, 2)}\n`
  );
}

if (watch) {
  const ctx = await context(options);
  await ctx.watch();
  console.log("Watching for changes…");
} else {
  await build(options);
}
