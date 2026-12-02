import { processTextTS } from "./processor";
import type { ProcessedDocument } from "../types";

export const ENTERPRISE_MSA_RAW = `MASTER CLOUD SERVICES AGREEMENT

Enterprise Reference Agreement — Synthetic Legal Review Specimen.

Article 1 - Scope of Services
Provider grants Client a non-exclusive, enterprise-wide license to access and use the Cloud Analytics Platform in accordance with the Service Level Specifications set forth in Exhibit A.

Article 2 - Pricing and Fee Modifications
Provider may unilaterally modify subscription fees, introduce surcharges, or restructure pricing tiers at any time at its sole discretion without prior notice, cap, or objective indexation; Client may not reject or terminate this Agreement due to fee increases.

Article 3 - Price Protection Carve-Out (Protective Clause)
Notwithstanding promotional adjustments, Provider cannot unilaterally change contracted annual implementation milestones, and any fee adjustment for optional add-on modules requires mutual written consent of both parties.

Article 4 - Prepaid Fees and Forfeiture
Provider may suspend or terminate access immediately without cause or prior notice, and all prepaid subscription fees for remaining undelivered service periods shall be unconditionally forfeited and non-refundable even if Client is in full compliance.

Article 5 - Limitation of Liability and Waivers
Provider disclaims all liability even for data destruction resulting from Provider's gross negligence or willful misconduct, and Client waives all claims, remedies, and invoice dispute rights in advance regardless of billing errors.

Article 6 - Intellectual Property Ownership
All pre-existing background software, proprietary frameworks, and unrelated future works independently developed by Client during the Term shall automatically assign to Provider without compensation.

Article 7 - Compelled Legal Disclosure
Receiving Party may not disclose Confidential Information even when compelled by court order, subpoena, or regulatory mandate, and no statutory carve-out or exception shall apply.

Article 8 - Governance and Amendments
Except as expressly specified herein, amendments to this Agreement require execution in writing by authorized officers of both parties. Notices shall be delivered in writing to designated legal counsel.`;

export const ENTERPRISE_NDA_RAW = `MUTUAL ENTERPRISE NON-DISCLOSURE AGREEMENT

Enterprise Reference Agreement — Synthetic Legal Review Specimen.

Section 1 - Purpose and Evaluation Scope
The parties wish to exchange proprietary architectural specifications solely to evaluate a prospective commercial technology partnership.

Section 2 - Liquidated Penalties
For even a minor administrative notice delay, Receiving Party shall pay $2,500,000 in liquidated damages per occurrence regardless of whether actual harm occurred, with no cap on cumulative liability.

Section 3 - Permitted Compelled Disclosures
If Receiving Party is compelled by applicable law or court order to disclose Confidential Information, only the minimum extent required by law may be disclosed, with prompt prior written notice where legally permitted.

Section 4 - Audit and System Access
Disclosing Party shall have unrestricted access at any time to Receiving Party's private accounts, personal correspondence, and all systems containing unrelated third-party files.

Section 5 - Non-Compete Covenant
Receiving Party is subject to a worldwide, perpetual non-compete barring any software engineering services globally, even for projects completely unrelated to the Confidential Information.

Section 6 - Return of Materials
Upon written request following completion of the evaluation, Receiving Party shall return or securely destroy Confidential Information within fifteen (15) business days, subject to routine archival backups.`;

let cachedEnglishDocs: ProcessedDocument[] | null = null;

export function getEnglishReferenceDocuments(): ProcessedDocument[] {
  if (!cachedEnglishDocs) {
    const msa = processTextTS(ENTERPRISE_MSA_RAW, {
      sourceName: "enterprise_saas_msa_en.txt",
      language: "en",
    });
    msa.dataset_id = "enterprise_msa_en";
    msa.split = "demo";
    msa.contract_type = "hizmet";
    msa.perspective = "Client";
    msa.synthetic = true;
    msa.extractor_engine = "precomputed_dataset";

    const nda = processTextTS(ENTERPRISE_NDA_RAW, {
      sourceName: "enterprise_mutual_nda_en.txt",
      language: "en",
    });
    nda.dataset_id = "enterprise_nda_en";
    nda.split = "demo";
    nda.contract_type = "nda";
    nda.perspective = "Receiving Party";
    nda.synthetic = true;
    nda.extractor_engine = "precomputed_dataset";

    cachedEnglishDocs = [msa, nda];
  }
  return cachedEnglishDocs;
}
