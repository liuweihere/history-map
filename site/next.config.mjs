import path from "node:path";

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "export",
  reactStrictMode: true,
  outputFileTracingRoot: path.resolve("."),
};

export default nextConfig;
