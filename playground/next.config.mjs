/** @type {import('next').NextConfig} */
const nextConfig = {
  // Plain files, so any static host serves it (HostHog, Vercel). Pages as
  // dirs (game/index.html): a host that doesn't map /game to game.html still
  // finds /game/.
  output: "export",
  trailingSlash: true,
  // Transpile the local workspace package so Next watches its built `dist`
  // (symlinked via pnpm) and hot-reloads the playground when the library is
  // rebuilt by `vite build --watch`. Without this, Next ignores node_modules.
  transpilePackages: ["@posthog/hedgehog-mode"],
  // Next 16 blocks dev resources (HMR socket, fonts) for any host but localhost.
  // Coder devboxes serve the playground from a forwarded subdomain, so allow those.
  allowedDevOrigins: ["*.coder.dev.posthog.dev"],
};

export default nextConfig;
