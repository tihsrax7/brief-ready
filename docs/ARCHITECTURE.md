# BriefReady 2.0 Architecture

## System Context & Analysis Lifecycle

```mermaid
flowchart TD
    U[Freelancer] -->|Paste request / reply + select project type| UI[Next.js Workspace UI]
    UI -->|POST /api/review| API[API Route + Rate Limiter]
    API -->|Validate <= 4000 chars + optional PII mask| AI{AI Enabled & Key Present?}
    AI -->|Yes| Claude[Anthropic Tool Extraction - Untrusted Candidates]
    AI -->|No / Failure / Timeout| Fallback[Rules-Only Mode]
    Claude --> Schema[Zod Schema Validation]
    Schema --> Evid[Evidence Localization & Offset Mapping]
    Fallback --> Rules
    Evid --> Ctx[Context & Numeric Integrity Engine]
    Ctx --> Rules[Deterministic Rules + Hinglish Rules]
    Rules --> Norm[Semantic Normalization & Deduplication]
    Norm --> Recon[Reconciliation, Conflicts & Version Diff]
    Recon --> Intel[Risks + Ambiguity Simulator + Readiness Gate + Smart Questions]
    Intel --> Brief[Synchronized Brief, Exclusions & Exports]
    Intel --> Trace[Post-Execution AnalysisTrace]
```

## Core Principle

`AI proposes -> Evidence constrains -> Rules validate -> Humans decide.`

- **Zero Persistent Database:** All session history (`SourceMessage[]`, `ProjectRevision[]`, `ScopeBaseline`) lives in client memory for the active session only.
- **Backwards Compatibility:** Existing `Review`, `Item`, `DecisionKey`, `Status`, `Question`, and `VagueSpan` types in `lib/types.ts` remain intact and synchronized with the richer `Requirement[]` and `ProjectWorkspaceState` models.
