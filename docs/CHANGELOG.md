# Changelog

## 3.1.1 — Warmer wording (2026-12-12)
- New home headline "Turn a messy client message into a clear plan", a friendlier intro, and warmer page guides, empty states, client page greeting ("Hi!" / "Namaste!") and link message, in English and Hinglish.
- Tests: 281 (with the live AI fix).

## 3.1.0 — Plain wording on every page (2026-12-12)
- Home says plainly what BriefReady is and who it is for (freelancers, small teams and agencies). Removed the 3-step line and the "Free · no login" badge.
- Every page starts with one line saying what the page is for and what to do there (steps 1 to 3, the "More" pages, `/tested`).
- Client page: neutral opening ("A few short questions about your bakery website", or "<name> has a few short questions…"), no more "freelancer" or "before sending you a quote". Plain topic names above each question and plain "why we ask" lines.
- Client questions (English and Hinglish) reworded: "we" instead of "I", web address instead of domain, clearer "when is it finished" question. Tap-to-pick answers are unchanged, so old answers still match.
- Risks, readiness, proposal groups (Clear work / Priced on a guess / Not included), sign-in bar and the "More" pages use everyday words. "Quote" now only appears where it is really about price.
- Tests: 270.

## 3.0.0 — Smit's BriefReady 3.0 combined with the Round 3 work (2026-12-11)
- Merged Smit's `v3` branch (cloud collaboration with Firebase sign-in, token share links, `/proposal/[token]` client portal with proposal snapshots and acknowledgment, scope change management, dependencies, feasibility and acceptance checks, eval panel, CI) on top of the 2.5.0 work, keeping the 11 Dec fixes (budget ranges like "15-20k tk", "photos hm dedenge", short project names).
- **Email and password sign-in screen** in the collaboration bar (Sign in / Create account), with plain-word error messages.
- **Works without Firebase:** with no Firebase keys the app stays in "Local Browser Only" mode, the stateless WhatsApp answer link still works, and cloud routes answer with a clear "not configured" message. A broken client link now says so in plain words.
- Tests: 216.

## 2.5.0 — Round 3 promises: proposal, client answer link, real-message testing kit (2026-12-10)
- **Quote-ready proposal (new "3 Proposal" tab, `lib/proposal.ts`):** the checked brief becomes three groups: Quote now (client said it clearly), Priced on an assumption (still unclear, assumption written out and editable), Not in this quote (ruled out, later phase, seen on another site, corrected statements). Every line shows the client's exact words. BriefReady never fills a price: the freelancer types each one, and their own lines are tagged "Added by you". Totals, a check against the client's own budget ("Over the client's budget 'Budget 20k max' by ₹4,000"), terms, a still-to-confirm list, copy for WhatsApp or email, and print or save as PDF. Saved in the browser with the brief.
- **Client answer link (`/answer`, `lib/answer-link.ts`):** the Ask client tab makes a link with up to 5 questions (English or Hinglish). The client taps an option or types, then sends the answers back on WhatsApp or copies them. The questions live inside the link itself (after `#`, never sent to the server); no login, no database, nothing stored. A broken or edited link shows a clear message.
- **Answers close open points:** answers pasted back ("Order form on the site", "Keep WhatsApp ordering", "Cash on delivery") now settle the matching Unclear items and the Features decision, and a feature the client now asks for replaces the "seen on another site" item.
- **Simpler tabs:** 1 Overview, 2 Ask client, 3 Proposal, History. Evidence, Risks, Ambiguity, Brief and Inspector sit behind "More checks".
- **Real-world testing kit:** `fixtures/real/` (empty on purpose, template inside), `npm run eval:real` scores BriefReady against labels a person wrote first and writes `docs/REAL_WORLD_RESULTS.md` (counts only, no message text), and `docs/REAL_WORLD_TESTING.md` covers consent, anonymising and labelling. No real messages or results are included yet.
- Tests: 205 (new `tests/proposal.test.ts`, `tests/answer-link.test.ts`).

## 2.4.0 — Trust fixes from the judge audit (2026-12-09)
From five trust cases run on the live app. Quotes were always exact, but in three cases a real quote backed the wrong claim.
- **Corrections (`lib/rules/corrections.ts`):** "Initially I said no checkout. Actually we need checkout" keeps only the later statement. The earlier words are struck through on the Overview with "Replaced by the client's correction", and the client is not asked to confirm again. Works for "actually", "instead", "change of plan", "pehle maine kaha tha", "ab ...". A plain contradiction with no correction wording is still flagged as a question.
- **Claim must match its quote (`lib/evidence/claim.ts`):** an AI label must name something its own quote says ("Deferred: payments" on "we need checkout at launch" is rejected), and a "Deferred" label needs a sentence that defers something. Failing items drop to Unclear with the reason in the Inspector and count as downgraded.
- **Current setup:** "Abhi WhatsApp pe orders lete hain" or "currently we take bookings by phone" describes today, not a request. It is Unclear, tagged "Current setup", and the first question asks whether the new site keeps it.
- **Later badge:** items pushed to a later phase show "Later" (not Confirmed) in the evidence list and on the message. "Payments can wait" and "hold off" now count as later.
- **Smarter questions:** "Friday tak possible hai kya?" asks which Friday and whether it is fixed. A date that depends on something ("depends on whether the photos are ready") asks what happens if it is late. "₹30k max for phase 1" keeps "phase 1 only" on the budget and asks what phase 1 includes. Checkout now with payments later asks how customers pay at launch. "I like the look of their site" asks for the link.
- **Content readiness:** "whether the photos are ready" makes Content owner Unclear (who and when), not Missing.
- **Overview:** shows the first 3 questions, the rest behind "Show more". Copy follows what is shown.
- **Live re-test follow-ups:** a "Current setup" item the AI files under another decision moves to Features. Features seen only on a competitor's site ("Our competitor has customer accounts") stay visible as "Seen on another site, not requested", and the client is asked "now, later, or not at all?" instead of "how should it work?".
- **AI prompt:** told about corrections, current setup, phase scope and label-quote match. Code enforces all of these either way.

## 2.3.0 — Hindi typed in English letters (2026-12-09)
Tested on 48 romanised Hindi client messages (spelling variants, shorthand, slang, typos).
- **Spellings and shorthand (`lib/rules/typos.ts`):** chiye/chaye, mko/mjhe, krdo/krwana, kl tk, hjar/hzar, rupye, mhine/hfte, phle, ap/hm and many more. Hindi numbers before a unit ("teen page", "do din") become digits; "4 se 5" reads as a range; "bad me" reads as "baad mein". One never-English word ("chahiye", "nahi", "mein") is enough to spot a Hinglish message.
- **Purpose:** "gym ki website bana de", "school ki website", "logo design karwana hai"; a page count ("Teen page ki site") is no longer read as the purpose.
- **No, not now, later:** "mat banao", "koi zarurat nahi", "mobile app nahi" are a no. "abhi mat banao, baad me dekhte hai" is a later phase, not a hard no.
- **Money:** "se upar nahi", "se zyada nahi", "tak", "se kam me" are budget ceilings; "paise 8000 tak"; vague "budget ka abhi pakka nahi", "paisa koi problem nahi", "budget thoda kam hai".
- **Dates:** "Holi tak", "kal subah tak", "agle hafte tk", "is mahine ke end tak". "Jaldi bata dena" (reply soon) is not a deadline.
- **Features and more:** product counts ("10 se 12 products"), Razorpay makes the payment gateway clear, "payment karunga" is the client paying (not a feature), languages ("hindi aur english dono mein"), "content aur photos sab main dunga", "domain le liya hai maine", "hosting domain sab aapko hi karna hai", done criteria "jab ... sahi chale tab" and "approve hone ke baad".
- **One item, not two:** "hosting ka pata nahi" shows once, as undecided.

## 2.2.0 — Hindi, Hinglish and duplicate clean-up (2026-12-09)
- **No more duplicates (`lib/merge.ts`):** when AI and rules point at the same words, one item is kept (AI label, stricter status, all evidence, rules' numbers). Trailing full stops in AI quotes are trimmed and nested quotes dropped. A budget ceiling is never labelled "Excluded".
- **Hindi script (`lib/rules/typos.ts`):** common Devanagari words and digits are read in their Hinglish form, so the same rules work. Quotes stay in Hindi.
- **Hinglish spellings:** chaiye, k liye, nhi, krna h, hazaar, rupay, lac and more. Brand names (Hostinger, Razorpay) are never "corrected", and English words like "me" are only read as Hindi inside a Hinglish message.
- **More Hinglish patterns:** purpose ("restaurant ka app banana hai", "landing page bana do", "Logo banana hai meri cafe ke liye"), "bas ek hi page", "2 din me", "Domain humare paas hai, hosting aap kar dena", "text aap likh dena", done criteria ("Jab hum approve karenge", "Mobile pe achha dikhna chahiye"), Hinglish vague words, and look-and-feel words no longer listed as features.
- **Hinglish questions by default** for Hinglish or Hindi messages, with Hinglish wording for each conflict type.
- **English fixes:** "dont need" without an apostrophe, "Not sure about budget" (was read as an exclusion), "$800, launch" (the "l" was read as lakh), page names in the sentence after a page count, page-list names not repeated as features, "Hosting on Hostinger", "site redesign", "budget not decided / same as last time".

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
