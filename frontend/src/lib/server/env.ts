import fs from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "./repo-data";

export interface RuntimeEnvConfig {
  llmProvider: "gemini" | "openai";
  googleApiKey?: string;
  openaiApiKey?: string;
  modelName: string;
  fastApiUrl: string;
  fastApiExplicitlyConfigured: boolean;
}

const PLACEHOLDERS = new Set([
  "",
  "your_api_key_here",
  "your_key",
  "your_openai_api_key_here",
  "your_gemini_api_key_here",
]);

function cleanValue(val?: string): string | undefined {
  if (!val) return undefined;
  const trimmed = val.trim().replace(/^["']|["']$/g, "");
  if (PLACEHOLDERS.has(trimmed.toLowerCase())) return undefined;
  return trimmed;
}

/**
 * Safely parses repo root `.env` (read-only) so Next.js automatically inherits
 * `GOOGLE_API_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, `MODEL_NAME`, and `CLAUSEGUARD_API_URL`
 * configured at the ClauseGuard repository root.
 */
function readRootDotEnv(): Record<string, string> {
  const envMap: Record<string, string> = {};
  const envPath = path.join(/*turbopackIgnore: true*/ REPO_ROOT, ".env");
  try {
    if (!fs.existsSync(/*turbopackIgnore: true*/ envPath)) return envMap;
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ envPath, "utf-8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim();
      if (key) envMap[key] = val;
    }
  } catch {
    // Ignore missing/unreadable .env
  }
  return envMap;
}

export function getRuntimeEnv(): RuntimeEnvConfig {
  const rootEnv = readRootDotEnv();
  const get = (key: string) =>
    cleanValue(process.env[key]) ?? cleanValue(rootEnv[key]);

  const googleApiKey = get("GOOGLE_API_KEY") ?? get("GEMINI_API_KEY");
  const openaiApiKey = get("OPENAI_API_KEY");

  const rawProvider = (get("LLM_PROVIDER") || "").toLowerCase();
  const llmProvider: "gemini" | "openai" =
    rawProvider === "openai"
      ? "openai"
      : rawProvider === "gemini"
        ? "gemini"
        : googleApiKey
          ? "gemini"
          : openaiApiKey
            ? "openai"
            : "gemini";

  const modelName =
    get("MODEL_NAME") ??
    (llmProvider === "openai" ? "gpt-4o-mini" : "gemini-3.5-flash-lite");

  const explicitUrl = get("CLAUSEGUARD_API_URL") ?? get("NEXT_PUBLIC_API_URL");
  const fastApiUrl = (explicitUrl || "http://127.0.0.1:8000").replace(
    /\/+$/,
    ""
  );

  return {
    llmProvider,
    googleApiKey,
    openaiApiKey,
    modelName,
    fastApiUrl,
    fastApiExplicitlyConfigured: Boolean(explicitUrl),
  };
}
