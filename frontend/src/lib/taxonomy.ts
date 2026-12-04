import type { AnalysisMethodId, RiskCategoryId } from "./types";

export interface RiskCategoryMeta {
  id: RiskCategoryId;
  label_tr: string;
  label_en: string;
  short_tr: string;
  short_en: string;
  description_tr: string;
  description_en: string;
  severity: "high" | "medium";
  accent: string;
  badgeBg: string;
  badgeBorder: string;
  badgeText: string;
}

const HIGH_BADGE = {
  badgeBg: "badge-risk",
  badgeBorder: "",
  badgeText: "",
  accent: "#e11d48",
};

const MED_BADGE = {
  badgeBg: "badge-warn",
  badgeBorder: "",
  badgeText: "",
  accent: "#d97706",
};

export const RISK_TAXONOMY: Record<RiskCategoryId, RiskCategoryMeta> = {
  unilateral_change: {
    id: "unilateral_change",
    label_tr: "Tek Taraflı Değişiklik",
    label_en: "Unilateral Modification",
    short_tr: "Tek Taraflı Artış",
    short_en: "Unilateral Change",
    description_tr:
      "Tek taraflı, sınırı belirsiz bedel veya koşul değişikliği yetkisi.",
    description_en:
      "Unilateral authority to alter pricing or commercial terms without objective caps or mutual consent.",
    severity: "high",
    ...HIGH_BADGE,
  },
  unconditional_forfeiture: {
    id: "unconditional_forfeiture",
    label_tr: "Koşulsuz El Koyma / İadesizlik",
    label_en: "Unconditional Forfeiture",
    short_tr: "Koşulsuz Tutma",
    short_en: "Forfeiture",
    description_tr:
      "İfa edilmiş yükümlülüklere veya alınmayan hizmete rağmen bedel/teminatın koşulsuz tutulması.",
    description_en:
      "Unconditional retention of security deposits or prepaid fees despite full performance or undelivered services.",
    severity: "high",
    ...HIGH_BADGE,
  },
  unlimited_liability: {
    id: "unlimited_liability",
    label_tr: "Sınırsız Sorumluluk",
    label_en: "Uncapped Liability",
    short_tr: "Sınırsız Zarar",
    short_en: "Uncapped Liability",
    description_tr:
      "Kusur, konu veya tutar bakımından geniş ve üst sınırsız tazminat sorumluluğu.",
    description_en:
      "Broad, uncapped indemnification or damages exposure regardless of fault, causation, or financial ceiling.",
    severity: "high",
    ...HIGH_BADGE,
  },
  disproportionate_penalty: {
    id: "disproportionate_penalty",
    label_tr: "Orantısız Cezai Şart",
    label_en: "Disproportionate Penalty",
    short_tr: "Orantısız Ceza",
    short_en: "Liquidated Penalty",
    description_tr:
      "Küçük ihlallere yüksek sabit ceza tutarı ve toplam üst sınır yokluğu.",
    description_en:
      "Severe fixed liquidated penalties triggered by minor breaches with no aggregate liability ceiling.",
    severity: "high",
    ...HIGH_BADGE,
  },
  broad_ip_transfer: {
    id: "broad_ip_transfer",
    label_tr: "Geniş Fikri Mülkiyet Devri",
    label_en: "Overbroad IP Assignment",
    short_tr: "Aşırı FM Devri",
    short_en: "Broad IP Transfer",
    description_tr:
      "Sözleşmeyle ilgisiz, önceki veya bağımsız gelecekteki fikri çalışmaların da devri.",
    description_en:
      "Uncompensated assignment of pre-existing background IP or independent future works unrelated to the engagement.",
    severity: "high",
    ...HIGH_BADGE,
  },
  mandatory_disclosure_block: {
    id: "mandatory_disclosure_block",
    label_tr: "Zorunlu Açıklama Engeli",
    label_en: "Compelled Disclosure Block",
    short_tr: "Yasal İstisna Yok",
    short_en: "No Legal Carve-Out",
    description_tr:
      "Mahkeme veya yetkili makam talepleri gibi zorunlu açıklamalara dahi istisna bırakmayan yasak.",
    description_en:
      "Absolute confidentiality restriction lacking standard carve-outs for statutory or court-compelled disclosures.",
    severity: "high",
    ...HIGH_BADGE,
  },
  blanket_waiver: {
    id: "blanket_waiver",
    label_tr: "Kapsamlı Peşin Feragat",
    label_en: "Blanket Rights Waiver",
    short_tr: "Peşin Feragat",
    short_en: "Blanket Waiver",
    description_tr:
      "İtiraz, inceleme, talep veya ağır kusur sorumluluğundan kapsamlı peşin feragat.",
    description_en:
      "Advance waiver of legal remedies, invoice audit rights, or liability for gross negligence.",
    severity: "high",
    ...HIGH_BADGE,
  },
  open_ended_payment: {
    id: "open_ended_payment",
    label_tr: "Süresiz / Belirsiz Ödeme",
    label_en: "Open-Ended Payment",
    short_tr: "Belirsiz Ödeme",
    short_en: "Indefinite Payment",
    description_tr:
      "Ödeme yükümlülüğünün bitiş tarihinin olmaması veya tahsilat bekleme süresinin belirsizliği.",
    description_en:
      "Perpetual payment obligation without an end date or unbounded pay-if-paid collection contingency.",
    severity: "medium",
    ...MED_BADGE,
  },
  asymmetric_termination: {
    id: "asymmetric_termination",
    label_tr: "Asimetrik Fesih Hakkı",
    label_en: "Asymmetric Termination",
    short_tr: "Asimetrik Fesih",
    short_en: "One-Sided Exit",
    description_tr:
      "Bir tarafa derhal sona erdirme yetkisi tanınırken diğer tarafa çıkış hakkı kapatılması.",
    description_en:
      "Immediate unilateral termination right for one party paired with a complete lock-in for the counterparty.",
    severity: "high",
    ...HIGH_BADGE,
  },
  unrestricted_access: {
    id: "unrestricted_access",
    label_tr: "Sınırsız Denetim / Veri Erişimi",
    label_en: "Unrestricted Audit Access",
    short_tr: "Sınırsız Erişim",
    short_en: "Unbounded Audit",
    description_tr:
      "Denetim gerekçesiyle proje dışı özel hesap, yazışma ve dosyalara sınırsız erişim.",
    description_en:
      "Invasive audit authority extending beyond contract scope to private accounts and unrelated records.",
    severity: "high",
    ...HIGH_BADGE,
  },
  overbroad_noncompete: {
    id: "overbroad_noncompete",
    label_tr: "Aşırı Geniş Rekabet Yasağı",
    label_en: "Overbroad Non-Compete",
    short_tr: "Geniş Rekabet Kısıtı",
    short_en: "Broad Non-Compete",
    description_tr:
      "Faaliyet alanı, süre ve coğrafya bakımından aşırı geniş ve süresiz rekabet kısıtı.",
    description_en:
      "Perpetual, worldwide, or scope-unbounded competitive restraint covering unrelated commercial activities.",
    severity: "high",
    ...HIGH_BADGE,
  },
  unbounded_scope: {
    id: "unbounded_scope",
    label_tr: "Sınırsız Kapsam / Ek İş",
    label_en: "Unbounded Work Scope",
    short_tr: "Sınırsız Ek İş",
    short_en: "Unbounded Scope",
    description_tr:
      "Ek iş ve revizyon taleplerinin ücret, süre veya adet sınırı olmaksızın zorunlu tutulması.",
    description_en:
      "Obligation to deliver unlimited free revisions or out-of-scope additions without schedule or fee limits.",
    severity: "medium",
    ...MED_BADGE,
  },
};

export const RISK_CATEGORY_LIST: RiskCategoryMeta[] =
  Object.values(RISK_TAXONOMY);

/**
 * Executive English metadata for the 6 canonical Turkish corpus contracts
 * so international reviewers can navigate matters effortlessly while keeping
 * the canonical source text and character offsets 100% unaltered.
 */
export const DEMO_MATTER_LABELS: Record<
  string,
  {
    title_en: string;
    category_en: string;
    perspective_en: string;
    highlight_note_en?: string;
  }
> = {
  saas_en_01: {
    title_en: "Enterprise SaaS & DPA Agreement (EN Demo · saas_en_01)",
    category_en: "SaaS / Data Processing",
    perspective_en: "Customer",
    highlight_note_en: "English PDF · Critic Hard Negative (Art. 3)",
  },
  lease_en_01: {
    title_en: "Residential Lease Agreement (EN Demo · lease_en_01)",
    category_en: "Real Estate / Lease",
    perspective_en: "Tenant",
    highlight_note_en: "English PDF · 3 Planted Risks",
  },
  nda_en_01: {
    title_en: "Technical Evaluation NDA (EN Demo · nda_en_01)",
    category_en: "Confidentiality / NDA",
    perspective_en: "Receiving Party",
    highlight_note_en: "English PDF · 3 Planted Risks",
  },
  kira_01: {
    title_en: "Residential Lease Agreement (TR Corpus · kira_01)",
    category_en: "Real Estate / Lease",
    perspective_en: "Tenant",
  },
  nda_01: {
    title_en: "Technical Evaluation NDA (TR Corpus · nda_01)",
    category_en: "Confidentiality / NDA",
    perspective_en: "Receiving Party",
  },
  hizmet_01: {
    title_en: "Software Maintenance Agreement (TR Corpus · hizmet_01)",
    category_en: "SaaS / Maintenance",
    perspective_en: "Client",
  },
  kira_02: {
    title_en: "Commercial Workspace Lease (TR Corpus · kira_02)",
    category_en: "Real Estate / Lease",
    perspective_en: "Tenant",
    highlight_note_en: "Hard Negative (Clause 2)",
  },
  nda_02: {
    title_en: "Design Confidentiality Agreement (TR Corpus · nda_02)",
    category_en: "Confidentiality / NDA",
    perspective_en: "Receiving Party",
    highlight_note_en: "Hard Negative (Clause 4)",
  },
  hizmet_02: {
    title_en: "Content Production Services (TR Corpus · hizmet_02)",
    category_en: "Professional Services",
    perspective_en: "Service Provider",
  },
};

export interface MethodMeta {
  id: AnalysisMethodId;
  code: string;
  name_tr: string;
  name_en: string;
  short_tr: string;
  short_en: string;
  tagline_tr: string;
  tagline_en: string;
  description_tr: string;
  description_en: string;
  badge: string;
}

export const METHODS_META: Record<AnalysisMethodId, MethodMeta> = {
  A: {
    id: "A",
    code: "Method A",
    name_tr: "Yöntem A — Tek Prompt",
    name_en: "Method A — Single Prompt",
    short_tr: "Tek Prompt",
    short_en: "Single Prompt",
    tagline_tr: "Hızlı Temel Hat",
    tagline_en: "Baseline Architecture",
    description_tr:
      "Tüm sözleşme tek bir bağlam penceresinde (normalized_text) modele gönderilir. Düşük gecikme ve düşük maliyet sunar; ancak uzun metinlerde istisna ve olumsuzluk nüanslarını kaçırabilir.",
    description_en:
      "Submits the complete normalized agreement in one inference pass. Delivers minimal latency and unit cost, but exhibits attention dilution on secondary obligations and negation clauses.",
    badge: "Single-Pass",
  },
  B: {
    id: "B",
    code: "Method B",
    name_tr: "Yöntem B — Parçalı + Kontrol Listesi",
    name_en: "Method B — Chunked + Checklist",
    short_tr: "Parçalı + Kontrol",
    short_en: "Chunked + Checklist",
    tagline_tr: "Yüksek Duyarlılık",
    tagline_en: "High-Recall Screening",
    description_tr:
      "Aynı clause_id altındaki parça grupları 12 kategorilik risk kontrol listesi rehberliğinde ayrı ayrı değerlendirilir. Risk yakalama oranı yüksektir; ancak doğrulama aşaması olmadığından zor negatiflerde yanlış pozitif üretebilir.",
    description_en:
      "Audits grouped clause chunks individually against the 12-point risk checklist. Maximizes clause-level recall, though without a verification pass it remains susceptible to keyword-triggered false positives.",
    badge: "Checklist",
  },
  C: {
    id: "C",
    code: "Method C",
    name_tr: "Yöntem C — Çıkarıcı + Eleştirmen",
    name_en: "Method C — Extractor + Critic",
    short_tr: "Çıkarıcı + Eleştirmen",
    short_en: "Extractor + Critic",
    tagline_tr: "Önerilen Çift Aşamalı Mimari",
    tagline_en: "Institutional Two-Stage Verification",
    description_tr:
      "İki aşamalı doğrulama hattı: Çıkarıcı aday riskleri ve kanıt alıntılarını belirler; Eleştirmen (Critic) her alıntıyı ham metinde doğrular, olumsuzluk/istisna cümlelerini denetler, yanlış pozitifleri eler ve dengeli alternatif metin önerir.",
    description_en:
      "Two-stage verification pipeline: the Extractor isolates candidate risks and verbatim quotes; the Critic cross-checks every quote against raw_text, audits negations and carve-outs, eliminates false positives, and refines counter-proposals.",
    badge: "Recommended",
  },
};

/**
 * Python Unicode code-point slicing equivalent to `raw_text[start:end]`
 * in `src/data/processing.py`. Prevents UTF-16 surrogate drift in JS.
 */
export function sliceByCodePoints(
  text: string,
  start: number,
  end: number
): string {
  const chars = Array.from(text);
  return chars.slice(Math.max(0, start), Math.min(chars.length, end)).join("");
}

export function codePointLength(text: string): number {
  return Array.from(text).length;
}

export interface DiffToken {
  type: "equal" | "delete" | "insert";
  value: string;
}

/**
 * Word-level LCS diff for inline redline comparison between original clause and counter-proposal.
 */
export function computeWordDiff(
  original: string,
  proposed: string
): DiffToken[] {
  const a = original.trim().split(/(\s+)/).filter(Boolean);
  const b = proposed.trim().split(/(\s+)/).filter(Boolean);
  const m = a.length;
  const n = b.length;

  if (m * n > 250000) {
    return [
      { type: "delete", value: original },
      { type: "insert", value: proposed },
    ];
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0)
  );
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i].toLowerCase() === b[j].toLowerCase()) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const rawTokens: DiffToken[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i].toLowerCase() === b[j].toLowerCase()) {
      rawTokens.push({ type: "equal", value: b[j] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      rawTokens.push({ type: "delete", value: a[i] });
      i++;
    } else {
      rawTokens.push({ type: "insert", value: b[j] });
      j++;
    }
  }
  while (i < m) rawTokens.push({ type: "delete", value: a[i++] });
  while (j < n) rawTokens.push({ type: "insert", value: b[j++] });

  const merged: DiffToken[] = [];
  for (const tok of rawTokens) {
    const prev = merged[merged.length - 1];
    if (prev && prev.type === tok.type) {
      prev.value += tok.value;
    } else {
      merged.push({ ...tok });
    }
  }
  return merged;
}

export function cn(...inputs: Array<string | false | null | undefined>): string {
  return inputs.filter(Boolean).join(" ");
}
