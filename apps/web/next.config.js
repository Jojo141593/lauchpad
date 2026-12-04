/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@lauchpad/curve-math", "@lauchpad/config"],
};

module.exports = nextConfig;
