/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  devIndicators: false,
  poweredByHeader: false,
  serverExternalPackages: ['js-yaml'],
  experimental: {
    optimizePackageImports: ['lucide-react'],
  },
};

export default nextConfig;
