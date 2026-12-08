import { defineConfig } from "vite";
import { resolve } from "path";
import dts from "vite-plugin-dts";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  return {
    cacheDir: `node_modules/.vite`,
    build: {
      lib: {
        // One entry per subpath in package.json's `exports`. `config` is the
        // engine-free one: rollup keeps it in its own chunk, which the main
        // entry imports, so it never reaches pixi or React.
        entry: {
          index: resolve(__dirname, "src/index.ts"),
          config: resolve(__dirname, "src/config/index.ts"),
        },
        formats: ["es"],
      },
      sourcemap: true,
      rollupOptions: {
        // Externalize React and ALL of its subpaths (react-dom/server,
        // react-dom/client, react/jsx-runtime, …). Exact-string externals only
        // match the bare specifier, so a subpath like `react-dom/server` —
        // which `react-shadow` imports — would otherwise get bundled. Inlining
        // React's own renderer is fatal: the bundled copy reaches into React's
        // internal dispatcher, and if its version doesn't match the host app's
        // React it throws at module-eval (e.g. a React 19 build of
        // `react-dom/server` crashes on a React 18 host). Always defer to the
        // host's React via the peer dependency.
        //
        // Externalize pixi.js for the same single-instance reason: it's already a
        // consumer dependency, so they share one copy (~1.3MB) and can still patch it
        // (e.g. pixi.js/unsafe-eval, required under strict-CSP/MV3 hosts that ban new Function).
        external: [/^react($|\/)/, /^react-dom($|\/)/, /^pixi\.js($|\/)/],
        output: {
          globals: {
            react: "React",
            "react-dom": "ReactDOM",
          },
        },
      },
    },
    resolve: {
      alias: { src: resolve("src/") },
      dedupe: ["react", "react-dom", "pixi.js"],
    },
    optimizeDeps: {
      include: ["react", "react-dom", "pixi.js"],
      exclude: ["@posthog/hedgehog-mode"],
    },
    test: {
      globals: true,
      include: ["test/*.test.ts"],
    },
    plugins: [
      // generate typescript types, one self-contained .d.ts per entry: no
      // relative imports for node16 resolvers to choke on, and config.d.ts
      // imports nothing at all (type walkers like ts-json-schema-generator
      // never see pixi).
      dts({
        insertTypesEntry: true,
        rollupTypes: true,
        // sprites.ts imports the atlas relative to src/sprites/; the rolled-up
        // dist/index.d.ts sits next to the package's assets/ instead.
        // ponytail: string swap; attw (check:package) fails if it stops matching.
        beforeWriteFile: (filePath, content) => ({
          filePath,
          content: content.replace(
            "'../../assets/sprites.json'",
            "'../assets/sprites.json'"
          ),
        }),
      }),
    ],
    define: {
      "import.meta.vitest": mode !== "production",
    },
  };
});
