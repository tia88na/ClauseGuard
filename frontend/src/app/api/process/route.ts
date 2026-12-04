import { NextRequest, NextResponse } from "next/server";
import {
  ExtractionError,
  processTextTS,
  processUploadedBuffer,
} from "@/lib/server/processor";

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") ?? "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file");
      const language = String(formData.get("language") ?? "auto");

      if (!file || !(file instanceof File)) {
        return NextResponse.json(
          { error: "Please upload a valid PDF, DOCX, or UTF-8 TXT agreement." },
          { status: 400 }
        );
      }

      if (file.size > 15 * 1024 * 1024) {
        return NextResponse.json(
          { error: "File size exceeds the 15 MB enterprise ingestion limit." },
          { status: 413 }
        );
      }

      const arrayBuf = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      const doc = await processUploadedBuffer(buffer, file.name, language);
      return NextResponse.json({ document: doc });
    }

    // JSON pasted text submission
    const body = (await req.json()) as {
      text?: string;
      source_name?: string;
      language?: string;
      max_chars?: number;
    };

    if (!body.text || !body.text.trim()) {
      return NextResponse.json(
        { error: "Please provide contract text to extract and audit." },
        { status: 400 }
      );
    }

    const doc = processTextTS(body.text, {
      sourceName: body.source_name || "pasted_agreement.txt",
      language: body.language || "auto",
      maxChars: body.max_chars || 2000,
    });

    return NextResponse.json({ document: doc });
  } catch (err: unknown) {
    if (err instanceof ExtractionError) {
      return NextResponse.json({ error: err.message }, { status: 422 });
    }
    const message =
      err instanceof Error ? err.message : "Failed to extract document.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
