import type { Locale } from "./types";

export const COPY = {
  en: {
    brandSub: "Enterprise Legal Intelligence",
    nav: {
      overview: "Executive Overview",
      studio: "Contract Audit Studio",
      compare: "Pipeline Benchmark",
      dataset: "Corpus & CUAD",
      review: "Human Adjudication",
    },
    topbar: {
      searchPlaceholder: "Jump to matter, clause, or action…",
      newContract: "Upload Contract",
      demoMode: "Simulation Engine",
      liveMode: "Live OpenAI API",
    },
    overview: {
      overline: "ENTERPRISE CONTRACT RISK INTELLIGENCE • SWE015",
      titleStart: "Precision contract auditing",
      titleAccent: "grounded in verbatim evidence.",
      subtitle:
        "ClauseGuard parses PDF, DOCX, and TXT agreements with deterministic character offsets, executes three comparable LLM review pipelines side by side, explains risk exposure for your designated party, and drafts balanced redline counter-proposals.",
      ctaStudio: "Open Audit Studio",
      ctaUpload: "Ingest New Contract",
      ctaBenchmark: "Compare A / B / C Pipelines",
      kpiMatters: "Benchmark Corpus",
      kpiMattersSub: "6 Canonical Matters • 48 Clauses",
      kpiCuad: "CUAD SEC Corpus",
      kpiCuadSub: "20 Contracts • 820 QA Records",
      kpiPipelines: "Auditing Architectures",
      kpiPipelinesSub: "Single Prompt • Checklist • Critic",
      kpiIntegrity: "Schema Verification",
      kpiIntegritySub: "39/39 Automated Tests Passing",
      portfolioTitle: "Active Legal Matter Portfolio",
      portfolioSubtitle:
        "Select any contract from the repository corpus or ingest an external agreement to launch immediate multi-method auditing.",
      architectureTitle: "Three-Tier Analytical Pipeline",
    },
    studio: {
      sourceTitle: "Source Agreement",
      dossierTitle: "Risk Audit Dossier",
      warningsTitle: "Document Extraction Advisories",
      perspectiveLabel: "Reviewing Party",
      reanalyze: "Run Audit",
      analyzing: "Auditing…",
      allFilter: "All",
      riskyFilter: "Flagged",
      safeFilter: "Clear",
      criticFilter: "Critic Cleared",
      verifiedQuote: "Verbatim Grounded",
      unverifiedQuote: "Unverified Offset",
      counterProposal: "Counter-Proposal Redline",
      redlineTab: "Redline Diff",
      sideBySideTab: "Side-by-Side",
      cleanTab: "Clean Clause",
      copyClause: "Copy Clause",
      copied: "Copied",
      criticTrace: "Two-Stage Extractor → Critic Verification Log",
      acceptAction: "Accept Redline",
      flagAction: "Escalate to Counsel",
      dismissAction: "Dismiss",
      resolutionLabel: "Counsel Disposition",
      disclaimer:
        "Decision-support analysis only. ClauseGuard does not constitute legal representation or statutory safety certification.",
    },
    intake: {
      title: "Ingest Legal Agreement",
      subtitle:
        "Upload a PDF, DOCX, or UTF-8 TXT agreement, paste raw clauses, or load an English/Turkish reference contract.",
      tabUpload: "Upload Document",
      tabPaste: "Paste Agreement",
      tabSamples: "Reference Templates",
      dropTitle: "Drop agreement here or browse files",
      dropHint: "Supports text-based PDF, DOCX, and UTF-8 TXT up to 15 MB",
      securityNote:
        "Encrypted and image-only (OCR-required) PDFs are rejected deterministically to guarantee zero silent text loss.",
      pastePlaceholder:
        "Paste agreement text (Article 1, Section 2, or numbered headings are automatically segmented with character-level offsets)…",
      loadEnglishSample: "Load Enterprise SaaS MSA (English)",
      processBtn: "Extract & Audit Agreement",
      processingBtn: "Extracting Clauses…",
    },
    compare: {
      overline: "COMPARATIVE PIPELINE TELEMETRY",
      title: "Method A vs. Method B vs. Method C Benchmark",
      subtitle:
        "Controlled evaluation of Single Prompt (A), Chunked + Checklist (B), and Two-Stage Extractor + Critic (C) executed on the identical agreement, segmentation IDs, and party perspective.",
      matrixTitle: "Clause-Level Consensus & Divergence Matrix",
      telemetryTitle: "Latency, Token Footprint & Unit Economics",
    },
    dataset: {
      overline: "DATA GOVERNANCE & PROVENANCE",
      title: "Risk Taxonomy, CUAD SEC Corpus & Verification Ledger",
      subtitle:
        "Direct live telemetry from the repository's canonical data artifacts (`data/processed/`, `data/cuad/`, `data/labels/`, and `docs/verification.json`).",
    },
    review: {
      overline: "INDEPENDENT ANNOTATION PROTOCOL",
      title: "Blind Human Review & Adjudication Console",
      subtitle:
        "Structured dual-reviewer workflow compliant with `docs/annotation_guide.md`. AI draft labels remain concealed in Blind Mode; export reconciled annotations as `demo_risk_reviewed.jsonl`.",
    },
  },
  tr: {
    brandSub: "Kurumsal Hukuki Risk İstihbaratı",
    nav: {
      overview: "Yönetici Özeti",
      studio: "Sözleşme Denetim Stüdyosu",
      compare: "Yöntem Karşılaştırma",
      dataset: "Veri Seti & CUAD",
      review: "İnsan Uzlaştırma",
    },
    topbar: {
      searchPlaceholder: "Sözleşme, madde veya komut ara…",
      newContract: "Sözleşme Yükle",
      demoMode: "Simülasyon Motoru",
      liveMode: "Canlı OpenAI API",
    },
    overview: {
      overline: "KURUMSAL SÖZLEŞME RİSK İSTİHBARATI • SWE015",
      titleStart: "Kaynak kanıtıyla doğrulanmış",
      titleAccent: "kurumsal sözleşme denetimi.",
      subtitle:
        "ClauseGuard; PDF, DOCX ve TXT sözleşmelerini deterministik karakter ofsetleriyle ayrıştırır, üç farklı LLM denetim mimarisini yan yana çalıştırır, riskleri sade dille açıklar ve dengeli redline alternatifleri sunar.",
      ctaStudio: "Denetim Stüdyosunu Aç",
      ctaUpload: "Yeni Sözleşme Yükle",
      ctaBenchmark: "A / B / C Mimarilerini Kıyasla",
      kpiMatters: "Kıyaslama Veri Seti",
      kpiMattersSub: "6 Kanonik Sözleşme • 48 Madde",
      kpiCuad: "CUAD SEC Veri Seti",
      kpiCuadSub: "20 Sözleşme • 820 QA Kaydı",
      kpiPipelines: "Denetim Mimarisi",
      kpiPipelinesSub: "Tek Prompt • Kontrol • Eleştirmen",
      kpiIntegrity: "Şema Doğrulama",
      kpiIntegritySub: "39/39 Otomatik Test Geçti",
      portfolioTitle: "Aktif Sözleşme Portföyü",
      portfolioSubtitle:
        "Depodaki kanonik sözleşmelerden birini seçin veya yeni bir belge yükleyerek çok yöntemli risk denetimini başlatın.",
      architectureTitle: "Üç Katmanlı Analitik Mimari",
    },
    studio: {
      sourceTitle: "Kaynak Sözleşme Metni",
      dossierTitle: "Risk Denetim Dosyası",
      warningsTitle: "Belge Çıkarma Uyarıları",
      perspectiveLabel: "İncelenen Taraf",
      reanalyze: "Denetimi Çalıştır",
      analyzing: "Denetleniyor…",
      allFilter: "Tümü",
      riskyFilter: "Riskli",
      safeFilter: "Temiz",
      criticFilter: "Eleştirmen Eledi",
      verifiedQuote: "Birebir Doğrulandı",
      unverifiedQuote: "Ofset Doğrulanamadı",
      counterProposal: "Güvenli Karşı Öneri (Redline)",
      redlineTab: "Satır İçi Fark",
      sideBySideTab: "Yan Yana",
      cleanTab: "Temiz Madde",
      copyClause: "Kopyala",
      copied: "Kopyalandı",
      criticTrace: "İki Aşamalı Çıkarıcı → Eleştirmen Denetim Kaydı",
      acceptAction: "Öneriyi Onayla",
      flagAction: "Hukuka Yönlendir",
      dismissAction: "Kapat",
      resolutionLabel: "Hukuk İnceleme İlerlemesi",
      disclaimer:
        "Yalnızca karar destek analizidir. Hukuki danışmanlık veya yasal güvenlik sertifikası niteliği taşımaz.",
    },
    intake: {
      title: "Sözleşme İçe Aktar",
      subtitle:
        "PDF, DOCX veya UTF-8 TXT dosyası yükleyin, metin yapıştırın ya da hazır kurumsal şablonlardan birini açın.",
      tabUpload: "Dosya Yükle",
      tabPaste: "Metin Yapıştır",
      tabSamples: "Hazır Şablonlar",
      dropTitle: "Sözleşmeyi buraya bırakın veya dosya seçin",
      dropHint: "Metin tabanlı PDF, DOCX ve UTF-8 TXT (maks. 15 MB)",
      securityNote:
        "Şifreli ve metinsiz (OCR gerektiren) PDF dosyaları sessiz veri kaybını önlemek için deterministik olarak reddedilir.",
      pastePlaceholder:
        "Sözleşme metnini yapıştırın (Madde 1, Article 1 veya numaralı başlıklar otomatik segmente edilir)…",
      loadEnglishSample: "Kurumsal SaaS MSA Yükle (İngilizce)",
      processBtn: "Ayrıştır ve Denetle",
      processingBtn: "Maddeler Ayrıştırılıyor…",
    },
    compare: {
      overline: "KARŞILAŞTIRMALI MİMARİ TELEMETRİSİ",
      title: "Yöntem A vs. Yöntem B vs. Yöntem C Kıyaslaması",
      subtitle:
        "Aynı sözleşme, aynı madde kimlikleri ve aynı taraf perspektifi üzerinde Tek Prompt (A), Parçalı Kontrol Listesi (B) ve Çıkarıcı + Eleştirmen (C) değerlendirmesi.",
      matrixTitle: "Madde Bazlı Uzlaşı ve Ayrışma Matrisi",
      telemetryTitle: "Gecikme, Token Kullanımı ve Birim Maliyet",
    },
    dataset: {
      overline: "VERİ YÖNETİŞİMİ VE KAYNAK İZLENEBİLİRLİĞİ",
      title: "Risk Taksonomisi, CUAD SEC Veri Seti ve Doğrulama Kaydı",
      subtitle:
        "Reponun gerçek kanonik veri dosyalarından (`data/processed/`, `data/cuad/`, `data/labels/`, `docs/verification.json`) canlı okunan denetim görünümü.",
    },
    review: {
      overline: "BAĞIMSIZ ETİKETLEME PROTOKOLÜ",
      title: "Kör İnsan İnceleme ve Uzlaştırma Konsolu",
      subtitle:
        "`docs/annotation_guide.md` rehberine uygun iki değerlendiricili kör inceleme arayüzü. Kararları `demo_risk_reviewed.jsonl` biçiminde dışa aktarın.",
    },
  },
} as const;

export function getCopy(locale: Locale) {
  return COPY[locale];
}
