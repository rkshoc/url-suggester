/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // ESLint is not a dependency of this project; never let linting block a build/deploy.
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
