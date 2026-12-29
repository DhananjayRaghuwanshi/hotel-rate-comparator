import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Together these stop `next dev` from writing an AGENTS.md into the repository.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
