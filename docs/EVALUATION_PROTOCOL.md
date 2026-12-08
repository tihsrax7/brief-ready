# Evaluation Protocol

## 1. Modes Compared

1. **Mode A — Unchecked AI Candidate Baseline:** Evaluates raw candidate extractions (negation reversal, fabricated quotes, ambiguous currencies, tentative/conditional over-confirmation) prior to BriefReady's verification layer.
2. **Mode B — Rules-Only Deterministic Pipeline:** Runs without external AI (`AI_DISABLED=true` or absent `ANTHROPIC_API_KEY`) using `detectRequirements`, `inspectClauseContext`, `parseBudgetConstraint`, `parsePageCountConstraint`, `detectHinglishRequirements`, and `findVague`.
3. **Mode C — BriefReady Verified Hybrid Pipeline:** Runs AI candidate extraction (when `ANTHROPIC_API_KEY` is configured) followed by Zod schema validation, exact-offset quote localization, clause-level negation/tentative/conditional inspection, numeric/currency bounds checks, vague-word overrides, and deterministic rules reconciliation.

## 2. Datasets & Honest Labeling

- **Core Fixtures (`fixtures/requests/*.json`):** 16 `self-written` requests across websites, web/mobile apps, brand/logo, video, and event projects with independent hand-labeled 8-decision targets.
- **Adversarial & Semantic Benchmark (`fixtures/benchmark/cases.json`):** 10 `synthetic` benchmark cases testing negation, tentative language, approximate budgets, conditionals, Hinglish, and prompt injection.
- **Real Anonymized Holdout (`fixtures/benchmark/real-template.json`):** Currently `0` real client requests collected locally; template provided for independent team collection.

## 3. Reproducible Command

```bash
npm run eval
```

Outputs are written directly to `eval-results.md` and `docs/EVALUATION_RESULTS.md`. Live AI metrics run automatically when `ANTHROPIC_API_KEY` is set; otherwise live AI is explicitly reported as `SKIPPED`.
