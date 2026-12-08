# Known Limitations

1. **Conservative Clause Heuristics (Not Full NLU):** `lib/evidence/context.ts` uses deterministic clause splitting and pattern matching for negations, conditionals, tentative wording, and questions. Unusual phrasing or multi-sentence indirect negations can still require manual review (`Needs Review`).
2. **Hinglish Coverage:** `lib/rules/hinglish.ts` covers common Romanized Hindi/Hinglish freelance patterns (`chahiye`, `nahi chahiye`, `baad mein`, `tak`, `hum bhejenge`, `WhatsApp pe order`), not Devanagari script or regional dialects.
3. **Live AI Evaluation Status:** Local `ANTHROPIC_API_KEY` was not configured during this build, so live `ai+rules` metrics are marked `SKIPPED` in `docs/EVALUATION_RESULTS.md`. All AI integration tests used mocked Anthropic clients.
4. **Synthetic Dataset Scope:** The 16 core fixtures and 10 adversarial benchmark cases are self-written/synthetic (`0` real anonymized requests collected yet). Real-world freelancer evaluation remains pending team collection.
5. **Single-Instance Rate Limiting:** `lib/rate-limit.ts` uses an in-memory map (`20 req / 60s` per IP). On multi-instance serverless deployments, rate state is per-isolate rather than globally shared.
6. **External AI Data Handling:** When hybrid AI mode is enabled with `ANTHROPIC_API_KEY`, masked (or unmasked, if unchecked) request text is sent to Anthropic's Messages API. BriefReady itself stores zero history or database records.
7. **PII Masking Coverage:** `lib/rules/pii.ts` masks standard email formats and Indian/international phone numbers; names, street addresses, and domain-specific identifiers are not masked automatically.
8. **Relative Weekday Dates:** Phrases like `"by Friday"` remain classified as concrete weekday targets in `dates.ts` for backwards compatibility with baseline tests; freelancers should confirm the exact calendar date when the reference week is ambiguous.
