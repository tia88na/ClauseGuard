# Report draft - review and adapt before submission

These are the Data Engineer's draft contributions, not the team's complete report. Only data preparation and code checks have been run. Do not change proposed or pending work into completed work without doing it. References below were checked against primary publication pages on 2 December 2026; the methodological summaries are supported by those pages' abstracts.

## 2. Literature Review

**Contract clause extraction.** Hendrycks et al. introduce CUAD, an expert-annotated dataset for locating contract passages relevant to predefined review categories [1]. This motivates our use of source-linked text spans and a reproducible extraction subset. CUAD is not a binary risk benchmark: locating a clause does not establish that it disadvantages a party. We therefore preserve its extraction labels separately from our Turkish risk examples.

**Evidence and context.** Koreeda and Manning formulate ContractNLI as document-level inference with supporting evidence spans [2]. Their discussion of long documents and exceptions motivates keeping the full contract available alongside segmented clauses. Our proposed risk detector should check exceptions and related clauses before classifying an isolated passage; it does not implement the ContractNLI benchmark itself.

**Label quality.** Tuggener et al. present LEDGAR, a multilabel corpus of contractual provisions constructed semi-automatically, with explicit discussion of noise removal [3]. This supports treating label quality as a separate engineering task. We keep provenance and review status with each synthetic label, and plan independent annotation and adjudication before using those labels for final evaluation.

**Retrieving comparable provisions.** Borchmann et al. study retrieving contract spans from a few examples of similar provisions [4]. This provides a relevant alternative if ClauseGuard later retrieves comparable clauses. Such retrieval would require traceable sources and separate evaluation. A retrieval module has not been implemented in this data package, and the paper does not establish the correctness of Turkish risk judgments.

**Critique and revision.** Madaan et al. propose Self-Refine, in which an LLM generates feedback and refines its initial output [5]. This motivates comparing a single-pass analysis with the team's proposed Extractor + Critic approach. Our two-stage design is inspired by the feedback principle rather than a reproduction of Self-Refine. A second model pass is not assumed to improve legal accuracy; its effect must be measured on the same held-out examples.

Together, these studies motivate evidence preservation, context-aware clause processing, explicit annotation quality checks and measured comparison of alternatives. None validates the present synthetic Turkish labels or establishes production-level legal reliability for ClauseGuard.

## 5. Implementation and Results - data component

The data module accepts text-based PDF, DOCX and UTF-8 TXT files. PDF extraction uses pypdf; DOCX extraction uses python-docx and retains body/table order. The module preserves the extracted raw text and records end-exclusive character offsets for every chunk. Normalization standardizes Unicode and whitespace while retaining case, negation, amounts and Turkish characters. Offsets refer to raw extracted text, not normalized text or PDF coordinates.

Clause segmentation first looks for line-start article/section/numbered headings. If no heading is found, the module falls back to paragraphs and marks this limitation. Long spans are split at whitespace, with a default limit of 2,000 characters and a shared parent clause identifier. The downstream model must aggregate the parts and retain document context. Empty-text PDF pages and encrypted PDFs are rejected explicitly; OCR is not implemented.

The CUAD subset contains 20 complete document contexts selected deterministically with seed 42: 12 from the complement of the official test titles and 8 from the official test set. Selection preserves document-level separation. The converted files contain 820 QA records, 386 answer spans and 592 unanswerable QA records, with 41 distinct category names. These are counts measured from the generated files, not model performance. All answer strings were checked against their original source offsets. No risky/safe labels were inferred from CUAD answerability.

The Turkish demonstration set contains six AI-generated contracts across rental, NDA and service scenarios. It has 48 labelled clauses: 18 planted risk candidates and 30 clauses without a targeted planted risk. Two documents are marked demo, two development and two test_candidate. These assignments do not establish an independent test set: all examples originate from the same authoring process and require human review. PDF and TXT copies represent the same contract and must not be counted as independent examples. Draft labels include the affected party, a category, an explanation and source evidence, and are stored separately from model inputs.

Seventeen automated tests passed in the preparation environment. They cover text preservation, DOCX table order and merged cells, PDF page attribution, unsupported/encrypted/empty-page handling, segmentation and long-text coverage, deterministic identifiers, label separation and exact annotation offsets. This verifies the implemented data component on those cases. It does not establish broad extraction accuracy across arbitrary documents.

**Pending team work:** independently review the Turkish labels; add a separate final test collection; integrate the model and interface; run the implemented alternatives; measure clause-level Precision, Recall, F1, false-positive rate, latency and cost; and collect evidence for any time-saving claim. No model-quality, API-cost or user-value results were measured in this package.

## Suggested contribution to 7. Limitations and Future Work

The current extractor cannot read image-only PDFs, and mixed image/text pages can contain text that is missed without OCR. Complex reading order, automatic Word numbering, text boxes and cross-clause exceptions require further handling. The small synthetic Turkish set is useful for development and demonstrations but cannot establish generalization to real contracts or a particular legal jurisdiction. The prepared failure test demonstrates rejection of a PDF with a text page followed by a blank page; it is a data-processing failure case, not an observed LLM error.

## 9. References

1. Hendrycks, D., Burns, C., Chen, A., and Ball, S. (2021). *CUAD: An Expert-Annotated NLP Dataset for Legal Contract Review*. NeurIPS 2021. https://arxiv.org/abs/2103.06268
2. Koreeda, Y., and Manning, C. (2021). *ContractNLI: A Dataset for Document-level Natural Language Inference for Contracts*. Findings of EMNLP 2021, 1907-1919. https://aclanthology.org/2021.findings-emnlp.164/
3. Tuggener, D., von Däniken, P., Peetz, T., and Cieliebak, M. (2020). *LEDGAR: A Large-Scale Multi-label Corpus for Text Classification of Legal Provisions in Contracts*. LREC 2020, 1235-1241. https://aclanthology.org/2020.lrec-1.155/
4. Borchmann, Ł., et al. (2020). *Contract Discovery: Dataset and a Few-Shot Semantic Retrieval Challenge with Competitive Baselines*. Findings of EMNLP 2020, 4254-4268. https://aclanthology.org/2020.findings-emnlp.380/
5. Madaan, A., et al. (2023). *Self-Refine: Iterative Refinement with Self-Feedback*. NeurIPS 2023. https://arxiv.org/abs/2303.17651

## AI Usage Statement - entries to put in the required team table

The course requires a table with Tool / What it was used for / Part of the project / Team member(s) / How the output was checked. Use the entries below as row content; update the checks only after performing them yourself.

**Row 1**
- Tool: OpenAI Codex.
- Use: drafted PDF/DOCX extraction, clause segmentation, CUAD conversion and tests.
- Part: data.py, src/data/, scripts/, tests/.
- Team member: Ahmet Cihan Aycan.
- Checks completed during preparation: 17 automated tests executed; selected source offsets verified; CLI example executed. Human code review by the team remains pending.

**Row 2**
- Tool: OpenAI Codex.
- Use: generated synthetic Turkish contracts and proposed risk labels.
- Part: demo contracts and draft annotation files.
- Team member: Ahmet Cihan Aycan.
- Checks completed during preparation: input/label separation and evidence offsets checked automatically. Independent human annotation and legal validation have not been completed.

**Row 3**
- Tool: OpenAI Codex with web source checking.
- Use: located academic references and drafted literature/data sections.
- Part: report Sections 2 and 5.
- Team member: Ahmet Cihan Aycan.
- Checks completed during preparation: primary publication pages and abstracts opened; titles, authors and main claims checked. The student must read the papers and verify the final report wording.

Do not declare that the student manually reviewed code, validated legal labels or measured model performance until that work actually happens. Add the same AI usage to the presentation slide.
