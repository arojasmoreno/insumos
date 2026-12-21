import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["better-sqlite3", "exceljs", "@libsql/client", "@aws-sdk/client-s3", "qrcode"],
  allowedDevOrigins: ["*.freebuff.site", "*.agent37.app"],
  experimental: {
    serverActions: {
      allowedOrigins: ["*.freebuff.site", "*.agent37.app", "localhost:3000"]
    }
  }
};

export default nextConfig;
