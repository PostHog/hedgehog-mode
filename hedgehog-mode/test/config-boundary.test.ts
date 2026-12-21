import { dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// `@posthog/hedgehog-mode/config` is the engine-free slice of the package:
// hosts read the option lists without loading pixi, and PostHog walks
// `HedgehogActorOptions` with ts-json-schema-generator, which crashes on
// pixi's mixin types (0.1.0, via the catherine wheel's `createAbility`).
//
// So everything src/config/index.ts reaches, value or type, direct or
// transitive, has to live in src/config/. TypeScript resolves the whole graph
// for us, which catches what a grep of one file's imports can't.
const entry = fileURLToPath(new URL("../src/config/index.ts", import.meta.url));
const configDir = dirname(entry);

const reachableFiles = (root: string): string[] => {
  const program = ts.createProgram([root], {
    noEmit: true,
    // No ambient @types/*: only what the module graph itself pulls in.
    types: [],
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ESNext,
  });
  return program
    .getSourceFiles()
    .filter((file) => !program.isSourceFileDefaultLibrary(file))
    .map((file) => file.fileName);
};

describe("the config entry point", () => {
  it("reaches nothing outside src/config", () => {
    const outside = reachableFiles(entry).filter((file) =>
      relative(configDir, file).startsWith("..")
    );
    expect(outside).toEqual([]);
  });

  it("would catch an actor type sneaking in", () => {
    // The guard above is only worth something if it sees type-only imports
    // too; that's exactly how 0.1.0 leaked pixi.
    const leaky = fileURLToPath(
      new URL("./fixtures/leaky-config.ts", import.meta.url)
    );
    const files = reachableFiles(leaky).map((file) =>
      relative(configDir, file)
    );
    expect(files).toContain("../actors/Hedgehog.ts");
    expect(files.some((file) => file.includes("node_modules/pixi.js"))).toBe(
      true
    );
  });
});
