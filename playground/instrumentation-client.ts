import posthog from "posthog-js";

// Dev sends too, to the same project: filter on `environment` to leave your
// own poking out of the numbers.
const environment = process.env.NODE_ENV;
const token = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;
const service = { serviceName: "hedgehog-mode-playground", environment };

if (token) {
  posthog.init(token, {
    api_host: process.env.NEXT_PUBLIC_POSTHOG_HOST,
    defaults: "2026-08-30",
    capture_exceptions: true,
    // Everything else, but not replay: too heavy for a page that's mostly a
    // canvas full of hedgehogs.
    disable_session_recording: true,
    enable_heatmaps: true,
    capture_performance: { web_vitals: true },
    metrics: service,
    // The engine's own warnings (pixi's too) end up in Logs.
    logs: { ...service, captureConsoleLogs: true },
  });
  posthog.register({ environment });
} else if (environment === "development") {
  throw new Error(
    "NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN is configured"
  );
}
