// The built half of test/config-boundary.test.ts: `@posthog/hedgehog-mode/config`
// ships as one JS file and one rolled-up .d.ts, and neither may import anything.
// An import here means a host that only wanted the option lists (or a schema
// generator walking HedgehogActorOptions) gets pixi, React, or the engine too.
import { readFileSync } from "node:fs";

const offenders = ["dist/config.js", "dist/config.d.ts"].flatMap((file) =>
  readFileSync(new URL(`../${file}`, import.meta.url), "utf8")
    .split("\n")
    .filter((line) =>
      /^\s*(import|export)\b.*\bfrom\s*['"]|^\s*import\s*['"]/.test(line)
    )
    .map((line) => `${file}: ${line.trim()}`)
);

if (offenders.length) {
  console.error(
    "The config entry must import nothing, but:\n" + offenders.join("\n")
  );
  process.exit(1);
}
console.log("config entry imports nothing");
