# Changelog

## 2.1.0 — Round 3 test fixes (2026-12-09)
Fixes from testing 36 client messages (English, informal, Hinglish, typos, contradictions, edge cases).
- **Typos and shorthand (`lib/rules/typos.ts`):** rules read a corrected copy ("bugdet" -> budget, "3 pgs" -> 3 pages, "u handle" -> you handle) while every evidence quote is mapped back to the client's exact words. The overview lists what was read past.
- **"No X" exclusions (`lib/evidence/context.ts`):** "No payment gateway, no login", "X not needed", "X ki zarurat nahi hai" are exclusions. No more "how should X work?" questions for excluded items.
- **Ranges are not budgets (`lib/rules/decisions.ts`, `lib/evidence/numeric.ts`):** "4-5 pages", "2-3 weeks", "10-12 products" are no longer read as money. "25-30k" stays whole (was "Budget 25", confirmed). Lakh, crore and hazar are understood as rupees. Every budget mention is found, not just the first.
- **Contradictions (`lib/conflicts.ts`):** flags two budgets that cannot both hold, wanting and ruling out the same feature, single page vs several named pages, two different deadlines, inside one message and inside a reply. Clearer client questions per conflict type.
- **Rules-only gaps:** Hinglish purpose ("bakery ke liye website chahiye"), event deadlines ("Diwali se pehle", "kal tak"), "Content main de dunga", durations ("in like 2 weeks"), done criteria ("site is done when ..."), existing hosting/domain, page lists after "pages for".
- **Message notes:** warns when a message is very short or looks cut off.
- **Gemini reliability (`lib/ai/extract.ts`, `lib/ai/prompt.ts`):** one retry on 5xx, dropped connection, cut-off or empty answer; 503 falls back to the Flash alias; output cap raised from 1,500 to 4,096 tokens (long messages were cut off mid-JSON); prompt now covers exclusions, contradictions, ranges and typos.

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
