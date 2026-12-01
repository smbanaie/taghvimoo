/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  reactStrictMode: true,
  // Enable RTL-friendly output; no upstream dependency
  transpilePackages: [],
}

module.exports = nextConfig
