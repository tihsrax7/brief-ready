# BriefReady 3.0 — Round 3 Implementation Plan

- **Phase 0 (Done):** Audited `main` (`a892144`) and integrated `origin/claude/project-thread-j81gjm` (`b2c80ad`) onto `v3`. Verified 26/26 suites (205/205 tests), TypeScript strict check, ESLint, and Next.js production build.
- **Phase 1 (P0):** Extend `lib/types.ts` and add `lib/collab/schemas.ts` for `CollaborationProject`, typed/conditional `ClarificationQuestion`, `ShareSession`, `ClientResponse`, `ProposalSnapshot`, `ScopeAcknowledgment`, and `ScopeChangeDiffItem`.
- **Phase 2–3 & 5 (P0):** Implement optional Firebase Auth + Firestore (`lib/firebase/*`, `firestore.rules`), `CollabStore` abstraction (Firestore + test memory store), cryptographic share tokens (`SHA-256`), server-enforced expiration/revocation, idempotent response ingestion, and deterministic structured-answer reconciliation (`lib/collab/reconcile.ts`).
- **Phase 4 (P0):** Upgrade `app/answer/page.tsx` and `components/AnswerLinkPanel.tsx` for connected typed/conditional questions, partial saves, live server submission, and preservation of stateless WhatsApp `#a=` fallback.
- **Phase 6–8 (P0/P1):** Upgrade `lib/proposal.ts` and `components/ProposalView.tsx` for exact minor-unit pricing, immutable issued snapshots, deterministic SHA-256 integrity hashing, separate `PROPOSAL` client acknowledgment (`/proposal/[token]`), and scope change comparison against acknowledged proposal baselines.
- **Phase 9–11 & 15 (P1):** Add explainable dependency discovery (`lib/dependencies.ts`), measurable acceptance criteria separation (`lib/acceptance.ts`), feasibility warning enrichment, and an honest Evaluation Dashboard reading real generated artifacts.
- **Phase 18 (P0):** Add unit, integration, security, and two-context workflow tests plus GitHub Actions CI.
