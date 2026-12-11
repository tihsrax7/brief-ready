# BriefReady 3.0 — API Contracts

All JSON payloads are validated with Zod (`lib/collab/schemas.ts`). Connected routes return `503` with `{ error, code: 'CLOUD_NOT_CONFIGURED' }` if Firebase Admin is not configured, leaving Local mode unaffected.

## Owner Routes (Require `Authorization: Bearer <Firebase ID Token>`)

| Method & Path | Purpose | Key Validations |
|---|---|---|
| `GET /api/projects` | List projects owned by caller | `ownerId === uid` |
| `POST /api/projects` | Create connected project from workspace | Title <= 120 chars, valid `ProjectWorkspaceState` |
| `GET /api/projects/[projectId]` | Fetch project, questions, sessions, responses, proposals, acknowledgments | Ownership check |
| `PATCH /api/projects/[projectId]` | Sync updated workspace revision or apply new client reply | Ownership check, optimistic revision guard |
| `DELETE /api/projects/[projectId]` | Delete project and subcollections/sessions | Ownership check |
| `POST /api/projects/[projectId]/share` | Create scoped `CLARIFICATION` or `PROPOSAL` share session | Ownership check, bounded `expiresInHours`, returns raw token once |
| `POST /api/projects/[projectId]/share/[sessionId]/revoke` | Immediately revoke a share session | Ownership check |
| `GET /api/projects/[projectId]/responses` | Poll/fetch client responses and reconciliation state | Ownership check |
| `POST /api/projects/[projectId]/proposals` | Create & issue immutable `ProposalSnapshot` with SHA-256 hash | Ownership check, exact minor-unit amounts |
| `POST /api/projects/[projectId]/scope-changes/[changeId]` | Accept (`ACCEPT`), reject (`REJECT`), or defer (`DEFER`) a post-baseline/post-ack scope change | Ownership check |

## Public Scoped Token Routes (No Login Required; `Cache-Control: no-store`, `Referrer-Policy: no-referrer`)

| Method & Path | Scope Required | Purpose |
|---|---|---|
| `GET /api/share/[token]` | `CLARIFICATION` | Return sanitized project title, typed/conditional questions, and prior partial answers; reject expired/revoked tokens (`410`) |
| `POST /api/share/[token]/respond` | `CLARIFICATION` | Validate typed answers, enforce `submissionId` idempotency, reconcile into a new `ProjectRevision`, update session (`PARTIAL`/`COMPLETED`) |
| `GET /api/share/[token]/proposal` | `PROPOSAL` | Return immutable issued `ProposalSnapshot` and current acknowledgment status |
| `POST /api/share/[token]/acknowledge` | `PROPOSAL` | Verify `proposalId`, `version`, `proposalHash`, and explicit affirmative checkbox; record `ScopeAcknowledgment` (`403` for `CLARIFICATION` tokens) |
