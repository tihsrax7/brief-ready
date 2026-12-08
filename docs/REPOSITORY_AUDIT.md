# BriefReady Repository Audit (Baseline 1.0)

**Audit Date:** 2026-12-08  
**Commit Audited:** `763e1c8` (`main`)

## 1. Existing Architecture & Inventory

- **Framework & Tooling:** Next.js `15.5.29` (App Router), React `19.1.0`, TypeScript `5.8.3` (strict mode + `noUncheckedIndexedAccess`), Tailwind CSS `4.1.4`, Zod `3.24.2`, `@anthropic-ai/sdk` `0.39.0`, Vitest `3.1.2`, ESLint `9.25.0`, `tsx` `4.19.3`.
- **Entry Points:**
  - UI: `app/page.tsx`, `app/layout.tsx`, `app/globals.css`
  - API: `app/api/review/route.ts` -> `lib/review-service.ts`
- **UI Components:** `StatusBadge.tsx`, `RequestPane.tsx`, `ReviewList.tsx`, `ClarityScore.tsx`, `BriefEditor.tsx`, `QuestionList.tsx`.
- **Domain Modules (`lib/`):**
  - `types.ts`, `schema.ts` (8 decision keys + `other`, quote non-null invariant)
  - `rules/`: `vague.ts`, `dates.ts`, `decisions.ts`, `pii.ts`, `questions.ts`
  - `ai/`: `prompt.ts`, `extract.ts` (tool-forced structured extraction, 15s timeout, `AI_DISABLED` kill switch)
  - `verify/quote.ts` (`norm`, `quoteFound`, `findQuoteRange`, `verifyItems`)
  - `merge.ts`, `reply.ts`, `brief.ts`, `export.ts`, `rate-limit.ts`, `saved-example.ts`
- **Tests & Eval:** 10 Vitest suites (`42` tests), `scripts/eval.ts`, 16 self-written fixtures in `fixtures/requests/*.json`, `eval-results.md`.

## 2. Identified Technical Weaknesses (Pre-2.0)

1. **Quote Existence vs. Semantic Support (`lib/verify/quote.ts`, `lib/rules/decisions.ts`):**
   - `quoteFound` checks substring presence after normalization, not semantic polarity or modality.
   - Negations (`"We do not need online payments"`, `"Payment nahi chahiye"`), tentative statements (`"Maybe five pages"`, `"Login baad mein karenge"`), conditionals (`"if budget permits"`), examples, and questions can be misclassified as positive requirements or missed.
2. **Numeric & Currency Parsing (`lib/rules/decisions.ts`):**
   - Budget `"around 10k"` or `"10k tak hai"` lacks currency disambiguation and upper-bound semantics; `"four pages"`/`"4-5 pages"` need stronger bound/range handling.
3. **Requirement Granularity & Reply Merging (`lib/reply.ts`, `lib/merge.ts`):**
   - Items lack stable semantic keys (`normalizedKey`), `intent` (`INCLUDE | EXCLUDE | UNDECIDED`), and `modality`.
   - `mergeReviewsWithReply` operates per `DecisionKey` rather than per normalized requirement, risking overwriting an entire category when one sub-requirement changes, and lacks immutable `SourceMessage[]` history, `ProjectRevision[]` diffs, and scope-baseline creep detection.
4. **Missing Decision-Support Layers:**
   - No qualitative `ScopeRisk` registry explaining *why* missing/unclear items matter.
   - No `AmbiguityScenario` simulator showing alternative implementation interpretations (e.g., WhatsApp ordering vs. order form vs. full e-commerce).
   - No separation of `ClarityScore` (`n / 8`) from `ReadinessState` (`NOT_READY | NEEDS_CLARIFICATION | READY_FOR_REVIEW | READY_FOR_APPROVAL`).
   - No adaptive project templates (`Website`, `E-commerce`, `Mobile App`, `Web App`, `Brand/Logo`, `Video`, `Event`, `General`) with applicability tracking.
   - No `AnalysisTrace` / Live Trust Inspector showing actual execution stages, timings, and candidate downgrades.
5. **Security & Privacy Notes:**
   - API key stays server-side (`lib/ai/extract.ts`), PII masking works before external AI calls, and CSP headers are configured (`next.config.ts`).
   - In-memory rate limiter (`lib/rate-limit.ts`) is single-instance only (documented limitation for multi-instance serverless deployments).
   - No `console.log` of request text; error responses are static strings.
