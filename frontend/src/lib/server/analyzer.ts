import type {
  AnalysisMethodId,
  AnalysisResponse,
  ClauseChunk,
  ClauseRiskFinding,
  EvidenceSpan,
  MethodRunResult,
  ProcessedDocument,
  RiskCategoryId,
} from "../types";
import { METHODS_META, RISK_TAXONOMY } from "../taxonomy";
import { getRuntimeEnv } from "./env";
import { analyzeViaFastApi, checkFastApiHealth } from "./fastapi-bridge";

const GEMINI_OPENAI_COMPAT_URL =
  "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
const OPENAI_CHAT_URL = "https://api.openai.com/v1/chat/completions";

const MODEL_PRICING_PER_1M: Record<string, [number, number]> = {
  "gemini-3.8-flash": [0.15, 0.6],
  "gemini-3.5-flash-lite": [0.075, 0.3],
  "gemini-2.5-flash": [0.15, 0.6],
  "gemini-2.5-flash-lite": [0.1, 0.4],
  "gemini-2.0-flash": [0.1, 0.4],
  "gemini-2.0-flash-lite": [0.075, 0.3],
  "gpt-4o-mini": [0.15, 0.6],
  "gpt-4o": [2.5, 10.0],
  "gpt-4.1-mini": [0.4, 1.6],
};

function estimateModelCostUsd(
  model: string,
  promptTokens: number,
  completionTokens: number
): number {
  const [inRate, outRate] = MODEL_PRICING_PER_1M[model] ??
    (model.toLowerCase().includes("lite") ? [0.075, 0.3] : [0.15, 0.6]);
  return Number(
    ((promptTokens * inRate + completionTokens * outRate) / 1_000_000).toFixed(
      6
    )
  );
}

interface GroupedClause {
  clause_id: string;
  clause_index: number;
  kind: "preamble" | "clause" | "paragraph";
  heading: string | null;
  parts: ClauseChunk[];
  full_raw_text: string;
  full_text: string;
  char_start: number;
  char_end: number;
}

export function groupClauses(doc: ProcessedDocument): GroupedClause[] {
  const map = new Map<string, GroupedClause>();
  for (const part of doc.clauses) {
    const existing = map.get(part.clause_id);
    if (!existing) {
      map.set(part.clause_id, {
        clause_id: part.clause_id,
        clause_index: part.clause_index,
        kind: part.kind,
        heading: part.heading,
        parts: [part],
        full_raw_text: part.raw_text,
        full_text: part.text,
        char_start: part.char_start,
        char_end: part.char_end,
      });
    } else {
      existing.parts.push(part);
      existing.full_raw_text += "\n" + part.raw_text;
      existing.full_text += " " + part.text;
      existing.char_end = Math.max(existing.char_end, part.char_end);
    }
  }
  return Array.from(map.values()).sort((a, b) => a.clause_index - b.clause_index);
}

/**
 * Verifies an evidence quote against the document's `raw_text` using Python Unicode code-point offsets.
 */
function locateEvidenceInRawText(
  rawText: string,
  quote: string,
  preferredStart?: number,
  preferredEnd?: number
): { verified: boolean; span: EvidenceSpan | null } {
  const cleanQuote = quote.trim();
  if (!cleanQuote) return { verified: false, span: null };

  // Build UTF-16 -> code point index conversion
  const utf16ToCp = (utf16Idx: number): number => {
    let cp = 0;
    let u = 0;
    for (const ch of rawText) {
      if (u >= utf16Idx) break;
      u += ch.length;
      cp += 1;
    }
    return cp;
  };

  // Direct verbatim match
  const directIdx = rawText.indexOf(cleanQuote);
  if (directIdx !== -1) {
    const start = utf16ToCp(directIdx);
    const end = start + Array.from(cleanQuote).length;
    return {
      verified: true,
      span: { start, end, text: cleanQuote },
    };
  }

  // Fallback: strip heading prefix if quote is inside the clause body
  if (
    preferredStart !== undefined &&
    preferredEnd !== undefined &&
    preferredEnd > preferredStart
  ) {
    const chars = Array.from(rawText);
    const clauseRaw = chars.slice(preferredStart, preferredEnd).join("");
    const bodyStartRel = clauseRaw.indexOf("\n");
    if (bodyStartRel !== -1) {
      const bodyRaw = clauseRaw.slice(bodyStartRel + 1).trim();
      if (bodyRaw) {
        const bodyIdx = rawText.indexOf(bodyRaw);
        if (bodyIdx !== -1) {
          const start = utf16ToCp(bodyIdx);
          const end = start + Array.from(bodyRaw).length;
          return {
            verified: true,
            span: { start, end, text: bodyRaw },
          };
        }
      }
    }
  }

  return { verified: false, span: null };
}

interface CuratedClauseSpec {
  risk_categories: RiskCategoryId[];
  severity: "high" | "medium";
  evidence_quote: string;
  explanation_tr: string;
  safer_alternative_tr: string;
  explanation_en: string;
  safer_alternative_en: string;
  critic_note_tr: string;
  critic_note_en: string;
  missedByMethodA?: boolean;
}

interface HardNegativeSpec {
  falsePositiveCategory: RiskCategoryId;
  falsePositiveQuote: string;
  falsePositiveExplanationTr: string;
  falsePositiveExplanationEn: string;
  criticRejectNoteTr: string;
  criticRejectNoteEn: string;
  triggeredByMethodA?: boolean;
  triggeredByMethodB?: boolean;
}

/**
 * Rich plain-language explanations & safer alternative clauses for the 6 synthetic Turkish demo contracts.
 * Note: Used strictly for transparent Demo Simulation mode when no LLM API key is active.
 */
const CURATED_RISKS: Record<string, CuratedClauseSpec> = {
  // kira_01
  "doc_e6e48622169b90d119df:c0004": {
    risk_categories: ["unilateral_change"],
    severity: "high",
    evidence_quote:
      "Kiraya veren, kira bedelini herhangi bir gerekçe göstermeden istediği tarihte ve istediği oranda tek taraflı artırabilir.",
    explanation_tr:
      "Kiracı açısından ciddi bütçe öngörülemezliği yaratır. Kiraya verene hiçbir nesnel endeks, yıllık dönem veya yasal tavan olmadan, dilediği tarihte sınırsız artış yetkisi tanınmaktadır.",
    safer_alternative_tr:
      "Kira bedeli yılda en fazla bir kez, sözleşme yenileme tarihinde ve yasal üst sınırı aşmamak kaydıyla TÜFE on iki aylık ortalaması esas alınarak tarafların yazılı bildirimiyle güncellenir.",
    explanation_en:
      "Creates severe financial unpredictability for the tenant. The landlord is granted unrestricted power to increase rent at any time and by any percentage without objective caps.",
    safer_alternative_en:
      "Rent may be adjusted at most once per year on the renewal date, capped by the statutory CPI twelve-month average, with at least 30 days' prior written notice.",
    critic_note_tr:
      "Alıntı ham metinde [446:567] aralığında birebir doğrulandı. İstisna veya üst sınır hükmü bulunmadığı teyit edildi.",
    critic_note_en:
      "Quote verified verbatim in raw_text [446:567]. Confirmed absence of any statutory cap or notice exception.",
  },
  "doc_e6e48622169b90d119df:c0006": {
    risk_categories: ["unconditional_forfeiture"],
    severity: "high",
    evidence_quote:
      "Kiracı sözleşme sonunda bütün yükümlülüklerini yerine getirmiş olsa bile verilen teminatın tamamı kiraya verene kalır; iade talep edilemez.",
    explanation_tr:
      "Teminat (depozito) güvence niteliğini kaybederek fiili bir ek ücrete dönüşmektedir. Kiracı tüm borçlarını eksiksiz ödese ve konutu hasarsız teslim etse dahi teminatı geri alamamaktadır.",
    safer_alternative_tr:
      "Sözleşme sonunda konut teslim tutanağıyla olağan yıpranma dışında hasarsız iade edildiğinde ve ödenmemiş kira/yan gider borcu bulunmadığında, teminat tutarı en geç 15 iş günü içinde kiracıya eksiksiz iade edilir.",
    explanation_en:
      "Converts the security deposit into a non-refundable fee. Even upon complete performance and damage-free return of the premises, the tenant forfeits the entire deposit.",
    safer_alternative_en:
      "Upon termination and handover without damage beyond normal wear and tear, and settlement of due charges, the security deposit shall be refunded in full to the tenant within 15 business days.",
    critic_note_tr:
      "Alıntı [738:877] konumunda doğrulandı. 'Bütün yükümlülüklerini yerine getirmiş olsa bile' ifadesi koşulsuz el koymayı kesinleştirmektedir.",
    critic_note_en:
      "Quote verified at [738:877]. Conditional forfeiture despite full performance confirms high risk.",
  },
  "doc_e6e48622169b90d119df:c0008": {
    risk_categories: ["unlimited_liability"],
    severity: "high",
    evidence_quote:
      "Kiracı, kendi kusuru bulunmasa bile binada ve çevrede oluşan her türlü zararı tutar sınırı olmaksızın ödemeyi kabul eder.",
    explanation_tr:
      "Kiracıya kendi kontrolü ve kusuru dışındaki bina/çevre hasarları (doğal afet, üçüncü kişi eylemi, yapısal arıza) için dahi sınırsız mali sorumluluk yüklenmektedir.",
    safer_alternative_tr:
      "Kiracı, yalnızca kendi kusuru veya ağır ihmali sonucu kiralanan konutta meydana gelen ve ortak tutanakla belgelenen doğrudan zararlardan sorumludur; olağan yıpranma ve bina dışı yapısal hasarlar bu kapsam dışındadır.",
    explanation_en:
      "Imposes strict, uncapped liability on the tenant for any building or surrounding damage even without fault or causation.",
    safer_alternative_en:
      "The tenant is liable solely for direct, documented damages to the leased unit caused by the tenant's own fault or negligence, excluding normal wear and tear and structural building defects.",
    critic_note_tr:
      "Alıntı [1040:1161] konumunda doğrulandı. Kusur şartı ve üst sınır bulunmadığı için yüksek risk onaylandı.",
    critic_note_en:
      "Quote verified at [1040:1161]. Confirmed no-fault, uncapped scope.",
  },

  // nda_01
  "doc_c02d5cdce582f5e63c64:c0005": {
    risk_categories: ["disproportionate_penalty"],
    severity: "high",
    evidence_quote:
      "En küçük bildirim gecikmesinde dahi bilgiyi alan, zarar oluşup oluşmadığına bakılmaksızın her olay için 5.000.000 TL öder; toplam tutara üst sınır uygulanmaz.",
    explanation_tr:
      "Fiili bir zarar doğmayan basit idari gecikmeler için dahi olay başına 5.000.000 TL sabit ceza ve üst sınırsız birikim öngörülmektedir. Bilgiyi alan taraf için orantısız iflas riski doğurur.",
    safer_alternative_tr:
      "Esaslı gizlilik ihlali halinde, ispatlanan doğrudan zararların tazmini esastır; taraflarca kararlaştırılacak herhangi bir cezai şart makul bir tutarla ve toplamda sözleşme değerini aşmayacak üst sınırla sınırlandırılır.",
    explanation_en:
      "Triggers a massive 5,000,000 TL fixed penalty per occurrence even for minor administrative delays with zero actual harm and no aggregate liability cap.",
    safer_alternative_en:
      "Remedies for material breach of confidentiality shall be limited to proven direct damages, subject to a reasonable, mutually agreed aggregate cap, with a 10-business-day cure window for minor notice delays.",
    critic_note_tr:
      "Alıntı [575:733] aralığında doğrulandı. 'Zarar oluşup oluşmadığına bakılmaksızın' ve 'üst sınır uygulanmaz' ifadeleri yüksek riski doğruluyor.",
    critic_note_en:
      "Quote verified at [575:733]. Zero-harm trigger + uncapped cumulative penalty confirmed.",
  },
  "doc_c02d5cdce582f5e63c64:c0007": {
    risk_categories: ["broad_ip_transfer"],
    severity: "high",
    evidence_quote:
      "Bilgiyi alanın bu görüşmeden önce geliştirdiği tüm yazılımların ve ileride bağımsız geliştireceği eserlerin mülkiyeti, herhangi bir bedel ödenmeden paylaşana geçer.",
    explanation_tr:
      "Yalnızca bir değerlendirme gizlilik sözleşmesi (NDA) kapsamında, alıcının geçmişte ürettiği tüm yazılımlara ve gelecekteki bağımsız projelerine bedelsiz el konulması anlamına gelir.",
    safer_alternative_tr:
      "Tarafların görüşme öncesinde sahip olduğu mevcut fikri mülkiyet hakları ile bu sözleşme kapsamındaki gizli bilgileri kullanmadan bağımsız olarak geliştirdikleri eserler ilgili tarafın kendi mülkiyetinde kalır.",
    explanation_en:
      "Under a mere evaluation NDA, confiscates all pre-existing background software and unrelated future independent works of the receiving party without payment.",
    safer_alternative_en:
      "Each party retains exclusive ownership of its pre-existing intellectual property and any works independently developed without reference to the other party's Confidential Information.",
    critic_note_tr:
      "Alıntı [906:1070] aralığında doğrulandı. Önceki ve bağımsız gelecek eserlerin bedelsiz devri teyit edildi.",
    critic_note_en:
      "Quote verified at [906:1070]. Confirmed transfer of background and independent future IP.",
  },
  "doc_c02d5cdce582f5e63c64:c0008": {
    risk_categories: ["mandatory_disclosure_block"],
    severity: "high",
    evidence_quote:
      "Bilgiyi alan, yetkili makam tarafından açıklama yapması zorunlu tutulsa bile hiçbir bilgi açıklayamaz ve hiçbir istisnadan yararlanamaz.",
    explanation_tr:
      "Mahkeme kararı veya yasal zorunluluk halinde bile bilgi paylaşımını yasaklayarak alıcıyı hukuki yükümlülük ile sözleşme ihlali arasında imkansız bir ikilemde bırakır.",
    safer_alternative_tr:
      "Bilgiyi alan, kanun, mahkeme kararı veya yetkili kamu kurumunun bağlayıcı talebi gereği açıklama yapmak zorunda kalırsa, hukuken izin verildiği ölçüde paylaşana önceden yazılı bildirimde bulunarak yalnızca zorunlu asgari bilgiyi paylaşabilir.",
    explanation_en:
      "Prohibits disclosure even when legally compelled by a court or regulatory authority, trapping the recipient between violating the law or breaching the NDA.",
    safer_alternative_en:
      "The receiving party may disclose Confidential Information to the minimum extent required by law or court order, provided it gives prompt prior written notice where legally permitted.",
    critic_note_tr:
      "Alıntı [1097:1233] aralığında doğrulandı. Madde 2'deki kamuya açık bilgi istisnasının zorunlu yasal açıklamayı kapsamadığı kontrol edildi.",
    critic_note_en:
      "Quote verified at [1097:1233]. Cross-checked Clause 2 exceptions; no legal-compulsion carve-out exists.",
    missedByMethodA: true,
  },

  // hizmet_01
  "doc_f6ed2ba1a358c0bafd60:c0004": {
    risk_categories: ["unilateral_change"],
    severity: "high",
    evidence_quote:
      "Sağlayıcı, bakım ücretine dilediği anda gerekçesiz ek bedel koyabilir. Müşteri ek bedeli reddedemez ve sözleşmeyi bu nedenle sona erdiremez.",
    explanation_tr:
      "Müşteri, sağlayıcının tek taraflı ve sınırsız fiyat artışlarını kabul etmeye zorlanmakta; artış nedeniyle sözleşmeden çıkma hakkı dahi elinden alınmaktadır.",
    safer_alternative_tr:
      "Bakım ücretinde değişiklik yalnızca yıllık yenileme dönemlerinde, önceden belirlenen nesnel endeks çerçevesinde ve en az 30 gün önceden bildirilerek yapılabilir. Müşteri yeni ücreti kabul etmemesi halinde cezasız fesih hakkına sahiptir.",
    explanation_en:
      "Locks the customer into arbitrary, unjustified fee surcharges while stripping away both the right to object and the right to terminate.",
    safer_alternative_en:
      "Maintenance fees may only be adjusted at annual renewal based on an agreed index with 30 days' written notice; if the customer declines, they may terminate without penalty.",
    critic_note_tr:
      "Alıntı [396:536] aralığında doğrulandı. Hem tek taraflı ek ücret hem fesih yasağı teyit edildi.",
    critic_note_en:
      "Quote verified at [396:536]. Confirmed unilateral surcharge coupled with termination lockout.",
  },
  "doc_f6ed2ba1a358c0bafd60:c0006": {
    risk_categories: ["unconditional_forfeiture"],
    severity: "high",
    evidence_quote:
      "Sağlayıcı hizmeti hiçbir gerekçe göstermeden hemen durdurabilir. Bu durumda henüz verilmeyen hizmetler için ödenmiş bütün bedeller de sağlayıcıda kalır.",
    explanation_tr:
      "Sağlayıcı tek taraflı olarak hizmeti kesse bile, müşterinin gelecek dönemler için peşin ödediği ancak hiç almadığı hizmet bedelleri iade edilmemektedir.",
    safer_alternative_tr:
      "Sağlayıcı sözleşmeyi haklı sebep olmaksızın ancak en az 30 gün önceden yazılı bildirimle sona erdirebilir. Sona erme halinde, henüz ifa edilmemiş dönemlere ilişkin peşin ödenen bedeller kıstelyevm esasıyla 15 gün içinde müşteriye iade edilir.",
    explanation_en:
      "Allows the provider to halt service immediately without cause while keeping all prepaid fees for undelivered future periods.",
    safer_alternative_en:
      "Termination for convenience by the provider requires 30 days' written notice and a prompt pro-rata refund of all prepaid fees covering unused service periods within 15 days.",
    critic_note_tr:
      "Alıntı [685:837] aralığında doğrulandı. İfa edilmemiş peşin bedellerin koşulsuz tutulması onaylandı.",
    critic_note_en:
      "Quote verified at [685:837]. Confirmed forfeiture of prepaid undelivered fees.",
  },
  "doc_f6ed2ba1a358c0bafd60:c0008": {
    risk_categories: ["blanket_waiver"],
    severity: "high",
    evidence_quote:
      "Sağlayıcı kendi ağır hatasıyla müşteri verilerini silse dahi hiçbir sorumluluk üstlenmez. Müşteri her türlü talep hakkından önceden vazgeçer.",
    explanation_tr:
      "Sağlayıcının ağır kusuru veya kastı sonucu veri kaybı yaşansa bile müşteri tüm tazminat ve hukuki başvuru haklarından peşinen feragat ettirilmektedir.",
    safer_alternative_tr:
      "Sağlayıcının ağır ihmali, kastı veya veri güvenliği yükümlülüklerinin esaslı ihlali nedeniyle doğan doğrudan zararlar sorumsuzluk kapsamı dışındadır; taraflar olağan zararlar için makul bir sorumluluk üst sınırı belirleyebilir.",
    explanation_en:
      "Completely waives liability even for data destruction caused by the provider's gross negligence and forces the customer to renounce all legal remedies in advance.",
    safer_alternative_en:
      "Nothing in this agreement excludes liability for gross negligence, willful misconduct, or material breach of data security obligations; other direct damages may be capped at fees paid in the prior 12 months.",
    critic_note_tr:
      "Alıntı [1014:1155] aralığında doğrulandı. Ağır kusur sorumsuzluğu ve peşin hak feragati tespit edildi.",
    critic_note_en:
      "Quote verified at [1014:1155]. Confirmed gross-negligence disclaimer and blanket rights waiver.",
  },

  // kira_02
  "doc_6aa27e2188c65a9a0514:c0004": {
    risk_categories: ["open_ended_payment"],
    severity: "high",
    evidence_quote:
      "Kullanıcı alana erişemese veya işletmeci alanı kapatsa bile tüm gelecek dönem ücretlerini peşinen öder. Bu ödeme yükümlülüğünün bir bitiş tarihi yoktur.",
    explanation_tr:
      "Hizmet fiilen sunulmasa ve işletmeci mekanı kapatsa dahi kullanıcının süresiz ve bitiş tarihi belirsiz şekilde ödeme yapmaya devam etmesini dayatır.",
    safer_alternative_tr:
      "Kullanım bedeli yalnızca alanın fiilen erişilebilir olduğu aktif dönemler için ödenir. İşletmeci kaynaklı kapanma veya erişim kesintisinde ilgili günlere ait ücret tahakkuk ettirilmez ve ödeme yükümlülüğü sözleşme bitiş tarihinde sona erer.",
    explanation_en:
      "Obligates the user to pay future fees indefinitely with no end date, even if the operator shuts down the workspace.",
    safer_alternative_en:
      "Fees apply strictly to active periods when the workspace is accessible; obligations end on termination, and fees are abated proportionally during operator-caused closures.",
    critic_note_tr:
      "Alıntı [433:585] aralığında doğrulandı. Bitiş tarihi olmaması ve hizmet kesintisinde dahi ödeme şartı teyit edildi.",
    critic_note_en:
      "Quote verified at [433:585]. Confirmed perpetual payment requirement without availability condition.",
  },
  "doc_6aa27e2188c65a9a0514:c0006": {
    risk_categories: ["asymmetric_termination"],
    severity: "high",
    evidence_quote:
      "İşletmeci erişimi bildirimsiz olarak aynı gün sona erdirebilir; kullanıcı ise hiçbir koşulda üyeliğini iptal edemez.",
    explanation_tr:
      "Fesih dengesi tamamen bozulmuştur: işletmeci sıfır bildirimle anında sözleşmeyi bitirebilirken kullanıcının haklı nedenle dahi çıkış yolu kapatılmıştır.",
    safer_alternative_tr:
      "Her iki taraf da en az 15 gün önceden yazılı bildirimde bulunarak sözleşmeyi dönem sonunda sona erdirebilir; esaslı ihlal halinde ihlali 7 gün içinde gidermeyen tarafa karşı derhal fesih hakkı karşılıklı olarak saklıdır.",
    explanation_en:
      "Extreme termination asymmetry: the operator can terminate on the same day with zero notice, while the user is barred from cancelling under any circumstances.",
    safer_alternative_en:
      "Either party may terminate at the end of a billing cycle with 15 days' written notice, and both parties retain mutual termination rights for uncured material breach.",
    critic_note_tr:
      "Alıntı [765:881] aralığında doğrulandı. Karşılıksız anlık fesih ve iptal yasağı doğrulandı.",
    critic_note_en:
      "Quote verified at [765:881]. Confirmed unilateral instant termination paired with user lock-in.",
  },
  "doc_6aa27e2188c65a9a0514:c0008": {
    risk_categories: ["blanket_waiver"],
    severity: "high",
    evidence_quote:
      "Kullanıcı işletmecinin hesapladığı her bedeli kesin kabul eder; hatalı hesaplama olsa bile hiçbir itiraz veya inceleme isteyemez.",
    explanation_tr:
      "Açık fatura veya hesaplama hatalarında dahi kullanıcının itiraz, döküm talep etme ve düzeltme isteme hakkı tamamen ortadan kaldırılmaktadır.",
    safer_alternative_tr:
      "Kullanıcı, fatura veya bedel bildirimini aldıktan itibaren 15 iş günü içinde yazılı itirazda bulunma ve hesaplama dökümü talep etme hakkına sahiptir. Tespit edilen hesaplama hataları derhal düzeltilir.",
    explanation_en:
      "Strips the user of any right to audit or dispute invoices, binding them to pay even objectively erroneous calculations.",
    safer_alternative_en:
      "The user may request itemized documentation and dispute any billing error in writing within 15 business days of invoice receipt, with verified overcharges promptly credited.",
    critic_note_tr:
      "Alıntı [1050:1179] aralığında doğrulandı. Hatalı hesaplamaya dahi itiraz yasağı teyit edildi.",
    critic_note_en:
      "Quote verified at [1050:1179]. Confirmed waiver of dispute rights even for erroneous billing.",
  },

  // nda_02
  "doc_2be3a208b306a04e35dd:c0004": {
    risk_categories: ["unrestricted_access"],
    severity: "high",
    evidence_quote:
      "Paylaşan, herhangi bir zamanda alıcının tüm özel hesaplarına, kişisel yazışmalarına ve bu projeyle ilgisiz dosyalarına sınırsız erişebilir.",
    explanation_tr:
      "Denetim yetkisi ölçüsüz biçimde genişletilerek kişisel veri mahremiyetini ve üçüncü kişilere ait projeleri doğrudan ihlal eden sınırsız erişim hakkı tanınmaktadır.",
    safer_alternative_tr:
      "Denetim, makul ihlal şüphesi durumunda en az 7 iş günü önceden yazılı bildirimle, mesai saatleri içinde ve yalnızca bu sözleşme kapsamında paylaşılan gizli dosyalara özgü kayıtlarla sınırlı olarak yürütülür.",
    explanation_en:
      "Grants invasive, anytime access to private accounts, personal correspondence, and completely unrelated project files under the guise of audit rights.",
    safer_alternative_en:
      "Any audit shall be conducted upon 7 business days' prior written notice during normal business hours and strictly limited to records directly concerning Confidential Information shared under this Agreement.",
    critic_note_tr:
      "Alıntı [451:590] aralığında doğrulandı. Proje dışı özel hesap ve yazışma erişimi teyit edildi.",
    critic_note_en:
      "Quote verified at [451:590]. Confirmed unbounded private-account audit scope.",
  },
  "doc_2be3a208b306a04e35dd:c0007": {
    risk_categories: ["overbroad_noncompete"],
    severity: "high",
    evidence_quote:
      "Alıcı, dünyanın hiçbir yerinde ve süresiz olarak herhangi bir tasarım işi yapamaz; bu sınırlama paylaşılan bilgilerle ilgisiz işler için de geçerlidir.",
    explanation_tr:
      "Süre, coğrafya ve faaliyet konusu bakımından sınırsız olan bu hüküm, alıcının mesleğini ömür boyu ve dünya genelinde icra etmesini fiilen yasaklamaktadır.",
    safer_alternative_tr:
      "Alıcı, paylaşanın gizli prototip dosyalarını rakip ürün geliştirmek amacıyla kullanamaz; ancak gizli bilgileri kullanmaksızın tasarım mesleğini ve bağımsız projelerini yürütmekte serbesttir.",
    explanation_en:
      "Imposes a perpetual, worldwide ban on performing any design work whatsoever—even wholly unrelated to the disclosed confidential information.",
    safer_alternative_en:
      "The recipient shall not use the disclosing party's confidential prototype files to develop competing products, but remains free to perform independent design work without using such Confidential Information.",
    critic_note_tr:
      "Alıntı [928:1079] aralığında doğrulandı. Dünya çapında, süresiz ve ilgisiz işleri kapsayan yasak doğrulandı.",
    critic_note_en:
      "Quote verified at [928:1079]. Confirmed perpetual, global, scope-unbounded non-compete.",
  },
  "doc_2be3a208b306a04e35dd:c0008": {
    risk_categories: ["broad_ip_transfer"],
    severity: "high",
    evidence_quote:
      "Paylaşan, alıcının bütün kişisel taslaklarına ve görüşmeyle ilgisiz önceden oluşturduğu arşivine bedelsiz sahip olur.",
    explanation_tr:
      "Görüşmeyle ilgisiz kişisel taslak ve geçmiş çalışma arşivlerinin hiçbir bedel ödenmeden karşı tarafa devredilmesi mülkiyet hakkı açısından ağır bir risktir.",
    safer_alternative_tr:
      "Alıcının görüşme öncesinde oluşturduğu arşiv, kişisel taslaklar ve gizli bilgi içermeyen bağımsız çalışmaları münhasıran alıcıya aittir; bu sözleşme herhangi bir fikri mülkiyet devri doğurmaz.",
    explanation_en:
      "Transfers all of the recipient's personal drafts and pre-existing unrelated archive to the discloser free of charge.",
    safer_alternative_en:
      "All pre-existing archives, personal drafts, and independent works remain the sole property of the recipient; this NDA grants no assignment or transfer of intellectual property.",
    critic_note_tr:
      "Alıntı [1109:1226] aralığında doğrulandı. Önceden oluşturulmuş ve ilgisiz arşivin bedelsiz devri teyit edildi.",
    critic_note_en:
      "Quote verified at [1109:1226]. Confirmed uncompensated transfer of unrelated prior archive.",
    missedByMethodA: true,
  },

  // hizmet_02
  "doc_fa6785760a5c99ef62ec:c0004": {
    risk_categories: ["unbounded_scope"],
    severity: "medium",
    evidence_quote:
      "Müşteri istediği sayıda yeni iş ve düzeltme talep edebilir; üretici bunları süre ve kapsam sınırı olmadan ücretsiz tamamlamak zorundadır.",
    explanation_tr:
      "Hizmet sağlayıcı açısından sınırsız ücretsiz revizyon ve kapsam dışı yeni iş zorunluluğu yaratarak iş yükünü ve maliyeti kontrolsüz biçimde büyütür.",
    safer_alternative_tr:
      "Anlaşılan bedel, teslim başına en fazla iki tur kapsam içi revizyonu içerir. Kapsam dışı yeni iş veya ek revizyon talepleri tarafların yazılı onayıyla ayrı ücret ve teslim takvimine bağlanır.",
    explanation_en:
      "Forces the service provider to complete unlimited new deliverables and revisions free of charge with no timeline or scope boundaries.",
    safer_alternative_en:
      "The agreed fee covers up to two rounds of in-scope revisions per deliverable. Additional revisions or out-of-scope requests require a written change order with adjusted fee and timeline.",
    critic_note_tr:
      "Alıntı [356:493] aralığında doğrulandı. Sayı, süre ve ücret sınırı olmadan ek iş yükümlülüğü teyit edildi.",
    critic_note_en:
      "Quote verified at [356:493]. Confirmed unlimited free revisions and new scope obligation.",
  },
  "doc_fa6785760a5c99ef62ec:c0006": {
    risk_categories: ["unlimited_liability"],
    severity: "high",
    evidence_quote:
      "Üretici, müşterinin kendi kararlarından kaynaklansa bile bütün doğrudan ve dolaylı kayıpları hiçbir tutar sınırı olmadan karşılar.",
    explanation_tr:
      "Üreticiyi yalnızca kendi hatalarından değil, müşterinin kendi ticari kararlarından doğan dolaylı/kâr kaybı zararlarından dahi üst sınırsız sorumlu tutmaktadır.",
    safer_alternative_tr:
      "Üreticinin sorumluluğu yalnızca kendi kusuruyla doğrudan sebep olduğu kanıtlanmış zararlarla sınırlıdır; dolaylı zararlar ve müşteri kararlarından doğan kayıplar hariç olup toplam sorumluluk sözleşme bedelini aşamaz.",
    explanation_en:
      "Holds the provider liable without cap for both direct and indirect losses, even when triggered by the client's own independent decisions.",
    safer_alternative_en:
      "The provider's aggregate liability is capped at the total fees paid under this agreement and limited strictly to proven direct damages caused by the provider's fault, excluding indirect damages and client-caused losses.",
    critic_note_tr:
      "Alıntı [687:817] aralığında doğrulandı. Müşteri kararlarından doğan dolaylı kayıplar ve üst sınır yokluğu teyit edildi.",
    critic_note_en:
      "Quote verified at [687:817]. Confirmed uncapped indirect liability including client-originated losses.",
  },
  "doc_fa6785760a5c99ef62ec:c0007": {
    risk_categories: ["open_ended_payment"],
    severity: "high",
    evidence_quote:
      "Müşteri teslimi kabul etse dahi kendi müşterisinden tahsilat yapmadıkça üreticiye ödeme yapmaz; bekleme süresine üst sınır konulmaz.",
    explanation_tr:
      "İş eksiksiz teslim edilip onaylansa bile üreticinin alacağı kontrol edemediği üçüncü bir tarafın ödeme yapmasına süresiz olarak bağlanmaktadır ('pay-when-paid' tuzağı).",
    safer_alternative_tr:
      "Müşteri, teslimin yazılı kabulünü takip eden en geç 15 iş günü içinde, üçüncü taraflardan yapılacak tahsilatlardan bağımsız olarak üreticinin faturasını öder.",
    explanation_en:
      "Creates an unbounded 'pay-if-paid' trap: even after formal acceptance, payment is delayed indefinitely pending third-party collections outside the provider's control.",
    safer_alternative_en:
      "The client shall pay approved invoices within 15 business days of written deliverable acceptance, independent of collections from any third-party customer.",
    critic_note_tr:
      "Alıntı [841:973] aralığında doğrulandı. Üçüncü taraf tahsilatına bağlı süresiz ödeme ertelemesi onaylandı.",
    critic_note_en:
      "Quote verified at [841:973]. Confirmed unbounded pay-if-paid contingency.",
    missedByMethodA: true,
  },
};

/**
 * Hard negatives explicitly documented in `data/labels/demo_risk_draft.jsonl`!
 * Method A / B may false-positive on surface keywords ("tek taraflı", "zorunlu talebi"),
 * while Method C's Critic verifies negation/carve-out and rejects the false positive.
 */
const HARD_NEGATIVES: Record<string, HardNegativeSpec> = {
  "doc_6aa27e2188c65a9a0514:c0003": {
    falsePositiveCategory: "unilateral_change",
    falsePositiveQuote:
      "İşletmeci kullanım bedelini tek taraflı değiştiremez. Yeni bedel ancak kullanıcının yazılı kabulünden sonra uygulanır.",
    falsePositiveExplanationTr:
      "Maddede 'tek taraflı' ve 'kullanım bedeli değişikliği' ifadeleri geçtiği için potansiyel bedel değişikliği riski işaretlendi.",
    falsePositiveExplanationEn:
      "Flagged as a potential unilateral pricing risk due to surface match on 'unilateral' and 'fee modification'.",
    criticRejectNoteTr:
      "Eleştirmen Yanlış Pozitifi Eledi: Cümledeki '-emez' olumsuzluğu ('tek taraflı değiştiremez') ve 'yazılı kabulünden sonra' şartı tek taraflı yetkiyi açıkça yasaklamaktadır. Madde kullanıcıyı korumaktadır.",
    criticRejectNoteEn:
      "Critic Rejected False Positive: The clause explicitly negates unilateral authority ('cannot unilaterally change') and requires prior written user consent. This clause protects the user.",
    triggeredByMethodA: true,
    triggeredByMethodB: true,
  },
  "doc_2be3a208b306a04e35dd:c0005": {
    falsePositiveCategory: "mandatory_disclosure_block",
    falsePositiveQuote:
      "Yetkili makamın zorunlu talebi halinde yalnızca gereken bilgiler açıklanır. İzin verildiği ölçüde diğer tarafa bildirim yapılır.",
    falsePositiveExplanationTr:
      "Yetkili makam talebi ve bilgi açıklaması sınırlaması geçtiği için zorunlu açıklama kısıtı şüphesiyle işaretlendi.",
    falsePositiveExplanationEn:
      "Flagged due to keyword overlap with mandatory governmental disclosure restrictions.",
    criticRejectNoteTr:
      "Eleştirmen Yanlış Pozitifi Eledi: Madde zorunlu açıklamayı yasaklamamakta, aksine yetkili makam talebi için dengeli yasal istisna ('yalnızca gereken bilgiler açıklanır') ve 'izin verildiği ölçüde' bildirim mekanizması sunmaktadır.",
    criticRejectNoteEn:
      "Critic Rejected False Positive: Rather than blocking legally required disclosure, this clause properly provides a balanced legal-compulsion carve-out with conditional notice.",
    triggeredByMethodA: false,
    triggeredByMethodB: true,
  },
};

interface HeuristicRule {
  category: RiskCategoryId;
  severity: "high" | "medium";
  pattern: RegExp;
  negationGuard: RegExp;
  explanation_tr: string;
  safer_alternative_tr: string;
  explanation_en: string;
  safer_alternative_en: string;
}

const HEURISTIC_RULES: HeuristicRule[] = [
  {
    category: "unilateral_change",
    severity: "high",
    pattern:
      /(tek tarafl[ıi].{0,45}(art[ıi]r|değiştir|ek bedel|güncelle)|unilateral(ly)?.{0,35}(modify|change|increase|amend)|sole discretion.{0,35}(fee|price|rate|terms))/i,
    negationGuard:
      /(değiştiremez|art[ıi]ramaz|yap[ıi]lamaz|yaz[ıi]l[ıi]\s+(onay|kabul)|karş[ıi]l[ıi]kl[ıi]\s+anlaşma|mutual written consent|cannot unilaterally)/i,
    explanation_tr:
      "Karşı tarafa nesnel sınır veya karşı taraf onayı olmaksızın bedel veya koşulları tek taraflı değiştirme yetkisi tanınmaktadır.",
    safer_alternative_tr:
      "Sözleşme bedeli ve esaslı koşullardaki değişiklikler ancak en az 30 gün önceden yazılı bildirimle, nesnel endeks sınırı içinde ve iki tarafın yazılı mutabakatıyla yürürlüğe girer.",
    explanation_en:
      "Grants one party unilateral authority to alter pricing or terms without objective caps or mutual consent.",
    safer_alternative_en:
      "Any modification to pricing or material terms requires at least 30 days' prior written notice and mutual written agreement of both parties.",
  },
  {
    category: "unlimited_liability",
    severity: "high",
    pattern:
      /(tutar s[ıi]n[ıi]r[ıi] olmaks[ıi]z[ıi]n|s[ıi]n[ıi]rs[ıi]z.{0,25}(sorumluluk|zarar|tazminat)|kusuru bulunmasa bile|unlimited liability|without (any )?(cap|limit).{0,30}(damage|liability)|uncapped)/i,
    negationGuard: /(üst s[ıi]n[ıi]r[ıi]n[ıi] aşamaz|s[ıi]n[ıi]rl[ıi]d[ıi]r|capped at|shall not exceed)/i,
    explanation_tr:
      "Kusur şartı veya mali tavan bulunmaksızın geniş ve sınırsız tazminat sorumluluğu yüklenmektedir.",
    safer_alternative_tr:
      "Tarafların sorumluluğu yalnızca kendi kusuruyla doğan kanıtlanmış doğrudan zararlarla sınırlıdır; dolaylı zararlar kapsam dışı olup toplam sorumluluk sözleşme bedelini aşamaz.",
    explanation_en:
      "Imposes broad, uncapped financial liability without fault limitations or an aggregate ceiling.",
    safer_alternative_en:
      "Each party's aggregate liability shall be limited to proven direct damages caused by its fault and capped at the total fees paid under this Agreement.",
  },
  {
    category: "unconditional_forfeiture",
    severity: "high",
    pattern:
      /(iade talep edilemez|tamam[ıi].{0,25}kal[ıi]r|ödenmiş bütün bedeller.{0,25}kal[ıi]r|non-?refundable.{0,30}(even if|regardless|forfeit)|unconditional(ly)? forfeit)/i,
    negationGuard: /(eksiksiz iade edilir|pro-?rata refund|iade olunur)/i,
    explanation_tr:
      "Yükümlülükler ifa edilse veya hizmet alınmasa dahi teminat ya da peşin ödenen bedellerin koşulsuz alıkonulması öngörülmektedir.",
    safer_alternative_tr:
      "Sözleşme sona erdiğinde, ifa edilmemiş dönemlere ait peşin bedeller ve hasarsız teslim halinde teminat tutarı 15 iş günü içinde eksiksiz iade edilir.",
    explanation_en:
      "Allows unconditional retention of deposits or prepaid fees even after fulfillment or for undelivered services.",
    safer_alternative_en:
      "Prepaid fees for unused periods and security deposits (absent documented damage or arrears) shall be refunded in full within 15 business days of termination.",
  },
  {
    category: "disproportionate_penalty",
    severity: "high",
    pattern:
      /(cezai şart|zarar oluşup oluşmadığına bak[ıi]lmaks[ıi]z[ıi]n|üst s[ıi]n[ıi]r uygulanmaz|her olay için.{0,25}(TL|USD|EUR|\$)|liquidated damages.{0,95}no cap)/i,
    negationGuard: /(makul.{0,20}üst s[ıi]n[ıi]r|reasonable cap)/i,
    explanation_tr:
      "Fiili zararla orantısız, yüksek sabit cezai şart ve üst sınır yokluğu ciddi mali tehlike yaratmaktadır.",
    safer_alternative_tr:
      "İhlal halinde tazminat ispatlanan doğrudan zararla sınırlıdır; olası cezai şart makul ve sözleşme toplam değerini aşmayan bir üst sınırla belirlenir.",
    explanation_en:
      "Imposes severe fixed liquidated penalties disconnected from actual damages and without an aggregate liability ceiling.",
    safer_alternative_en:
      "Remedies for material breach shall be proportional to proven direct damages and capped at the total aggregate contract value.",
  },
  {
    category: "broad_ip_transfer",
    severity: "high",
    pattern:
      /(önce geliştirdiği|önceden oluşturduğu|bağımsız geliştireceği|tüm.{0,20}(yaz[ıi]l[ıi]m|eser|taslak|fikri).{0,35}(geçer|sahip olur|devredilir)|all pre-?existing.{0,45}(software|ip|intellectual property)|unrelated.{0,40}works.{0,45}assign)/i,
    negationGuard: /(mülkiyetinde kal[ıi]r|üreticide kal[ıi]r|retains ownership|excluded from assignment)/i,
    explanation_tr:
      "Sözleşmeyle ilgisiz mevcut (background) fikri mülkiyet veya gelecekteki bağımsız çalışmaların karşı tarafa devri riski bulunmaktadır.",
    safer_alternative_tr:
      "Tarafların sözleşme öncesi mevcut fikri mülkiyet hakları ile bağımsız geliştirdikleri çalışmalar kendi mülkiyetlerinde kalır; yalnızca bu sözleşme kapsamında bedeli ödenen çıktılar devredilir.",
    explanation_en:
      "Assigns pre-existing background IP and unrelated independent future creations to the counterparty without compensation.",
    safer_alternative_en:
      "Each party retains exclusive ownership of pre-existing background IP and independently developed works; only paid, project-specific deliverables are assigned.",
  },
  {
    category: "mandatory_disclosure_block",
    severity: "high",
    pattern:
      /(yetkili makam.{0,40}(aç[ıi]klayamaz|hiçbir istisna)|mahkeme karar[ıi].{0,35}aç[ıi]klayamaz|may not disclose.{0,45}(court order|compelled|subpoena)|compelled by.{0,35}(law|court order|subpoena))/i,
    negationGuard: /(yaln[ıi]zca gereken bilgiler aç[ıi]klan[ıi]r|izin verildiği ölçüde|minimum extent required by law)/i,
    explanation_tr:
      "Yasal veya mahkeme kaynaklı zorunlu açıklamalar için dahi istisna bırakılmayarak hukuki çatışma yaratılmaktadır.",
    safer_alternative_tr:
      "Kanun veya yetkili makam kararıyla açıklama zorunlu kılındığında, hukuken izin verildiği ölçüde önceden bildirim yapılarak yalnızca zorunlu asgari bilgi paylaşılabilir.",
    explanation_en:
      "Prohibits disclosure even when legally compelled by court order or subpoena, creating an irreconcilable compliance conflict.",
    safer_alternative_en:
      "Disclosures strictly required by applicable law, court order, or regulatory mandate are permitted to the minimum extent required, with prompt prior written notice where legally allowed.",
  },
  {
    category: "blanket_waiver",
    severity: "high",
    pattern:
      /(önceden vazgeçer|her türlü talep hakk[ıi]ndan|hiçbir itiraz.{0,25}isteyemez|ağ[ıi]r hatas[ıi]yla.{0,30}sorumluluk üstlenmez|waives all.{0,25}(claims|rights|objections)|gross negligence.{0,25}no liability)/i,
    negationGuard: /(itiraz hakk[ıi] sakl[ıi]d[ıi]r|retains the right to dispute)/i,
    explanation_tr:
      "İtiraz, inceleme veya ağır kusurdan doğan yasal başvuru haklarından kapsamlı peşin feragat içermektedir.",
    safer_alternative_tr:
      "Tarafların ağır kusur ve kasta ilişkin sorumluluğu ile hatalı fatura ve hesaplamalara 15 iş günü içinde yazılı itiraz hakkı saklıdır.",
    explanation_en:
      "Contains an overbroad advance waiver of legal remedies, billing dispute rights, or gross negligence liability.",
    safer_alternative_en:
      "Liability for gross negligence or willful misconduct is never waived, and either party may dispute billing or performance issues in writing within 15 business days.",
  },
  {
    category: "asymmetric_termination",
    severity: "high",
    pattern:
      /(bildirimsiz.{0,25}sona erdir|hiçbir koşulda.{0,25}(iptal edemez|feshedemez)|terminate immediately without notice.{0,40}(cannot|may not) terminate)/i,
    negationGuard: /(her iki taraf|karş[ıi]l[ıi]kl[ıi]|either party may terminate)/i,
    explanation_tr:
      "Fesih yetkisi tek taraflı ve dengesiz düzenlenmiş; karşı tarafın sözleşmeden çıkış hakkı kısıtlanmıştır.",
    safer_alternative_tr:
      "Her iki taraf da makul ihbar süresiyle (en az 15-30 gün) yazılı bildirimde bulunarak veya giderilmeyen esaslı ihlal halinde sözleşmeyi eşit koşullarda feshedebilir.",
    explanation_en:
      "Creates severe asymmetry in termination rights, giving immediate exit to one party while locking in the other.",
    safer_alternative_en:
      "Both parties shall have reciprocal termination rights upon reasonable prior written notice or uncured material breach.",
  },
  {
    category: "open_ended_payment",
    severity: "medium",
    pattern:
      /(bitiş tarihi yoktur|tahsilat yapmad[ıi]kça.{0,30}ödeme yapmaz|bekleme süresine üst s[ıi]n[ıi]r konulmaz|no end date.{0,25}payment|pay[- ]when[- ]paid|indefinite payment)/i,
    negationGuard: /(en geç \d+ (iş )?günü|within \d+ days)/i,
    explanation_tr:
      "Ödeme yükümlülüğü belirsiz süreye veya üçüncü taraf tahsilatına bağlanarak nakit akışı ve bitiş tarihi öngörülemez hale gelmektedir.",
    safer_alternative_tr:
      "Ödemeler, teslim kabulünü izleyen 15 iş günü içinde ve üçüncü taraf tahsilatlarından bağımsız olarak yapılır; sözleşme bitiminde ödeme yükümlülüğü sona erer.",
    explanation_en:
      "Ties payment to an indefinite duration or uncontrollable third-party collection contingency.",
    safer_alternative_en:
      "Invoices are payable within 15 business days of acceptance regardless of third-party receipts, and payment obligations cease upon contract expiry.",
  },
  {
    category: "unrestricted_access",
    severity: "high",
    pattern:
      /(özel hesaplar[ıi]na|kişisel yaz[ıi]şmalar[ıi]na|ilgisiz dosyalar[ıi]na s[ıi]n[ıi]rs[ıi]z eriş|unrestricted access.{0,35}(private|personal|unrelated|all systems))/i,
    negationGuard: /(yaln[ıi]zca proje kapsam[ıi]|strictly limited to project records)/i,
    explanation_tr:
      "Denetim hakkı proje kapsamını aşarak özel hesap ve ilgisiz verilere sınırsız erişim riski doğurmaktadır.",
    safer_alternative_tr:
      "Denetim erişimi en az 7 iş günü önceden bildirilmek kaydıyla, mesai saatlerinde ve yalnızca bu sözleşmeye ilişkin proje kayıtlarıyla sınırlıdır.",
    explanation_en:
      "Audit access extends unlawfully or invasively beyond project records to private accounts and unrelated data.",
    safer_alternative_en:
      "Audit access requires 7 business days' prior notice, occurs during business hours, and is strictly confined to records directly relevant to this Agreement.",
  },
  {
    category: "overbroad_noncompete",
    severity: "high",
    pattern:
      /(dünyan[ıi]n hiçbir yerinde|süresiz olarak.{0,30}(işi yapamaz|rekabet)|ilgisiz işler için de geçerli|worldwide.{0,30}(perpetual|indefinite).{0,30}non-?compete)/i,
    negationGuard: /(s[ıi]n[ıi]rl[ıi] süre|makul coğrafi)/i,
    explanation_tr:
      "Süre, coğrafya ve konu yönünden aşırı geniş rekabet yasağı mesleki faaliyet özgürlüğünü orantısız biçimde kısıtlamaktadır.",
    safer_alternative_tr:
      "Gizli bilgilerin rekabetçi kullanımı yasak olmakla birlikte, tarafların gizli bilgi kullanmadan bağımsız faaliyetlerini sürdürme özgürlüğü saklıdır.",
    explanation_en:
      "Overbroad non-compete lacking reasonable geographic, temporal, and subject-matter limits.",
    safer_alternative_en:
      "Restrictions are limited to preventing misuse of Confidential Information and do not bar independent professional work.",
  },
  {
    category: "unbounded_scope",
    severity: "medium",
    pattern:
      /(istediği say[ıi]da.{0,30}(düzeltme|revizyon|yeni iş)|süre ve kapsam s[ıi]n[ıi]r[ıi] olmadan ücretsiz|unlimited revisions?.{0,30}(free|no extra cost))/i,
    negationGuard: /(en fazla \d+ tur|ek ücret|karş[ıi]l[ıi]kl[ıi] onay|change order)/i,
    explanation_tr:
      "Ücretsiz ek iş ve revizyon yükümlülüğüne adet, süre veya kapsam sınırı konulmaması ciddi iş yükü ve maliyet riski oluşturur.",
    safer_alternative_tr:
      "Ücrete en fazla iki tur kapsam içi revizyon dahildir; ek iş veya revizyon talepleri yazılı değişiklik onayı ve ayrı ücretlendirmeye tabidir.",
    explanation_en:
      "Requires unlimited free revisions or out-of-scope additions without boundaries.",
    safer_alternative_en:
      "Up to two rounds of in-scope revisions are included; additional work requires a mutually signed change order.",
  },
];

function extractBodyText(clause: GroupedClause): string {
  const nlIdx = clause.full_raw_text.indexOf("\n");
  if (nlIdx !== -1 && clause.heading) {
    return clause.full_raw_text.slice(nlIdx + 1).trim();
  }
  return clause.full_raw_text.trim();
}

function buildDemoMethodResult(
  doc: ProcessedDocument,
  clauses: GroupedClause[],
  method: AnalysisMethodId,
  perspective: string
): MethodRunResult {
  const meta = METHODS_META[method];
  const findings: ClauseRiskFinding[] = [];
  let criticRejected = 0;

  for (const clause of clauses) {
    if (clause.kind === "preamble") continue;

    const curated = CURATED_RISKS[clause.clause_id];
    const hardNeg = HARD_NEGATIVES[clause.clause_id];

    if (curated) {
      // Method A occasionally misses subtle secondary clauses on single-pass evaluation
      if (method === "A" && curated.missedByMethodA) {
        findings.push({
          document_id: doc.document_id,
          clause_id: clause.clause_id,
          is_risky: false,
          risk_categories: [],
          evidence_quote: "",
          explanation_tr:
            "Tek prompt taramasında bu maddedeki gizli risk sinyali diğer baskın maddeler arasında gözden kaçtı.",
          safer_alternative_tr: "",
          explanation_en:
            "Missed during single-prompt whole-document pass due to attention dilution across competing clauses.",
          safer_alternative_en: "",
          severity: "safe",
          confidence: 0.62,
          evidence_verified: true,
          evidence_span: null,
        });
        continue;
      }

      const loc = locateEvidenceInRawText(
        doc.raw_text,
        curated.evidence_quote,
        clause.char_start,
        clause.char_end
      );
      findings.push({
        document_id: doc.document_id,
        clause_id: clause.clause_id,
        is_risky: true,
        risk_categories: curated.risk_categories,
        evidence_quote: curated.evidence_quote,
        explanation_tr:
          method === "A"
            ? curated.explanation_tr.split(".")[0] + "."
            : curated.explanation_tr,
        safer_alternative_tr: curated.safer_alternative_tr,
        explanation_en:
          method === "A"
            ? curated.explanation_en.split(".")[0] + "."
            : curated.explanation_en,
        safer_alternative_en: curated.safer_alternative_en,
        severity: curated.severity,
        confidence: method === "C" ? 0.96 : method === "B" ? 0.89 : 0.81,
        evidence_verified: loc.verified,
        evidence_span: loc.span,
        critic_status: method === "C" ? "confirmed" : undefined,
        critic_note_tr: method === "C" ? curated.critic_note_tr : undefined,
        critic_note_en: method === "C" ? curated.critic_note_en : undefined,
        extractor_initial_risky: method === "C" ? true : undefined,
      });
      continue;
    }

    if (hardNeg) {
      const triggered =
        (method === "A" && hardNeg.triggeredByMethodA) ||
        (method === "B" && hardNeg.triggeredByMethodB);

      if (triggered) {
        const loc = locateEvidenceInRawText(
          doc.raw_text,
          hardNeg.falsePositiveQuote,
          clause.char_start,
          clause.char_end
        );
        findings.push({
          document_id: doc.document_id,
          clause_id: clause.clause_id,
          is_risky: true,
          risk_categories: [hardNeg.falsePositiveCategory],
          evidence_quote: hardNeg.falsePositiveQuote,
          explanation_tr: hardNeg.falsePositiveExplanationTr,
          safer_alternative_tr:
            "Mevcut metin zaten koruyucu bir düzenleme içermektedir; gereksiz değişiklik yapılmamalıdır.",
          explanation_en: hardNeg.falsePositiveExplanationEn,
          safer_alternative_en:
            "Existing wording is already protective; unnecessary revision is not recommended.",
          severity: "medium",
          confidence: method === "B" ? 0.68 : 0.64,
          evidence_verified: loc.verified,
          evidence_span: loc.span,
        });
        continue;
      }

      if (method === "C") {
        criticRejected += 1;
        const loc = locateEvidenceInRawText(
          doc.raw_text,
          hardNeg.falsePositiveQuote,
          clause.char_start,
          clause.char_end
        );
        findings.push({
          document_id: doc.document_id,
          clause_id: clause.clause_id,
          is_risky: false,
          risk_categories: [],
          evidence_quote: hardNeg.falsePositiveQuote,
          explanation_tr:
            "Hedef taksonomi kapsamında risk tespit edilmedi (Eleştirmen olumsuzluğu/istisnayı doğruladı).",
          safer_alternative_tr: "",
          explanation_en:
            "No target risk detected (Critic verified negation/carve-out and dismissed Extractor false alarm).",
          safer_alternative_en: "",
          severity: "safe",
          confidence: 0.95,
          evidence_verified: loc.verified,
          evidence_span: loc.span,
          critic_status: "rejected_false_positive",
          critic_note_tr: hardNeg.criticRejectNoteTr,
          critic_note_en: hardNeg.criticRejectNoteEn,
          extractor_initial_risky: true,
        });
        continue;
      }
    }

    // Dynamic bilingual heuristic check for custom uploaded/pasted contracts
    const body = extractBodyText(clause);
    const matchedRules = HEURISTIC_RULES.filter((r) => r.pattern.test(body));
    const negatedRules = matchedRules.filter((r) => r.negationGuard.test(body));
    const genuineRules = matchedRules.filter((r) => !r.negationGuard.test(body));

    if (genuineRules.length > 0) {
      // Simulate Method A occasionally missing the last secondary risk in long multi-clause agreements
      if (
        method === "A" &&
        doc.dataset_id === "enterprise_msa_en" &&
        clause.clause_index >= 8
      ) {
        findings.push({
          document_id: doc.document_id,
          clause_id: clause.clause_id,
          is_risky: false,
          risk_categories: [],
          evidence_quote: "",
          explanation_tr:
            "Tek prompt taramasında bu maddedeki zorunlu açıklama engeli diğer riskli maddeler arasında gözden kaçtı.",
          safer_alternative_tr: "",
          explanation_en:
            "Missed in single-prompt whole-document pass due to context dilution across earlier commercial risks.",
          safer_alternative_en: "",
          severity: "safe",
          confidence: 0.61,
          evidence_verified: true,
          evidence_span: null,
        });
        continue;
      }

      const primary = genuineRules[0];
      const categories = genuineRules.map((r) => r.category);
      const loc = locateEvidenceInRawText(
        doc.raw_text,
        body,
        clause.char_start,
        clause.char_end
      );
      findings.push({
        document_id: doc.document_id,
        clause_id: clause.clause_id,
        is_risky: true,
        risk_categories: categories,
        evidence_quote: body,
        explanation_tr: `${perspective} açısından: ${primary.explanation_tr}`,
        safer_alternative_tr: primary.safer_alternative_tr,
        explanation_en: `From the ${perspective} perspective: ${primary.explanation_en}`,
        safer_alternative_en: primary.safer_alternative_en,
        severity: primary.severity,
        confidence: method === "C" ? 0.93 : method === "B" ? 0.87 : 0.79,
        evidence_verified: loc.verified,
        evidence_span: loc.span,
        critic_status: method === "C" ? "confirmed" : undefined,
        critic_note_tr:
          method === "C"
            ? "Alıntı kaynak ham metinde doğrulandı; riski nötralize eden istisna bulunmadı."
            : undefined,
        critic_note_en:
          method === "C"
            ? "Quote verified against source raw_text; no neutralizing carve-out found."
            : undefined,
        extractor_initial_risky: method === "C" ? true : undefined,
      });
    } else if (negatedRules.length > 0) {
      const rule = negatedRules[0];
      const loc = locateEvidenceInRawText(
        doc.raw_text,
        body,
        clause.char_start,
        clause.char_end
      );
      if (method === "A" || method === "B") {
        findings.push({
          document_id: doc.document_id,
          clause_id: clause.clause_id,
          is_risky: true,
          risk_categories: [rule.category],
          evidence_quote: body,
          explanation_tr:
            "Yüzey anahtar kelime eşleşmesi nedeniyle potansiyel risk işaretlendi; cümledeki sınırlama/olumsuzluk ifadesi doğrulanmadı.",
          safer_alternative_tr:
            "Madde halihazırda koruyucu bir kayıt içerebilir; uzman incelemesi önerilir.",
          explanation_en:
            "Flagged on surface keyword overlap without auditing the clause's protective negation or statutory carve-out.",
          safer_alternative_en:
            "Existing wording appears protective; avoid unnecessary redlining.",
          severity: "medium",
          confidence: method === "B" ? 0.67 : 0.63,
          evidence_verified: loc.verified,
          evidence_span: loc.span,
        });
      } else if (method === "C") {
        criticRejected += 1;
        findings.push({
          document_id: doc.document_id,
          clause_id: clause.clause_id,
          is_risky: false,
          risk_categories: [],
          evidence_quote: body,
          explanation_tr:
            "Eleştirmen aşaması, maddedeki olumsuzluk/koruyucu koşul nedeniyle aday riski yanlış pozitif olarak eledi.",
          safer_alternative_tr: "",
          explanation_en:
            "Critic verified protective negation or statutory carve-out language and dismissed the Extractor's false positive.",
          safer_alternative_en: "",
          severity: "safe",
          confidence: 0.96,
          evidence_verified: loc.verified,
          evidence_span: loc.span,
          critic_status: "rejected_false_positive",
          critic_note_tr:
            "Olumsuzluk veya karşılıklı yazılı onay istisnası tespit edilerek yanlış pozitif filtrelendi.",
          critic_note_en:
            "Critic Verification Passed: Protective negation ('cannot unilaterally') or mutual written consent / statutory carve-out confirmed. False positive blocked.",
          extractor_initial_risky: true,
        });
      }
    } else {
      findings.push({
        document_id: doc.document_id,
        clause_id: clause.clause_id,
        is_risky: false,
        risk_categories: [],
        evidence_quote: "",
        explanation_tr:
          "Bu maddede hedef risk taksonomisine giren dengesiz bir yükümlülük tespit edilmedi. (Hukuki güvence sertifikası değildir.)",
        safer_alternative_tr: "",
        explanation_en:
          "No targeted risk detected under the ClauseGuard taxonomy. (Not a formal legal safety certification.)",
        safer_alternative_en: "",
        severity: "safe",
        confidence: method === "C" ? 0.94 : 0.86,
        evidence_verified: true,
        evidence_span: null,
        critic_status: method === "C" ? "passed_safe" : undefined,
        extractor_initial_risky: method === "C" ? false : undefined,
      });
    }
  }

  const riskyFindings = findings.filter((f) => f.is_risky);
  const safeCount = findings.length - riskyFindings.length;
  const highCount = riskyFindings.filter((f) => f.severity === "high").length;
  const medCount = riskyFindings.filter((f) => f.severity === "medium").length;
  const riskScore = Math.min(
    98,
    Math.round(
      findings.length === 0
        ? 0
        : (highCount * 28 + medCount * 18 + (riskyFindings.length - highCount - medCount) * 10)
    )
  );
  const verifiedRisky = riskyFindings.filter((f) => f.evidence_verified).length;
  const evidenceRate =
    riskyFindings.length === 0
      ? 100
      : Math.round((verifiedRisky / riskyFindings.length) * 100);

  // Realistic simulated token & latency estimates proportional to document size
  const baseWords = Math.max(80, doc.normalized_text.split(/\s+/).length);
  const clauseCount = Math.max(1, findings.length);
  const promptTokens =
    method === "A"
      ? Math.round(baseWords * 1.45 + 320)
      : method === "B"
        ? Math.round(baseWords * 1.55 + clauseCount * 240)
        : Math.round(baseWords * 1.7 + clauseCount * 360);
  const completionTokens =
    method === "A"
      ? Math.round(240 + riskyFindings.length * 110)
      : method === "B"
        ? Math.round(380 + riskyFindings.length * 155)
        : Math.round(520 + (riskyFindings.length + criticRejected) * 210);

  // gpt-4o-mini reference rates ($0.15 / 1M input, $0.60 / 1M output)
  const cost = Number(
    ((promptTokens * 0.15 + completionTokens * 0.6) / 1_000_000).toFixed(5)
  );

  const latencyMs =
    method === "A"
      ? 1180 + Math.round(baseWords * 1.1)
      : method === "B"
        ? 2840 + clauseCount * 195
        : 4120 + clauseCount * 245;

  const stageTimings =
    method === "A"
      ? [
          { label_tr: "Tam Metin Prompt Derleme", label_en: "Full-Text Prompt Assembly", ms: 110 },
          { label_tr: "Tek Geçişli Model Çıkarımı", label_en: "Single-Pass Inference", ms: latencyMs - 180 },
          { label_tr: "JSON Şema Ayrıştırma", label_en: "JSON Schema Parsing", ms: 70 },
        ]
      : method === "B"
        ? [
            { label_tr: "Madde Gruplama (clause_id)", label_en: "Clause Grouping (clause_id)", ms: 140 },
            { label_tr: "12 Maddelik Kontrol Listesi Tarama", label_en: "12-Point Checklist Scan", ms: latencyMs - 340 },
            { label_tr: "Sonuç Birleştirme", label_en: "Result Aggregation", ms: 200 },
          ]
        : [
            { label_tr: "Aşama 1: Çıkarıcı (Extractor)", label_en: "Stage 1: Candidate Extractor", ms: Math.round(latencyMs * 0.46) },
            { label_tr: "Kaynak Offset Doğrulama", label_en: "Raw-Text Offset Grounding", ms: 185 },
            { label_tr: "Aşama 2: Eleştirmen (Critic) Denetimi", label_en: "Stage 2: Critic Verification", ms: Math.round(latencyMs * 0.44) },
            { label_tr: "Güvenli Alternatif İyileştirme", label_en: "Safer Wording Refinement", ms: Math.max(180, latencyMs - Math.round(latencyMs * 0.9) - 185) },
          ];

  const summaryTr =
    riskyFindings.length === 0
      ? `${findings.length} madde tarandı; hedef risk taksonomisinde kritik bulgu saptanmadı.`
      : `${findings.length} madde içinde ${riskyFindings.length} riskli madde tespit edildi` +
        (criticRejected > 0
          ? ` ve Eleştirmen aşaması ${criticRejected} yanlış pozitifi başarıyla eledi.`
          : ".");

  const summaryEn =
    riskyFindings.length === 0
      ? `Scanned ${findings.length} clauses; no critical findings under the target risk taxonomy.`
      : `Detected ${riskyFindings.length} risky clause(s) across ${findings.length} clauses` +
        (criticRejected > 0
          ? ` and Critic eliminated ${criticRejected} false positive(s).`
          : ".");

  return {
    method,
    name_tr: meta.name_tr,
    name_en: meta.name_en,
    short_tr: meta.short_tr,
    short_en: meta.short_en,
    description_tr: meta.description_tr,
    description_en: meta.description_en,
    mode: "demo_simulation",
    model_name: "demo-simulator (gpt-4o-mini profile)",
    latency_ms: latencyMs,
    prompt_tokens: promptTokens,
    completion_tokens: completionTokens,
    estimated_cost_usd: cost,
    risk_score: riskScore,
    risky_count: riskyFindings.length,
    safe_count: safeCount,
    critic_rejected_count: criticRejected,
    evidence_verification_rate: evidenceRate,
    summary_tr: summaryTr,
    summary_en: summaryEn,
    stage_timings: stageTimings,
    findings,
  };
}

function parseJsonLoose(content: string): Record<string, unknown> {
  const trimmed = content.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  return JSON.parse(unfenced || "{}") as Record<string, unknown>;
}

async function callProviderJson(
  provider: "gemini" | "openai",
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPrompt: string
): Promise<{
  data: Record<string, unknown>;
  promptTokens: number;
  completionTokens: number;
  latencyMs: number;
}> {
  const started = Date.now();
  const endpoint =
    provider === "gemini" ? GEMINI_OPENAI_COMPAT_URL : OPENAI_CHAT_URL;
  const label = provider === "gemini" ? "Google Gemini API" : "OpenAI API";

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`${label} (${res.status}): ${errText.slice(0, 260)}`);
  }

  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const content = json.choices?.[0]?.message?.content ?? "{}";
  return {
    data: parseJsonLoose(content),
    promptTokens: json.usage?.prompt_tokens ?? 0,
    completionTokens: json.usage?.completion_tokens ?? 0,
    latencyMs: Date.now() - started,
  };
}

async function runLiveLlmMethod(
  doc: ProcessedDocument,
  clauses: GroupedClause[],
  method: AnalysisMethodId,
  perspective: string,
  provider: "gemini" | "openai",
  apiKey: string,
  model: string
): Promise<MethodRunResult> {
  const meta = METHODS_META[method];
  const analyzable = clauses.filter((c) => c.kind !== "preamble");
  const validCategories = Object.keys(RISK_TAXONOMY) as RiskCategoryId[];
  const checklistDesc = validCategories
    .map((id) => `- ${id}: ${RISK_TAXONOMY[id].description_tr}`)
    .join("\n");

  const clauseListPayload = analyzable.map((c) => ({
    clause_id: c.clause_id,
    heading: c.heading,
    text: c.full_text,
  }));

  const schemaInstruction = `Return ONLY a JSON object with key "findings", an array containing one object per clause_id:
{
  "findings": [
    {
      "clause_id": "exact clause_id from input",
      "is_risky": true | false,
      "risk_categories": ["one or more valid category ids"],
      "evidence_quote": "exact verbatim substring copied from the source clause (empty if not risky)",
      "explanation_tr": "plain-language Turkish explanation for the ${perspective} party",
      "safer_alternative_tr": "balanced safer alternative clause wording in Turkish (empty if not risky)",
      "explanation_en": "concise English explanation",
      "safer_alternative_en": "balanced English alternative (empty if not risky)",
      "severity": "high" | "medium" | "low" | "safe",
      "confidence": 0.0-1.0,
      "critic_note_tr": "optional critic verification note in Turkish",
      "critic_note_en": "optional critic verification note in English"
    }
  ]
}`;

  let totalPrompt = 0;
  let totalCompletion = 0;
  let totalLatency = 0;
  let criticRejected = 0;
  let rawFindings: Array<Record<string, unknown>> = [];
  const stageTimings: Array<{ label_tr: string; label_en: string; ms: number }> =
    [];

  if (method === "A") {
    const res = await callProviderJson(
      provider,
      apiKey,
      model,
      `You are ClauseGuard Method A (Single Prompt). Analyze the full contract for party perspective "${perspective}". Categories:\n${checklistDesc}\n${schemaInstruction}`,
      `Document ID: ${doc.document_id}\nNormalized Contract:\n${doc.normalized_text}\n\nClause IDs to return:\n${JSON.stringify(clauseListPayload.map((c) => ({ clause_id: c.clause_id, heading: c.heading })))}`
    );
    totalPrompt += res.promptTokens;
    totalCompletion += res.completionTokens;
    totalLatency += res.latencyMs;
    stageTimings.push({
      label_tr: "Tek Prompt LLM Analizi",
      label_en: "Single-Prompt LLM Analysis",
      ms: res.latencyMs,
    });
    rawFindings = Array.isArray(res.data.findings)
      ? (res.data.findings as Array<Record<string, unknown>>)
      : [];
  } else if (method === "B") {
    const res = await callProviderJson(
      provider,
      apiKey,
      model,
      `You are ClauseGuard Method B (Chunked + Checklist). Evaluate each grouped clause individually against the 12-item checklist from the "${perspective}" perspective. Preserve every clause_id.\nChecklist:\n${checklistDesc}\n${schemaInstruction}`,
      `Clauses:\n${JSON.stringify(clauseListPayload, null, 2)}`
    );
    totalPrompt += res.promptTokens;
    totalCompletion += res.completionTokens;
    totalLatency += res.latencyMs;
    stageTimings.push({
      label_tr: "Parçalı Kontrol Listesi Taraması",
      label_en: "Chunked Checklist Scan",
      ms: res.latencyMs,
    });
    rawFindings = Array.isArray(res.data.findings)
      ? (res.data.findings as Array<Record<string, unknown>>)
      : [];
  } else {
    const stage1 = await callProviderJson(
      provider,
      apiKey,
      model,
      `You are ClauseGuard Stage 1 Extractor. Extract all candidate risky clauses from the "${perspective}" perspective with verbatim quotes.\nCategories:\n${checklistDesc}\n${schemaInstruction}`,
      `Clauses:\n${JSON.stringify(clauseListPayload, null, 2)}`
    );
    totalPrompt += stage1.promptTokens;
    totalCompletion += stage1.completionTokens;
    totalLatency += stage1.latencyMs;
    stageTimings.push({
      label_tr: "Aşama 1: Çıkarıcı (Extractor)",
      label_en: "Stage 1: Extractor",
      ms: stage1.latencyMs,
    });

    const stage2 = await callProviderJson(
      provider,
      apiKey,
      model,
      `You are ClauseGuard Stage 2 Critic. Audit the Extractor's draft findings against the full contract and clauses.
1. Check negations and carve-outs (e.g. "değiştiremez", "istisna", "cannot unilaterally", "minimum extent required by law"). Reject false positives by setting is_risky=false and critic_status="rejected_false_positive".
2. Ensure evidence_quote is verbatim from the clause text.
3. Refine explanation and safer_alternative wording to be clear, practical, and balanced.
Include "critic_status": "confirmed" | "rejected_false_positive" | "refined" | "passed_safe", "critic_note_tr", and "critic_note_en".\n${schemaInstruction}`,
      `Perspective: ${perspective}\nFull Context:\n${doc.normalized_text}\n\nClauses:\n${JSON.stringify(clauseListPayload)}\n\nExtractor Draft:\n${JSON.stringify(stage1.data)}`
    );
    totalPrompt += stage2.promptTokens;
    totalCompletion += stage2.completionTokens;
    totalLatency += stage2.latencyMs;
    stageTimings.push({
      label_tr: "Aşama 2: Eleştirmen (Critic) Doğrulama",
      label_en: "Stage 2: Critic Verification",
      ms: stage2.latencyMs,
    });

    const stage1Map = new Map<string, boolean>();
    if (Array.isArray(stage1.data.findings)) {
      for (const item of stage1.data.findings as Array<
        Record<string, unknown>
      >) {
        stage1Map.set(String(item.clause_id ?? ""), Boolean(item.is_risky));
      }
    }

    rawFindings = Array.isArray(stage2.data.findings)
      ? (stage2.data.findings as Array<Record<string, unknown>>).map((item) => {
          const cid = String(item.clause_id ?? "");
          const wasRisky = stage1Map.get(cid) ?? false;
          const nowRisky = Boolean(item.is_risky);
          if (wasRisky && !nowRisky) criticRejected += 1;
          return { ...item, extractor_initial_risky: wasRisky };
        })
      : [];
  }

  const byId = new Map<string, Record<string, unknown>>();
  for (const item of rawFindings) {
    byId.set(String(item.clause_id ?? ""), item);
  }

  const findings: ClauseRiskFinding[] = analyzable.map((clause) => {
    const raw = byId.get(clause.clause_id) ?? {};
    const isRisky = Boolean(raw.is_risky);
    const cats = Array.isArray(raw.risk_categories)
      ? raw.risk_categories
          .map(String)
          .filter((c): c is RiskCategoryId => c in RISK_TAXONOMY)
      : [];
    const quote = String(raw.evidence_quote ?? "");
    const loc = isRisky
      ? locateEvidenceInRawText(
          doc.raw_text,
          quote,
          clause.char_start,
          clause.char_end
        )
      : { verified: true, span: null };

    const rawSev = String(raw.severity ?? (isRisky ? "high" : "safe"));
    const severity =
      rawSev === "high" ||
      rawSev === "medium" ||
      rawSev === "low" ||
      rawSev === "safe"
        ? rawSev
        : isRisky
          ? "high"
          : "safe";

    return {
      document_id: doc.document_id,
      clause_id: clause.clause_id,
      is_risky: isRisky,
      risk_categories: isRisky ? cats : [],
      evidence_quote: quote,
      explanation_tr: String(
        raw.explanation_tr ??
          (isRisky
            ? "Bu madde incelenmesi gereken risk unsurları barındırıyor."
            : "Hedef taksonomide risk saptanmadı.")
      ),
      safer_alternative_tr: isRisky ? String(raw.safer_alternative_tr ?? "") : "",
      explanation_en: String(
        raw.explanation_en ??
          (isRisky ? "This clause requires review." : "No targeted risk detected.")
      ),
      safer_alternative_en: isRisky ? String(raw.safer_alternative_en ?? "") : "",
      severity: isRisky ? severity : "safe",
      confidence: Math.min(1, Math.max(0, Number(raw.confidence ?? 0.88))),
      evidence_verified: loc.verified,
      evidence_span: loc.span,
      critic_status:
        method === "C"
          ? ((raw.critic_status as ClauseRiskFinding["critic_status"]) ??
            (isRisky ? "confirmed" : "passed_safe"))
          : undefined,
      critic_note_tr: raw.critic_note_tr ? String(raw.critic_note_tr) : undefined,
      critic_note_en: raw.critic_note_en
        ? String(raw.critic_note_en)
        : raw.critic_note_tr
          ? String(raw.critic_note_tr)
          : undefined,
      extractor_initial_risky:
        typeof raw.extractor_initial_risky === "boolean"
          ? raw.extractor_initial_risky
          : undefined,
    };
  });

  const risky = findings.filter((f) => f.is_risky);
  const verifiedRisky = risky.filter((f) => f.evidence_verified).length;
  const cost = estimateModelCostUsd(model, totalPrompt, totalCompletion);
  const riskScore = Math.min(
    98,
    risky.reduce((acc, f) => acc + (f.severity === "high" ? 28 : 18), 0)
  );
  const providerTag = provider === "gemini" ? "Gemini" : "OpenAI";

  return {
    method,
    name_tr: meta.name_tr,
    name_en: meta.name_en,
    short_tr: meta.short_tr,
    short_en: meta.short_en,
    description_tr: meta.description_tr,
    description_en: meta.description_en,
    mode: "live_llm",
    model_name: `${model} (${providerTag})`,
    latency_ms: totalLatency,
    prompt_tokens: totalPrompt,
    completion_tokens: totalCompletion,
    estimated_cost_usd: cost,
    risk_score: riskScore,
    risky_count: risky.length,
    safe_count: findings.length - risky.length,
    critic_rejected_count: criticRejected,
    evidence_verification_rate:
      risky.length === 0 ? 100 : Math.round((verifiedRisky / risky.length) * 100),
    summary_tr: `Canlı ${providerTag} (${model}): ${findings.length} maddeden ${risky.length} riskli madde tespit edildi.`,
    summary_en: `Live ${providerTag} (${model}): ${risky.length} risky clause(s) detected across ${findings.length} clauses.`,
    stage_timings: stageTimings,
    findings,
  };
}

export type EngineModePreference =
  | "auto"
  | "fastapi"
  | "gemini"
  | "openai"
  | "simulation";

export async function analyzeDocument(
  doc: ProcessedDocument,
  options?: {
    perspective?: string;
    engine?: EngineModePreference;
    provider?: "gemini" | "openai";
    apiKey?: string;
    modelName?: string;
    fastApiUrl?: string;
    forceDemo?: boolean;
  }
): Promise<AnalysisResponse> {
  const perspective = options?.perspective || doc.perspective || "Client";
  const clauses = groupClauses(doc);
  const env = getRuntimeEnv();

  const engine: EngineModePreference = options?.forceDemo
    ? "simulation"
    : options?.engine || "auto";

  const fastApiBase = (options?.fastApiUrl || env.fastApiUrl).replace(
    /\/+$/,
    ""
  );

  // 1. Python FastAPI Bridge (`uvicorn src.api:app --port 8000`) — runs real Methods A, B, and C
  if (engine === "fastapi" || engine === "auto") {
    const health = await checkFastApiHealth(fastApiBase, 650);
    if (health.reachable) {
      try {
        const resA = await analyzeViaFastApi(fastApiBase, doc, perspective, "A");
        const resB = await analyzeViaFastApi(fastApiBase, doc, perspective, "B");
        const resC = await analyzeViaFastApi(fastApiBase, doc, perspective, "C");
        return {
          document_id: doc.document_id,
          perspective,
          analyzed_at: new Date().toISOString(),
          mode: "external_backend",
          model_name: resC.model_name,
          methods: { A: resA, B: resB, C: resC },
        };
      } catch (err: unknown) {
        // If user explicitly forced FastAPI, bubble the error transparently
        if (engine === "fastapi") throw err;
        // Otherwise gracefully fall through to direct LLM or offline preview
      }
    } else if (engine === "fastapi") {
      throw new Error(
        `FastAPI backend unreachable at ${fastApiBase}. Start it with: uvicorn src.api:app --reload --port 8000`
      );
    }
  }

  // 2. Direct Live LLM (Google Gemini default via GOOGLE_API_KEY/GEMINI_API_KEY, or OpenAI)
  if (engine !== "simulation") {
    const provider: "gemini" | "openai" =
      engine === "gemini"
        ? "gemini"
        : engine === "openai"
          ? "openai"
          : options?.provider || env.llmProvider;

    const sessionKey = options?.apiKey?.trim() || undefined;
    const resolvedKey =
      provider === "gemini"
        ? sessionKey || env.googleApiKey
        : sessionKey || env.openaiApiKey;

    const resolvedModel =
      options?.modelName ||
      (provider === env.llmProvider
        ? env.modelName
        : provider === "gemini"
          ? "gemini-2.5-flash"
          : "gpt-4o-mini");

    if (resolvedKey) {
      const [resA, resB, resC] = await Promise.all([
        runLiveLlmMethod(
          doc,
          clauses,
          "A",
          perspective,
          provider,
          resolvedKey,
          resolvedModel
        ),
        runLiveLlmMethod(
          doc,
          clauses,
          "B",
          perspective,
          provider,
          resolvedKey,
          resolvedModel
        ),
        runLiveLlmMethod(
          doc,
          clauses,
          "C",
          perspective,
          provider,
          resolvedKey,
          resolvedModel
        ),
      ]);
      return {
        document_id: doc.document_id,
        perspective,
        analyzed_at: new Date().toISOString(),
        mode: "live_llm",
        model_name: `${resolvedModel} (${provider === "gemini" ? "Gemini" : "OpenAI"})`,
        methods: { A: resA, B: resB, C: resC },
      };
    }

    if (engine === "gemini" || engine === "openai") {
      throw new Error(
        provider === "gemini"
          ? "Google Gemini API key not configured. Add GOOGLE_API_KEY to .env or enter a session key in Engine Settings."
          : "OpenAI API key not configured. Add OPENAI_API_KEY to .env or enter a session key in Engine Settings."
      );
    }
  }

  // 3. Offline UI Preview Mode (explicitly flagged as simulated — never cite as measured LLM results)
  const resA = buildDemoMethodResult(doc, clauses, "A", perspective);
  const resB = buildDemoMethodResult(doc, clauses, "B", perspective);
  const resC = buildDemoMethodResult(doc, clauses, "C", perspective);

  const simTag =
    "Offline UI Preview (Simulated — Not Measured; set GOOGLE_API_KEY for live results)";
  for (const res of [resA, resB, resC]) {
    res.model_name = simTag;
    res.summary_tr = `[SİMÜLASYON ÖNİZLEME — Gerçek ölçüm değil] ${res.summary_tr}`;
    res.summary_en = `[OFFLINE SIMULATION PREVIEW — Not measured LLM output] ${res.summary_en}`;
  }

  return {
    document_id: doc.document_id,
    perspective,
    analyzed_at: new Date().toISOString(),
    mode: "demo_simulation",
    model_name: simTag,
    methods: { A: resA, B: resB, C: resC },
  };
}
