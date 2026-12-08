type UniformData = Record<string, { value: unknown } | undefined>;
type UniformGroupLike = { uniformStructures: Record<string, unknown> };
type UniformsSync = (
  ud: UniformData,
  uv: Record<string, unknown>,
  renderer: unknown,
  syncData?: unknown
) => void;
type GenerateUniformsSync = (
  group: UniformGroupLike,
  uniformData: UniformData
) => UniformsSync;

let warned = false;

// `pixi.js/unsafe-eval` builds each uniform sync function from the uniform list of the shared
// GlProgram, then runs it against one renderer's `programData.uniformData` and reads
// `ud[name].value` with no check. When the two lists differ (seen once on Mobile Safari, most
// likely after a second renderer or a lost WebGL context), the frame throws
// "undefined is not an object" and the render loop stops. This wrapper skips the uniforms
// that the running program does not have, and keeps the original function as the fast path.
export function guardMissingUniforms(
  generate: GenerateUniformsSync
): GenerateUniformsSync {
  return function (this: unknown, group, uniformData) {
    const sync = generate.call(this, group, uniformData);
    const names = Object.keys(group.uniformStructures).filter(
      (name) => uniformData[name]
    );
    // The fallback for the last set of missing uniforms, so a program that stays degraded
    // doesn't regenerate its sync function every frame.
    let fallback: { key: string; sync: UniformsSync } | undefined;

    return (ud, uv, renderer, syncData) => {
      if (names.every((name) => ud[name])) {
        sync(ud, uv, renderer, syncData);
        return;
      }
      const present = names.filter((name) => ud[name]);
      const key = present.join();
      if (fallback?.key !== key) {
        if (!warned) {
          warned = true;
          // eslint-disable-next-line no-console           console.warn(
            "[hedgehog-mode] skipping uniforms missing from the running program:",
            names.filter((name) => !ud[name])
          );
        }
        const presentData: UniformData = {};
        for (const name of present) {
          presentData[name] = uniformData[name];
        }
        fallback = { key, sync: generate.call(this, group, presentData) };
      }
      fallback.sync(ud, uv, renderer, syncData);
    };
  };
}
