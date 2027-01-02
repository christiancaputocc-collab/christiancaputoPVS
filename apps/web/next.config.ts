import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Next 16.3 writes AGENTS.md/CLAUDE.md into the app on `next dev` unless this is off.
  agentRules: false,
  // Keeps the dev-only Next badge out of the preview screenshots.
  devIndicators: false,
  transpilePackages: ['@pvs/shared', '@pvs/tokens'],
  async redirects() {
    // The marketing site isn't in this slice; the program lives under /app (STACK-proposal).
    // '/' still enters the program at /app; Home then sends non-admins on to Inventory.
    return [{ source: '/', destination: '/app', permanent: false }];
  },
};

export default nextConfig;
