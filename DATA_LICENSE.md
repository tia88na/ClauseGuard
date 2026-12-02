# Dataset attribution and licensing

The repository's MIT license applies to the project code. It does not replace
the license of the third-party CUAD dataset included under `data/cuad/`.

## CUAD subset

- Source: The Atticus Project, [CUAD](https://www.atticusprojectai.org/cuad/).
- Publication: Dan Hendrycks, Collin Burns, Anya Chen and Spencer Ball (2021),
  [CUAD: An Expert-Annotated NLP Dataset for Legal Contract Review](https://arxiv.org/abs/2103.06268).
- Dataset license: [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/).
- Official download: https://raw.githubusercontent.com/The-Atticus-Project/cuad/main/data.zip
- Changes: a deterministic 20-document subset was selected. Source text was
  preserved; SQuAD QA annotations were converted to JSONL with end-exclusive
  end offsets and source identifiers. No legal risk labels were inferred.
- Source checksum, selected titles, counts and selection seed are recorded in
  `data/cuad/manifest.json`.

Retain attribution, license information and the description of modifications
when redistributing this subset. No endorsement by the original authors is implied.

## Synthetic Turkish examples

`data/demo_contracts/`, `data/demo_source.json`, their processed JSON and draft
risk annotations were newly authored with AI assistance for this project and
are contributed under the repository's MIT license. They do not contain real
private user contracts. They are educational fixtures, not contracts prepared
for actual use or expert-validated legal labels.
