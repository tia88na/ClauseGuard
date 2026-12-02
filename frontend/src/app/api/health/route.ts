import { NextRequest, NextResponse } from "next/server";
import { getRuntimeEnv } from "@/lib/server/env";
import { checkFastApiHealth } from "@/lib/server/fastapi-bridge";

export async function GET(req: NextRequest) {
  const env = getRuntimeEnv();
  const requestedUrl =
    req.nextUrl.searchParams.get("url")?.trim() || env.fastApiUrl;
  const fastApi = await checkFastApiHealth(requestedUrl, 900);

  return NextResponse.json({
    status: "ok",
    fastapi: {
      url: requestedUrl,
      reachable: fastApi.reachable,
      service: fastApi.service ?? null,
    },
    env: {
      llm_provider: env.llmProvider,
      default_model: env.modelName,
      has_google_api_key: Boolean(env.googleApiKey),
      has_openai_api_key: Boolean(env.openaiApiKey),
    },
  });
}
