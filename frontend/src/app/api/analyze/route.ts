import { NextRequest, NextResponse } from "next/server";
import { analyzeDocument } from "@/lib/server/analyzer";
import type { ProcessedDocument } from "@/lib/types";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      document?: ProcessedDocument;
      perspective?: string;
      model_name?: string;
      force_demo?: boolean;
    };

    if (!body.document || !body.document.clauses) {
      return NextResponse.json(
        { error: "A valid processed contract document is required." },
        { status: 400 }
      );
    }

    const headerKey = req.headers.get("x-openai-api-key") || undefined;

    const analysis = await analyzeDocument(body.document, {
      perspective: body.perspective,
      apiKey: headerKey,
      modelName: body.model_name,
      forceDemo: Boolean(body.force_demo),
    });

    return NextResponse.json({ analysis });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Contract risk analysis failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
