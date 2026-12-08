# Changelog

## 2.0.0 — Round 2 Requirements Intelligence Platform (2026-12-08)
- **Evidence Integrity Engine (`lib/evidence/`):** Added `Requirement` canonical model, `EvidenceSpan` multi-message offset localization, clause-level negation/tentative/conditional/example/question checks, numeric/currency bounds consistency, and 15 machine-readable `VerificationReasonCode`s.
- **Normalization & Conflict Engine (`lib/normalize.ts`, `lib/conflicts.ts`):** Added semantic requirement keys (`feature.*`, `deliverable.page.*`, `constraint.budget*`), conflict taxonomy, deduplication preserving multi-message evidence, and per-requirement conflict resolution.
- **Versioned Client Reply Intelligence (`lib/versions.ts`):** Added immutable `SourceMessage[]` history, `ProjectRevision[]` diffs, working `ScopeBaseline`, and post-baseline scope creep detection.
- **Decision Intelligence (`lib/risks.ts`, `lib/ambiguity.ts`, `lib/readiness.ts`, `lib/templates.ts`):** Added qualitative `ScopeRisk` registry, `AmbiguityScenario` simulator with hypothetical alternatives, separate `ReadinessGate` (`NOT_READY` -> `READY_FOR_APPROVAL`), and 9 adaptive project category templates.
- **Hinglish & Smart Clarification (`lib/rules/hinglish.ts`, `lib/rules/questions.ts`):** Added conservative Hinglish extraction and dependency-ranked clarification questions in English and Hinglish.
- **Professional Brief & Trust Inspector (`lib/brief.ts`, `lib/export.ts`, `lib/trace.ts`):** Separated confirmed scope, exclusions, proposals, and conditional items; added Plain Text / Markdown / JSON / Print exports and live `AnalysisTrace` inspector with controlled rejection demo.
- **Workspace UI (`app/page.tsx`, `components/*`):** Redesigned into an 8-view requirements workspace with WCAG 2.2 AA accessibility and responsive mobile/tablet/desktop support.

## 1.0.0 — Initial Build (2026-12-05)
- Core 8-decision reviewer, quote verification, vague-word highlighting, rules-only fallback, PII masking, editable brief, WhatsApp question export, client reply loop, and 16 self-written evaluation fixtures.
