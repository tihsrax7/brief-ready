# BriefReady 3.0 — File Ownership Matrix

| Area | Primary Owner | Files |
|---|---|---|
| Shared Contracts & Schemas (Coordinated) | Smit + Harshita | `lib/types.ts`, `lib/collab/schemas.ts`, `package.json`, `.env.example`, `next.config.ts` |
| Firebase & Collaboration Backend | Smit | `lib/firebase/*`, `firestore.rules`, `lib/collab/*`, `app/api/projects/**`, `app/api/share/**` |
| Intelligence & Evaluation Engine | Smit | `lib/versions.ts`, `lib/workspace.ts`, `lib/dependencies.ts`, `lib/acceptance.ts`, `lib/conflicts.ts`, `lib/rules/*`, `lib/proposal.ts`, `scripts/real-eval.ts` |
| Freelancer Workspace & Proposal UI | Harshita | `app/page.tsx`, `components/ProposalView.tsx`, `components/AnswerLinkPanel.tsx`, `components/HistoryPanel.tsx`, `components/CollabPanel.tsx`, `components/EvaluationPanel.tsx` |
| Client Clarification & Approval Portal | Harshita | `app/answer/page.tsx`, `app/proposal/[token]/page.tsx` |
| Automated & Security Tests | Smit + Harshita | `tests/collab-*.test.ts`, `tests/proposal*.test.ts`, `tests/intelligence*.test.ts`, `.github/workflows/ci.yml` |
| Real-World Dataset & Final Submission | Diya | `fixtures/real/*.json`, `docs/REAL_WORLD_RESULTS.md`, `docs/USER_TESTING_PROTOCOL.md`, `README.md` |
