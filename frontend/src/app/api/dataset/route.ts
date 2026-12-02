import { NextRequest, NextResponse } from "next/server";
import {
  getCuadDocumentDetail,
  getCuadManifest,
  getCuadSummaries,
  getDemoDocuments,
  getDemoDraftLabels,
  getDemoManifest,
  getHumanReviewTemplate,
  getVerificationSnapshot,
} from "@/lib/server/repo-data";

export async function GET(req: NextRequest) {
  try {
    const cuadId = req.nextUrl.searchParams.get("cuad");
    if (cuadId) {
      const detail = getCuadDocumentDetail(cuadId);
      if (!detail) {
        return NextResponse.json(
          { error: `CUAD belgesi bulunamadı: ${cuadId}` },
          { status: 404 }
        );
      }
      return NextResponse.json({ cuad_document: detail });
    }

    return NextResponse.json({
      demo_manifest: getDemoManifest(),
      demo_documents: getDemoDocuments(),
      draft_labels: getDemoDraftLabels(),
      review_template: getHumanReviewTemplate(),
      cuad_manifest: getCuadManifest(),
      cuad_summaries: getCuadSummaries(),
      verification: getVerificationSnapshot(),
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Veri seti bilgileri yüklenemedi.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
