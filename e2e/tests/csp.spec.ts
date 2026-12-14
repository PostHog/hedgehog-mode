import { expect, test, type ConsoleMessage, type Page } from "@playwright/test";

// "This page tried to compile code at runtime." pixi does that with `new Function` for
// shaders, uniform setters, UBO sync and particle updates; under our CSP each attempt
// surfaces as one of these. Deliberately narrow — a blocked worker is also a CSP violation,
// but it is a different defence and must not be reported as an eval failure.
const EVAL_VIOLATION = /EvalError|Refused to evaluate|unsafe-eval/i;

// The extension build replaces pixi's eval modules with throwing stubs. If pixi ever routes
// around `pixi.js/unsafe-eval` and calls one for real, this is the message we get.
const MISSING_PATCH = /patch was not installed/i;

type PageFailures = { console: string[]; errors: string[] };

function collectFailures(page: Page): PageFailures {
  const failures: PageFailures = { console: [], errors: [] };
  page.on("console", (message: ConsoleMessage) => {
    if (message.type() === "error" || message.type() === "warning") {
      failures.console.push(message.text());
    }
  });
  page.on("pageerror", (error) => {
    failures.errors.push(error.stack || error.message);
  });
  return failures;
}

const matching = (failures: PageFailures, pattern: RegExp): string[] =>
  [...failures.console, ...failures.errors].filter((line) =>
    pattern.test(line)
  );

/**
 * Wait for the engine to boot, but give up the moment the CSP kills it.
 *
 * A blocked `eval` aborts pixi's async init from the inside: `render()` never resolves and
 * nothing rejects, so a plain wait on `__ready` just burns the full timeout and then reports
 * "timed out", which says nothing about why. Watching the console alongside it lets the test
 * name the real cause.
 */
async function waitForBoot(
  page: Page,
  failures: PageFailures,
  isReady = () => page.evaluate(() => window.__ready === true)
): Promise<string> {
  let outcome = "still loading";
  await expect
    .poll(
      async () => {
        if (matching(failures, EVAL_VIOLATION).length > 0) {
          return (outcome = "blocked by CSP");
        }
        if (matching(failures, MISSING_PATCH).length > 0) {
          return (outcome = "hit an unpatched pixi eval path");
        }
        if (await page.evaluate(() => window.__bootError !== undefined)) {
          return (outcome = "threw during boot");
        }
        if (await isReady()) {
          return (outcome = "ready");
        }
        return outcome;
      },
      { timeout: 30_000, intervals: [100, 250, 500] }
    )
    .not.toBe("still loading");
  return outcome;
}

// `worker-src` falls back to `script-src`, so a bare `script-src 'self'` blocks pixi's
// blob-URL texture worker as well as its eval. The first two routes allow the worker to keep
// the eval question isolated; the third takes both away, which is what MV3 actually does.
const ROUTES = [
  { name: "library build (pixi's own unsafe-eval polyfill)", path: "/" },
  { name: "extension build (pixi-eval-free patches)", path: "/extension" },
  {
    name: "extension build, no blob worker either (MV3)",
    path: "/extension-strict",
  },
];

for (const route of ROUTES) {
  test.describe(route.name, () => {
    test("renders hedgehogs with unsafe-eval forbidden", async ({ page }) => {
      const failures = collectFailures(page);

      await page.goto(route.path);

      // The CSP has to be real before any other assertion here means anything. A page served
      // without the header renders perfectly and reports zero violations — a silent pass.
      // The probe is page-authored on purpose: script injected through the driver is exempt
      // from CSP and would report "allowed" even when the header is live.
      const probe = await page.evaluate(() => window.__cspProbe);
      expect(
        probe,
        "CSP was not enforced, so this run proves nothing about eval"
      ).toMatch(/^blocked:/);

      const outcome = await waitForBoot(page, failures);

      // Report the specific cause before the generic one, so a failure names eval rather
      // than just "never became ready".
      expect(
        matching(failures, EVAL_VIOLATION),
        "pixi tried to compile code at runtime"
      ).toEqual([]);
      expect(
        matching(failures, MISSING_PATCH),
        "a pixi eval path escaped the polyfill"
      ).toEqual([]);
      expect(await page.evaluate(() => window.__bootError)).toBeUndefined();
      expect(outcome, "the engine never finished booting").toBe("ready");

      // pixi must have a live WebGL context, or it never compiled a shader and never had the
      // chance to reach for eval.
      const canvas = await page.evaluate(() => {
        const element = document.querySelector("#app canvas");
        if (!(element instanceof HTMLCanvasElement)) {
          return null;
        }
        const gl = element.getContext("webgl2") || element.getContext("webgl");
        return {
          width: element.width,
          contextLost: gl ? gl.isContextLost() : null,
        };
      });
      expect(canvas, "pixi produced no canvas").not.toBeNull();
      expect(canvas!.width).toBeGreaterThan(0);
      expect(canvas!.contextLost).toBe(false);

      // Spawning exercises sprites, filters and accessories — the shader-heavy paths where
      // pixi generates code. The flag's cloth is a mesh, a render path of its own.
      const before = await page.evaluate(
        () => window.__game!.getAllHedgehogs().length
      );
      await page.evaluate(() => {
        for (let i = 0; i < 5; i++) {
          window.__game!.spawnHedgehog({ id: `csp-spec-${i}`, flag: "spain" });
        }
      });
      await expect
        .poll(() =>
          page.evaluate(() => window.__game!.getAllHedgehogs().length)
        )
        .toBe(before + 5);

      // Hog Wars is a lazy chunk with draw paths of its own: Graphics tracers, flashes and
      // health bars, explosions, held weapons, pickups. Fire every weapon, blow something
      // up, and let the bots (which spawn and pick fights on their own) run for a bit.
      const fired = await page.evaluate(async () => {
        const game = window.__game!;
        const wars = await game.startHogWars();
        const hogs = game.getAllHedgehogs();
        (["gun", "bazooka", "grenade"] as const).forEach((kind, i) => {
          const owner = hogs[i];
          const { x, y } = owner.rigidBody!.position;
          wars!.equip(owner, kind);
          wars!.spawnProjectile(
            owner,
            kind,
            { x, y: y - 40 },
            { x: 10, y: -4 }
          );
        });
        wars!.explode({ x: 300, y: 300 }, "bazooka", hogs[0]);
        return wars!.projectiles.size;
      });
      expect(fired, "hog wars fired nothing").toBeGreaterThan(0);
      await page.waitForTimeout(2500);
      expect(
        await page.evaluate(() => window.__game!.getAllHedgehogs().length),
        "hog wars spawned no bots"
      ).toBeGreaterThan(before + 5);

      // The render loop has to still be ticking; a frozen first frame would pass every check
      // above.
      const first = await page.screenshot();
      await page.waitForTimeout(1200);
      const second = await page.screenshot();
      expect(
        Buffer.compare(first, second),
        "frames are identical, so the render loop stalled"
      ).not.toBe(0);

      // Re-check: the shader-heavy work all happened after the boot assertions above.
      expect(
        matching(failures, EVAL_VIOLATION),
        "pixi tried to compile code at runtime while rendering"
      ).toEqual([]);
      expect(
        matching(failures, MISSING_PATCH),
        "a pixi eval path escaped the polyfill while rendering"
      ).toEqual([]);
      expect(failures.errors, "uncaught page errors").toEqual([]);
    });
  });
}

// The full-screen game. It's the extension's to open over any site, so it gets the MV3
// policy: no eval, no blob worker. On top of the engine it brings React in a shadow root, a
// lazy chunk, terrain and platforms redrawn as they're blown up, images, and sound (fetched
// and decoded, plus an <audio> for the music).
test.describe("the arena (HogWarsArena), extension build, MV3", () => {
  test("boots, starts and fights (in a monsoon) with unsafe-eval forbidden", async ({
    page,
  }) => {
    const failures = collectFailures(page);
    const badAssets: string[] = [];
    const assets = new Set<string>();
    page.on("response", (response) => {
      const { pathname } = new URL(response.url());
      assets.add(pathname);
      if (response.status() >= 400) {
        badAssets.push(`${response.status()} ${pathname}`);
      }
    });

    await page.goto("/arena");
    expect(
      await page.evaluate(() => window.__cspProbe),
      "CSP was not enforced, so this run proves nothing about eval"
    ).toMatch(/^blocked:/);

    // Locators pierce the (open) shadow root.
    const arena = page.locator("#hogwars-arena");
    const start = arena.getByRole("button", { name: "start", exact: true });
    expect(
      await waitForBoot(page, failures, () => start.isVisible()),
      "the arena never reached its title screen"
    ).toBe("ready");

    // A click: the browser lets it make noise now, so the sounds load.
    await start.click();
    await expect(arena.getByText("wave 1", { exact: true })).toBeVisible();

    const canvas = await page.evaluate(() => {
      const element = document
        .querySelector("#hogwars-arena")
        ?.shadowRoot?.querySelector("canvas");
      if (!(element instanceof HTMLCanvasElement)) {
        return null;
      }
      const gl = element.getContext("webgl2") || element.getContext("webgl");
      return { width: element.width, contextLost: gl?.isContextLost() ?? null };
    });
    expect(canvas, "the arena produced no canvas").not.toBeNull();
    expect(canvas!.width).toBeGreaterThan(0);
    expect(canvas!.contextLost).toBe(false);

    // The Monsoon mod (on by default) runs too: call the storm in, so the rain, puddles,
    // lightning and the rest of it are drawing for the frames below.
    await page.keyboard.type("monsoon");
    await expect(arena.getByText("downpour")).toBeVisible();

    // Let the countdown run out and the bots come; fire into the ground meanwhile, which
    // digs craters (the terrain redraws).
    for (let i = 0; i < 6; i++) {
      await page.mouse.click(200 + i * 150, 700);
      await page.waitForTimeout(700);
    }
    const first = await page.screenshot();
    await page.waitForTimeout(1200);
    const second = await page.screenshot();
    expect(
      Buffer.compare(first, second),
      "frames are identical, so the arena stalled"
    ).not.toBe(0);

    expect(badAssets, "assets that failed to load").toEqual([]);
    for (const asset of ["arena/sky.png", "arena/logo.png", "sounds/pew.mp3"]) {
      expect(assets, `${asset} never loaded`).toContain(`/assets/${asset}`);
    }
    expect(
      matching(failures, EVAL_VIOLATION),
      "the arena tried to compile code at runtime"
    ).toEqual([]);
    expect(
      matching(failures, MISSING_PATCH),
      "a pixi eval path escaped the polyfill in the arena"
    ).toEqual([]);
    expect(failures.errors, "uncaught page errors").toEqual([]);
  });
});
