import type { NextConfig } from "next";
import fs from "fs";
import path from "path";

const backendUrl =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:4000";

/** Only use monorepo tracing root when building inside the real workspace. */
function resolveTracingRoot(): string | undefined {
  const parent = path.join(__dirname, "..");
  const rootPkg = path.join(parent, "package.json");
  try {
    if (!fs.existsSync(rootPkg)) return undefined;
    const pkg = JSON.parse(fs.readFileSync(rootPkg, "utf8")) as {
      workspaces?: unknown;
    };
    return pkg.workspaces ? parent : undefined;
  } catch {
    return undefined;
  }
}

const tracingRoot = resolveTracingRoot();

const nextConfig: NextConfig = {
  output: "standalone",
  reactStrictMode: true,
  ...(tracingRoot ? { outputFileTracingRoot: tracingRoot } : {}),
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${backendUrl}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
