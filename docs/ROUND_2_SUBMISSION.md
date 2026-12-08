# BriefReady 2.0 — Round 2 Submission Summary

**Team:** -0Degree (Harshita Zope, Smit Patil, Diya Kothari)  
**Product:** BriefReady — Evidence-grounded requirements intelligence and scope-risk detection platform.

## Round 1 Commitments Delivered

1. **Quote-Verified Requirement Extraction (Upgraded to Evidence Integrity Engine):**
   - Exact original-text offset localization (`lib/verify/quote.ts`) + clause-level negation, tentative, conditional, example, question, and numeric/currency consistency verification (`lib/evidence/`).
2. **Hybrid AI + Deterministic Rules with Offline/Rules-Only Fallback:**
   - Tool-forced `@anthropic-ai/sdk` extraction (`lib/ai/extract.ts`) constrained by Zod (`lib/schema.ts`) and deterministic rules (`lib/rules/`), with seamless `RULES_ONLY` fallback (`0.31 ms` median latency on 16 fixtures).
3. **Versioned Client Reply Loop:**
   - Immutable `SourceMessage[]` history, `ProjectRevision[]` diffs, granular conflict taxonomy (`lib/conflicts.ts`), and working `ScopeBaseline` scope-creep detection (`lib/versions.ts`).

## Key Capabilities Added in 2.0

- **Scope Risk Intelligence (`lib/risks.ts`):** Qualitative risks linked to unresolved requirements that automatically clear when resolved.
- **Ambiguity Impact Simulator (`lib/ambiguity.ts`):** Hypothetical implementation alternatives for ambiguous concepts (`a way for people to order cakes` -> WhatsApp vs. Request Form vs. Full E-commerce).
- **Separate Clarity Score & Readiness Gate (`lib/readiness.ts`):** Preserves `n / 8` clarity while computing `NOT_READY` / `NEEDS_CLARIFICATION` / `READY_FOR_REVIEW` / `READY_FOR_APPROVAL`.
- **Adaptive Project Templates & Hinglish (`lib/templates.ts`, `lib/rules/hinglish.ts`):** 9 project categories with applicability tracking + Romanized Hinglish negation/deferral/budget handling.
- **Live Trust Inspector (`lib/trace.ts`):** Real post-execution pipeline trace + controlled rejection demo fixture.
