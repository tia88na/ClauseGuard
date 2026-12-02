import { NextRequest, NextResponse } from "next/server";
import {
  getDemoDocumentById,
  getDemoDocuments,
  getDemoManifest,
} from "@/lib/server/repo-data";

export async function GET(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get("id");
    if (id) {
      const doc = getDemoDocumentById(id);
      if (!doc) {
        return NextResponse.json(
          { error: `Sözleşme bulunamadı: ${id}` },
          { status: 404 }
        );
      }
      return NextResponse.json({ document: doc });
    }

    const manifest = getDemoManifest();
    const documents = getDemoDocuments();

    return NextResponse.json({
      manifest,
      documents,
      has_server_openai_key: Boolean(
        process.env.OPENAI_API_KEY &&
          process.env.OPENAI_API_KEY !== "your_api_key_here"
      ),
      has_external_backend: Boolean(process.env.CLAUSEGUARD_API_URL),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Veri okunamadı.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
