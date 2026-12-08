# Judge FAQ

### 1. Why not use ChatGPT directly?
A general chat prompt guesses missing details, blends tentative ideas into confirmed deliverables, reverses negations when quoting loosely, and loses provenance across multiple follow-up messages. BriefReady acts as a deterministic **requirements firewall**: every claim must match exact source offsets, pass clause-level negation/tentative/numeric checks, preserve explicit exclusions, and maintain `To be confirmed` for anything unverified.

### 2. What does the deterministic engine contribute?
All 8-decision scoring, vague-word detection (`18` patterns), concrete vs. relative date classification, Hinglish pattern extraction, clause-level negation/conditional/tentative checks, numeric/currency bounds validation, semantic normalization (`feature.*`, `deliverable.*`), conflict detection, scope risk analysis, ambiguity simulation, readiness gating, and dependency-ranked questions run deterministically in pure TypeScript (`~0.31 ms` median across 16 fixtures) with zero AI dependency.

### 3. How does evidence verification work, and why is quote existence alone insufficient?
Checking `request.includes(quote)` fails when a quote appears inside a negated or tentative sentence (`"We do not need online payments"` contains `"online payments"`). BriefReady first maps normalized quotes back to exact original-text character offsets (`EvidenceSpan`), then inspects the local clause (`extractLocalClause` + `inspectClauseContext`) for negation, contractions, conditionals, tentative wording, open questions, and numeric/currency consistency (`checkNumericConsistency`).

### 4. How are contradictions handled vs. compatible additions?
Requirements normalize to granular semantic keys (`deliverable.page.menu`, `deliverable.page.contact`, `constraint.budget.maximum`). Adding a Contact page alongside a Menu page produces zero conflict. Changing `"₹15,000"` to `"Maximum ₹10,000"` or `"four pages"` to `"six pages"` triggers a typed conflict (`BUDGET_CONTRADICTION`, `NUMERIC_CONTRADICTION`) preserving both quotes so the user chooses **Keep previous**, **Accept new**, or **Leave unresolved**.

### 5. What happens when AI is unavailable?
If `GEMINI_API_KEY` is missing, `AI_DISABLED=true` is set, or the Gemini API times out (`15s`), hits its free quota or the daily AI cap, errors, or fails Zod validation, `/api/review` automatically returns a verified `RULES_ONLY` review with an explicit `fallbackReason` shown in the UI and **Live Trust Inspector**.

### 6. How is user privacy handled?
BriefReady has no database, no login, no persistent history, and never logs request text (`console.log` is absent from `app/`, `components/`, and `lib/`). Optional PII masking (`lib/rules/pii.ts`) replaces emails and Indian/international phone numbers with tokens (`[EMAIL_1]`, `[PHONE_1]`) before external AI calls and unmasks them locally.

### 7. How are hallucinations mitigated, and what are the remaining limitations?
No system can guarantee zero semantic errors on arbitrary prose. BriefReady prevents unsupported assertions from entering confirmed scope by rejecting missing quotes (`EVIDENCE_NOT_FOUND`), catching polarity reversals (`CONTEXT_MISMATCH`), and blocking currency/numeric overreach (`NUMERIC_MISMATCH`, `CURRENCY_AMBIGUOUS`). Remaining limitations (clause-heuristic bounds, Romanized Hinglish only, synthetic dataset coverage) are documented in `docs/KNOWN_LIMITATIONS.md`.

### 8. How is AI assistance disclosed?
AI coding tools assisted in building this repository under team `-0Degree`'s architecture and verification harness; runtime AI extraction uses the Google Gemini API strictly as an untrusted candidate generator on the server.
