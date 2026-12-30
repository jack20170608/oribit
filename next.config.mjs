/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  serverExternalPackages: ['js-yaml'],
  experimental: {
    optimizePackageImports: ['lucide-react'],
  },
};

export default nextConfig;
