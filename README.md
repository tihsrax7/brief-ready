# BriefReady

**BriefReady is the requirements firewall between a vague client request and project execution.**

*AI proposes. Evidence constrains. Rules validate. Humans decide.*

Freelancers frequently receive incomplete or ambiguous project requests over WhatsApp or email. BriefReady transforms unstructured client messages and follow-up replies into an evidence-grounded, editable project brief—separating **source-supported scope**, **explicit exclusions**, **unclear/tentative items**, and **missing decisions**, while surfacing **scope risks**, **implementation ambiguities**, and **readiness blockers**.

---

## Core Capabilities

- **Evidence Integrity Engine (`lib/evidence/`):** Verifies not just quote existence after Unicode/whitespace normalization (`lib/verify/quote.ts`), but also local clause polarity (negation/exclusions), tentative/deferred wording, conditionals, open questions, and numeric/currency consistency.
- **Normalization & Conflict Engine (`lib/normalize.ts`, `lib/conflicts.ts`):** Maps requirements to semantic keys (`feature.whatsapp_ordering`, `deliverable.page.menu`, `constraint.budget.maximum`) so compatible additions coexist while genuine contradictions surface with side-by-side evidence.
- **Versioned Client Reply Loop (`lib/versions.ts`, `lib/workspace.ts`):** Maintains immutable `SourceMessage[]` history across multiple consecutive replies, tracks `ProjectRevision` diffs, and flags post-baseline scope expansion.
- **Scope Risk Intelligence (`lib/risks.ts`):** Explains *why* unresolved items matter and clears risks automatically once resolved.
- **Ambiguity Impact Simulator (`lib/ambiguity.ts`):** Shows hypothetical implementation paths (e.g., WhatsApp Ordering vs. Order Request Form vs. Full E-commerce) without promoting unconfirmed options into scope.
- **Clarity Score & Readiness Gate (`lib/readiness.ts`):** Preserves the transparent `n / 8` Clarity Score alongside `NOT_READY`, `NEEDS_CLARIFICATION`, `READY_FOR_REVIEW`, and `READY_FOR_APPROVAL`.
- **Adaptive Project Templates & Hinglish (`lib/templates.ts`, `lib/rules/hinglish.ts`):** Supports 9 project categories and common Romanized Hinglish request patterns while keeping original quotes intact.
- **Live Trust Inspector (`lib/trace.ts`):** Reports real post-execution pipeline stages, timings, candidate rejections, and includes a controlled test-fixture demonstration mode.
- **Interactive Client Clarification Portal & Auto-Sync (`app/answer/page.tsx`, `lib/collab/`):** Supports both zero-server stateless `#a=` WhatsApp links and opt-in Connected Mode with scoped expiring tokens, typed/conditional questions, idempotent submissions, and automatic workspace revision sync.
- **Quote-Ready Proposals, Integrity Hashing & Scope Acknowledgment (`lib/proposal.ts`, `lib/collab/proposal-lifecycle.ts`, `app/proposal/[token]/page.tsx`):** Separates confirmed scope, assumptions, exclusions, and deferred items; uses freelancer-entered pricing with integer minor-unit totals; issues immutable SHA-256 verified snapshots; records explicit client scope acknowledgment; and tracks post-acknowledgment scope changes.
- **Dependency, Feasibility & Acceptance Intelligence (`lib/dependencies.ts`, `lib/feasibility.ts`, `lib/acceptance.ts`):** Surfaces downstream feature dependencies, categorized architectural/security feasibility warnings, and separates subjective quality words from measurable acceptance checks.
- **Brand and Inspiration ("Drop your inspos") (`lib/creative.ts`, `components/answer/CreativeSection.tsx`, `components/BrandPanel.tsx`):** Every client link also asks "Describe your product and brand" and ends with "Drop your inspos": website links, pictures of websites they like, style chips, ready colour palettes or their own colour, and taps on the freelancer's past work. With the plain WhatsApp link the answers come back as labelled lines ("Websites I like: ...") that BriefReady reads back into the brief without passing them through the scope rules; pictures go in the WhatsApp chat or as a Drive/Photos folder link. With cloud sync the client can also upload pictures: each is shrunk in the browser to a JPEG of at most 300 KB (longest side 1280 px), checked again on the server (JPG/PNG/WebP only), limited to 3 brand pictures and 3 inspo pictures per link, and stored in Firestore under the project.
- **Simple 3-step workspace:** 1 Check (the 8 decision boxes with Confirmed / Unclear / Missing tags and a split bar, top questions, top risks with risk dots, brand panel), 2 Ask client (link, questions, paste answers), 3 Proposal. Deeper checks sit under "More". Short plain-language questions in English and Hinglish, with tap-to-pick answers for domain/hosting and text/photos that the rules recognise when they come back.
- **Theme tokens (`app/globals.css`):** All colours, the header band and the page pattern are tokens in `:root`, so a new palette can be swapped in without touching components.
- **Professional Exports (`lib/brief.ts`, `lib/export.ts`):** Plain Text, Markdown, JSON, and print-ready PDF styles keeping `"To be confirmed"` intact for unconfirmed fields.

---

## Architecture Overview

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for Mermaid diagrams and module boundaries.

```text
Request / Reply -> Input Validation & Optional PII Masking
  -> [AI Candidate Extraction (optional) | Rules-Only Fallback]
  -> Zod Schema Validation -> Exact-Offset Quote Localization
  -> Clause Context & Numeric Bounds Verification
  -> Deterministic & Hinglish Rules -> Normalization & Conflict Engine
  -> Risks + Ambiguity Simulator + Readiness Gate + Smart Questions + Brief
```

---

## Tech Stack

- **Framework:** Next.js `15.5.29` (App Router), React `19.1.0`, TypeScript `5.8.3` (strict mode)
- **Styling:** Tailwind CSS `4.1.4`
- **Validation:** Zod `3.24.2`
- **AI:** Google Gemini REST API (`gemini-3.5-flash-lite`, free tier, server-side only, optional; rules-only fallback)
- **Optional Cloud Collaboration:** Firebase Authentication + Cloud Firestore via `firebase-admin` (server-side only) and `firestore.rules` (deny-by-default)
- **Testing & Eval:** Vitest `3.1.2`, `tsx` `4.19.3`, ESLint `9.25.0`

---

## Local Setup & Commands

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment (optional):**
   ```bash
   cp .env.example .env.local
   ```
   - `GEMINI_API_KEY`: Optional server-side Google Gemini key (free from https://aistudio.google.com/apikey). If omitted, BriefReady runs seamlessly in **`RULES_ONLY`** mode.
   - `AI_DAILY_LIMIT` / `AI_PER_MINUTE_LIMIT`: Caps on Gemini calls (defaults 200 per day, 8 per minute). When reached, the app falls back to rules-only mode.
   - `GEMINI_MODEL`: Model ID (defaults to `gemini-3.5-flash-lite`).
   - `AI_DISABLED`: Set `true` to force deterministic rules-only mode.
   - **Optional Connected Mode (Firebase):** Set `GOOGLE_APPLICATION_CREDENTIALS` (or `FIREBASE_SERVICE_ACCOUNT_JSON`) + `FIREBASE_PROJECT_ID` on the server, and `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID` for client sign-in. Leave blank to run in 100% Local-Only Mode.
3. **Run development server:**
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`.
4. **Verification commands:**
   - `npm test` — Run all Vitest unit, integration, security, regression, and acceptance tests.
   - `npm run eval` — Run the synthetic benchmark harness and write `eval-results.md` + `docs/EVALUATION_RESULTS.md`.
   - `npm run eval:real` — Run the real-world evaluation harness over `fixtures/real/*.json` (`docs/REAL_WORLD_TESTING.md`).
   - `npm run eval:public` — Score BriefReady on 54 real public client requests in `fixtures/public/` (results page `/tested`, write-up `docs/PUBLIC_POSTS_TESTING.md`).
   - `npm run lint` — Run ESLint.
   - `npx tsc --noEmit` — Strict TypeScript check.
   - `npm run build` — Build production bundle.

---

## Privacy, Security & Limitations

- **Hybrid Persistence (Local by Default):** In Local Mode (default), BriefReady stores zero user accounts, database rows, or request logs (`console.log` is absent from `app/`, `components/`, and `lib/`). Connected Mode is strictly opt-in, authenticates owners via Firebase ID tokens, hashes share tokens (`SHA-256`), enforces expiration and revocation server-side, and allows full project deletion.
- **Server-Side Keys:** `GEMINI_API_KEY`, `GOOGLE_APPLICATION_CREDENTIALS`, and `FIREBASE_SERVICE_ACCOUNT_JSON` stay server-side only.
- **Optional PII Masking:** Masks common emails and Indian/international phone numbers (`[EMAIL_1]`, `[PHONE_1]`) before external AI calls when enabled.
- **External Provider Note:** When hybrid AI mode is enabled with an API key, the masked request text is sent to the Google Gemini API. On Gemini's free tier, Google may use submitted content to improve its products, and the UI says so under the input box.
- **Known Limitations:** Clause heuristics are conservative and not full NLU; Hinglish rules cover Romanized Hindi patterns; local evaluation uses synthetic/self-written fixtures until real anonymized data is collected. See [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md).

---

## Team & Disclosures

- **Team -0Degree:** Harshita Zope, Smit Patil, Diya Kothari (see [docs/CONTRIBUTIONS.md](docs/CONTRIBUTIONS.md)).
- **AI Assistance Disclosure:** AI coding assistants were used to accelerate engineering, refactoring, test authoring, and documentation under team supervision and automated verification gates. Runtime AI extraction uses Google Gemini strictly as an untrusted candidate extractor constrained by deterministic verification code.
- **Libraries & Licenses:** Built on Next.js (MIT), React (MIT), Tailwind CSS (MIT), Zod (MIT), Vitest (MIT).
