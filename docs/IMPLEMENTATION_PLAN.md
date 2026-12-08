# BriefReady 2.0 Implementation Plan

## Priority Gates

### P0 — Mandatory Round 2 Foundation
- **Phase 0:** Repository audit, baseline checks, `AGENTS.md` + `docs/` setup. (Done)
- **Phase 1:** Evidence Integrity Engine (`lib/types.ts`, `lib/evidence/context.ts`, `lib/evidence/numeric.ts`, `lib/evidence/verify.ts`) — canonical `Requirement` model, clause-level negation/tentative/conditional/example/question checks, numeric/currency validation, machine-readable `VerificationReasonCode`s, original-text offsets.
- **Phase 2:** Requirement Normalization & Conflict Engine (`lib/normalize.ts`, `lib/conflicts.ts`, `lib/merge.ts`) — stable semantic keys (`feature.*`, `constraint.*`, `deliverable.*`, `responsibility.*`), conflict taxonomy (contradictions vs. compatible additions), deduplication, and resolution preserving provenance.
- **Phase 3:** Versioned Client Reply Intelligence (`lib/reply.ts`, `lib/versions.ts`) — immutable `SourceMessage[]`, `ProjectRevision[]` diffs, working scope baseline & post-baseline scope creep detection.

### P1 — Competitive Differentiation
- **Phase 4:** Scope Risk Intelligence (`lib/risks.ts`) — qualitative `ScopeRisk[]` with trigger, explanation, consequences, and resolution condition.
- **Phase 5:** Ambiguity Impact Simulator (`lib/ambiguity.ts`) — deterministic `AmbiguityScenario[]` showing hypothetical implementation alternatives (e.g., WhatsApp ordering vs. order form vs. full e-commerce) without promoting them to confirmed scope.
- **Phase 6:** Project Readiness Gate (`lib/readiness.ts`) — preserves original `n / 8` Clarity Score while computing `ReadinessState` (`NOT_READY`, `NEEDS_CLARIFICATION`, `READY_FOR_REVIEW`, `READY_FOR_APPROVAL`) and critical blockers.
- **Phase 7:** Adaptive Project Intelligence (`lib/templates.ts`) — declarative category templates (`website`, `ecommerce`, `mobile_app`, `web_app`, `brand_design`, `video`, `event`, `general`) with `APPLICABLE` / `NOT_APPLICABLE` / `UNKNOWN_APPLICABILITY`.
- **Phase 8:** Hinglish & Informal Request Intelligence (`lib/rules/hinglish.ts`) — conservative handling of Hindi/Hinglish negations, tentative deferrals, upper-bound budgets, and responsibilities without fabricating English quotes.
- **Phase 9:** Smart Clarification Engine (`lib/rules/questions.ts`) — dependency-aware, prioritized questions in English or Hinglish, concise and detailed modes, linked to requirements and risks.
- **Phase 10:** Professional Brief & Export (`lib/brief.ts`, `lib/export.ts`) — separates source-supported scope, user proposals, exclusions, pending/conditional items, open decisions, risks, and print/Markdown/Plain/JSON exports.
- **Phase 11:** Live Trust Inspector (`lib/trace.ts`) — actual post-execution `AnalysisTrace` with per-stage timing, candidate rejections, and controlled demo mode for candidate rejection.
- **Phase 12 & 13:** Workspace UI/UX Redesign (`app/page.tsx`, `components/*`), WCAG 2.2 AA accessibility check, security/privacy hardening, failure state resilience.

### P2 & P3 — Benchmark, Docs & Submission Readiness
- **Phase 14:** Expanded benchmark dataset (`fixtures/benchmark/*.json`), Mode A/B/C evaluation harness (`scripts/eval.ts`), 20+ regression tests (`tests/regression.test.ts`), E2E browser tests (`tests/e2e-audit.mjs` / Vitest).
- **Phase 15–17:** User testing protocol & templates, judge demo & FAQ, Round 2 submission summary, updated `README.md`, architecture Mermaid diagrams.
