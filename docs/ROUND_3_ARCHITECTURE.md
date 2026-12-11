# BriefReady 3.0 — Round 3 Architecture

## Lifecycle

```mermaid
flowchart TD
    Req[Client Request / Reply] --> Intel[Requirements Intelligence Engine]
    Intel --> Local[Local Mode: Browser localStorage + WhatsApp #a= Link]
    Intel --> Cloud{Opt-In Connected Mode?}
    Cloud -->|Yes| Auth[Firebase Auth ID Token]
    Auth --> API[Next.js API Routes + Firebase Admin SDK]
    API --> Store[(Cloud Firestore)]
    API --> Share[Scoped Share Session Token Hash]
    Share -->|CLARIFICATION| Portal[/answer Interactive Client Portal]
    Portal -->|Idempotent Submit| Sync[Deterministic Structured Reconciliation]
    Sync --> Rev[Immutable ProjectRevision]
    Rev --> Prop[Proposal Snapshot + SHA-256 Hash]
    Prop -->|PROPOSAL| AckPortal[/proposal Client Scope Review]
    AckPortal -->|Explicit Action| Ack[Immutable ScopeAcknowledgment]
    Ack --> Diff[Scope Change Intelligence vs Acknowledged Baseline]
```

## Persistence Modes & Privacy Boundaries

1. **Local Mode (Default):** Zero server persistence, zero login, existing `localStorage` (`briefready:workspace:v1`), stateless `#a=` client answer link returning replies via WhatsApp.
2. **Connected Mode (Explicit Opt-In):** Requires authenticated owner (Firebase Auth ID token). Server-side API routes verify ownership (`project.ownerId === uid`) via `firebase-admin` before reading/writing Firestore.
3. **Share Link Boundaries:** Tokens are 256-bit random base64url strings; only SHA-256 `tokenHash` is stored. `CLARIFICATION` tokens can only view selected questions and submit validated answers (cannot read private source messages, pricing, or acknowledge proposals). `PROPOSAL` tokens can only view the issued proposal snapshot and submit an explicit acknowledgment for that exact version/hash.
4. **Core Principle:** `AI proposes -> Evidence constrains -> Rules validate -> Humans decide.` Structured client answers use deterministic mapping (`lib/collab/reconcile.ts`) first, avoiding unnecessary Gemini calls.
