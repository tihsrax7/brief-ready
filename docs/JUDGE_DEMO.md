# Judge Demonstration Script (Reproducible)

**Note:** If running without an API key, BriefReady automatically runs in `RULES_ONLY` mode, and the **Saved example** button loads the verified offline bakery demo output.

## Recommended 3-Minute Flow

1. **Initial Analysis (Screen A):**
   - Click **Example A — Bakery website** (`Synthetic demo`), then click **Analyze request** (or **Saved example** for offline demo).
2. **Overview & Readiness Gate:**
   - Show the `1 / 8` Clarity Score alongside the `NOT READY` Readiness badge and critical blockers (cake ordering ambiguity, ASAP deadline without date, missing pages/acceptance criteria).
3. **Requirements & Evidence Verification (`Review` tab):**
   - Click `"website for our bakery"` -> highlights and scrolls directly to the original span in `Message 1`.
   - Filter by **Exclusions** -> show `"We don't need a login system"` is explicitly `EXCLUDED`, never added to deliverables.
   - Click **Inspect checks** on `"Budget is flexible"` or `"ASAP"` to show deterministic verification reason codes.
4. **Ambiguity Simulator & Scope Risks (`Ambiguity` & `Risks` tabs):**
   - Open **Ambiguity** -> show how `"a way for people to order cakes"` branches into 3 hypothetical implementations (WhatsApp Ordering vs. Order Request Form vs. Full E-commerce Checkout) marked `Hypothetical — Not Client Confirmed`.
5. **Client Reply Loop & Scope Baseline (`Questions` & `History` tabs):**
   - Open **Questions** -> copy prioritized questions, then paste Reply 1:
     `We need four pages: Home, Menu, About and Contact. Customers should order through WhatsApp. Maximum budget is ₹15,000. We will provide all photos and text.`
   - Watch Clarity jump, ordering resolve to WhatsApp, and answered questions disappear.
   - Open **History** -> click **Set current scope as baseline** (`v2`).
   - Paste Reply 2 in **Questions**: `Actually, also add online payments and an admin dashboard.`
   - Show **History** flagging `Post-Baseline Scope Changes Detected` and reopening budget/deadline review without deleting earlier evidence.
6. **Live Trust Inspector (`Inspector` tab):**
   - Inspect actual pipeline stages, timings, and click **Run controlled candidate-rejection demo** (clearly labeled `Controlled Test Fixture`) to show BriefReady rejecting `"50 pages fabricated"` (`EVIDENCE_NOT_FOUND`), `"ASAP"` (`VAGUE_LANGUAGE`), and `"Login system required"` (`CONTEXT_MISMATCH` against `"don't need a login system"`).
7. **Brief & Export (`Brief` tab):**
   - Show **Explicit Exclusions**, **Pending/Conditional Items**, **Confirmed Deliverables Checklist**, and **Copy as Markdown / Print / PDF**.
