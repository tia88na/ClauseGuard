# Human vs. system comparison (R7)

Measured on 3 December 2026 on the two `test_candidate` contracts of the Turkish demo set
(`data/demo_contracts/hizmet_02.txt`, `nda_02.txt`; 8 clauses each, 16 in total, 6 risky).

## Human review
- Reviewer: Kübra Alkan (team member, Computer Engineering student, not a lawyer).
- The reviewer had not seen the labels of these two contracts before the review.
- Procedure: open the contract as plain text, read it from the party perspective given in
  `data/demo_manifest.json` (hizmet_02: hizmet sağlayıcı, nda_02: bilgiyi alan), mark each clause
  risky / not risky, stop a phone stopwatch when every clause is decided.
- Files: `human_timing.csv` (seconds per contract), `human_review.csv` (decision per clause,
  compared with `data/labels/demo_risk_draft.jsonl`).

## System
- Method A (single_prompt), gemini-3.5-flash-lite, same two contracts:
  `python -m src.eval.run_eval --method single_prompt --labels data/labels/demo_risk_draft.jsonl --split test_candidate --contracts-dir data/demo_contracts --out results/human_vs_system`
- Output: `summary.csv`, `predictions.jsonl` in this folder.

## Result
| | Correct clauses | Risky found | False alarms | Time per contract |
|---|---|---|---|---|
| Human (non-lawyer) | 15 / 16 | 6 / 6 | 1 | 79.9 s (65.9 s, 93.8 s) |
| System, Method A | 16 / 16 | 6 / 6 | 0 | 3.25 s |

## Limits
- One reviewer, two short synthetic contracts. The reviewer had worked with the 12 risk
  categories during the project, so a first-time user would likely need longer.
- The labels of these contracts are AI-drafted (see `docs/annotation_guide.md`).
