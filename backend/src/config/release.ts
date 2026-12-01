import fs from "node:fs";
import path from "node:path";

export interface ReleaseMetadata {
  version: string;
  commit: string;
  buildId: string;
  builtAt: string;
  environment: string;
}

function readJsonVersion(): string {
  try {
    const packagePath = path.resolve(process.cwd(), "backend/package.json");
    const pkg = JSON.parse(fs.readFileSync(packagePath, "utf8")) as { version?: string };
    return pkg.version || "unknown";
  } catch {
    return "unknown";
  }
}

export function getReleaseMetadata(): ReleaseMetadata {
  return {
    version: process.env.APP_VERSION || readJsonVersion(),
    commit: process.env.GIT_COMMIT_SHA || "unknown",
    buildId: process.env.BUILD_ID || process.env.GIT_COMMIT_SHA || "unknown",
    builtAt: process.env.BUILD_TIMESTAMP || "unknown",
    environment: process.env.NODE_ENV || "development",
  };
}
