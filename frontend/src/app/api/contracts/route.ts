import { NextRequest, NextResponse } from "next/server";
import { getRuntimeEnv } from "@/lib/server/env";
import { checkFastApiHealth } from "@/lib/server/fastapi-bridge";
import {
  getDemoManifest,
  getReferenceDocumentById,
  getReferenceDocuments,
} from "@/lib/server/repo-data";

export async function GET(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get("id");
    if (id) {
      const doc = await getReferenceDocumentById(id);
      if (!doc) {
        return NextResponse.json(
          { error: `Contract not found: ${id}` },
          { status: 404 }
        );
      }
      return NextResponse.json({ document: doc });
    }

    const manifest = getDemoManifest();
    const documents = await getReferenceDocuments();
    const env = getRuntimeEnv();
    const fastApi = await checkFastApiHealth(env.fastApiUrl, 450);

    return NextResponse.json({
      manifest,
      documents,
      runtime: {
        llm_provider: env.llmProvider,
        default_model: env.modelName,
        has_google_api_key: Boolean(env.googleApiKey),
        has_openai_api_key: Boolean(env.openaiApiKey),
        fastapi_url: env.fastApiUrl,
        fastapi_reachable: fastApi.reachable,
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Failed to load contracts.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
