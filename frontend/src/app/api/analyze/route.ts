import { NextRequest, NextResponse } from "next/server";
import {
  analyzeDocument,
  type EngineModePreference,
} from "@/lib/server/analyzer";
import type { ProcessedDocument } from "@/lib/types";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      document?: ProcessedDocument;
      perspective?: string;
      engine?: EngineModePreference;
      provider?: "gemini" | "openai";
      model_name?: string;
      fastapi_url?: string;
      force_demo?: boolean;
    };

    if (!body.document || !body.document.clauses) {
      return NextResponse.json(
        { error: "A valid processed contract document is required." },
        { status: 400 }
      );
    }

    const headerKey =
      req.headers.get("x-llm-api-key") ||
      req.headers.get("x-google-api-key") ||
      req.headers.get("x-openai-api-key") ||
      undefined;

    const analysis = await analyzeDocument(body.document, {
      perspective: body.perspective,
      engine: body.engine,
      provider: body.provider,
      apiKey: headerKey,
      modelName: body.model_name,
      fastApiUrl: body.fastapi_url,
      forceDemo: Boolean(body.force_demo),
    });

    return NextResponse.json({ analysis });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Contract risk analysis failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
