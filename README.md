# BriefReady

**Turn a messy client message into a clear plan.**

Live app: **https://brief-ready-ten-red.vercel.app**
Tested on 54 real client requests: **https://brief-ready-ten-red.vercel.app/tested**

Team **-0Degree**: Harshita Zope (team lead), Smit Patil, Diya Kothari.

---

## What it does

Freelancers, small teams and agencies get project requests like *"Bakery ki site chahiye, budget 20k max, Friday tak possible hai kya?"*.
They quote a price, then find out later what the client really meant. BriefReady sits in between.

1. **Check.** Paste the client's message (English or Hinglish). BriefReady fills 8 boxes that every website job
   needs: purpose, pages, features, who gives text and photos, deadline, budget, domain and hosting, and when the job
   counts as done. Each box is marked **Confirmed**, **Unclear** or **Missing**, and every Confirmed box shows the
   client's exact words as proof.
2. **Ask the client.** Only the open points become short, plain questions. Send them as a link the client answers on
   their phone, in English or Hinglish. Answers come back into the brief and close the open points.
3. **Proposal.** A quote-ready proposal in three parts: *Clear work*, *Priced on a guess*
   (still unclear, the guess is written down) and *Not included* (ruled out or later). You type every
   price. BriefReady never guesses a price and never adds scope the client did not say.

AI reads the message, but code checks it. An AI answer only counts if its quote is really in the message and the
quote really says what the label claims. If the AI is down or out of free quota, rule-based checks keep the app
working.

## The 3 improvements promised in Round 2

| Promise | Where to see it |
| --- | --- |
| **Client answer link**: the client answers on a phone, no app or account needed | Step 2 "Ask the client", then "See what the client sees". Two kinds: a plain link (answers come back on WhatsApp, nothing is stored) and a secure cloud link (answers sync into the brief by themselves). |
| **Real-world testing on 50+ real client messages** | `/tested` page and `docs/PUBLIC_POSTS_TESTING.md`. 54 real public client requests, marked by hand before the app was run. |
| **Quote-ready proposal export** | Step 3 "Proposal": copy for WhatsApp or email, print or save as PDF, or (with cloud sync) send a locked, dated version the client can approve. |

## Demo access (for judges)

- **No sign-up needed.** Open the live app and tap **Try an example**, or paste any client message.
- For cloud sync, secure client links and proposal approval, press **Try as guest (no sign-up)** in the sign-in bar
  under the message box. Each guest gets their own empty workspace.
- Everything else works with no login at all; work is saved in your browser.

## Main features

- 8 decision boxes with Confirmed / Unclear / Missing tags, a split bar and a "ready to quote" meter
- Every Confirmed point backed by the client's exact words
- English and Hinglish (Hindi typed in English letters), common typos and shorthand ("pls", "websit", "hostng")
- Catches clashes ("budget 20k" and later "30k"), corrections ("Actually we need checkout"), ranges ("25-30k"),
  "no login" exclusions and "baad mein" (later) items
- Serious risk check: unsafe, illegal or deceptive asks (for example an adult site with no age or consent checks,
  or hiding the business type from a payment company) are flagged in red with the client's words, and the price is
  put on hold until they are settled
- Plain, friendly wording for non-technical users; every page opens with one line on what to do there
- Short client questions with tap-to-pick answers, plus "Describe your brand" and "Drop your inspos" (favourite
  websites, styles, colours, pictures)
- Client replies close open points; risks update with them
- Proposal with prices you type, terms, done-checks, and versions locked with a SHA-256 hash; the client can
  acknowledge the scope
- History of every version and what changed, scope-change tracking after the client approves
- Optional cloud sync (Firebase): sign in with Google, email or as a guest
- Work saved in the browser, so a refresh never loses it
- Privacy: emails and phone numbers are hidden before anything is sent to the AI

## Test results

- **279 automated tests** pass (`npm test`), covering the rules, AI checks, Hinglish, the reply loop, the proposal,
  the client link, cloud security and the serious risk check.
- **Long messages:** if a few AI items fail the checks, the good ones are kept instead of losing the whole AI answer
  (tested with a 3,999-character request).
- **54 real client requests** (public Freelancer.in posts, marked by hand first), live AI + rules:
  - 83% of open points caught
  - 100% of Confirmed points backed by the client's exact words
  - 58% same mark as the hand mark on all 8 decisions
  - median 2.8 seconds per message
- Weak spots are listed honestly on `/tested` and in `docs/PUBLIC_POSTS_TESTING.md`. All 54 posts are in English;
  Hinglish is covered by our own test set.

## Tech stack

| Part | What we use |
| --- | --- |
| App | Next.js 15 (App Router), React 19, TypeScript (strict) |
| Styling | Tailwind CSS 4; all colours are theme tokens in `app/globals.css` |
| AI | Google Gemini (free tier), called from the server only; Zod checks every AI answer |
| Checks | Our own rules: quote matching, negation and "later" detection, numbers and currency, Hinglish |
| Cloud (optional) | Firebase Authentication + Cloud Firestore through the server Admin SDK |
| Tests | Vitest, ESLint, GitHub Actions CI |
| Hosting | Vercel |

Architecture diagrams: `docs/ARCHITECTURE.md` and `docs/ROUND_3_ARCHITECTURE.md`.

```text
Client message
  -> input checks + hide emails and phone numbers
  -> AI reads it (optional)  |  rules read it (always)
  -> every AI answer checked: is the quote real, does it say what the label claims?
  -> 8 decisions + clashes + risks + questions
  -> client link -> answers -> brief updates -> proposal
```

## How to run it

You need **Node.js 22** and npm.

```bash
git clone https://github.com/tihsrax7/brief-ready.git
cd brief-ready
npm install
cp .env.example .env.local   # optional, see below
npm run dev
```

Open http://localhost:3000.

**It runs with no keys at all.** With an empty `.env.local` the app uses rule-based checks only and saves work in
the browser. To turn on the extras, fill these in `.env.local`:

- **AI:** `GEMINI_API_KEY` (free key from https://aistudio.google.com/apikey). Optional limits:
  `AI_DAILY_LIMIT` (default 200) and `AI_PER_MINUTE_LIMIT` (default 8).
- **Cloud sync:** `FIREBASE_SERVICE_ACCOUNT_JSON` and `FIREBASE_PROJECT_ID` on the server, plus
  `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` and `NEXT_PUBLIC_FIREBASE_PROJECT_ID`.
  Turn on Email, Google and Anonymous sign-in in Firebase Authentication.

Other commands:

| Command | What it does |
| --- | --- |
| `npm test` | Run all tests |
| `npm run lint` | Lint |
| `npx tsc --noEmit` | Type check |
| `npm run build` then `npm start` | Production build |
| `npm run eval:public` | Re-score the 54 real requests (`fixtures/public/`) |
| `npm run eval` | Run the made-up benchmark set |

## Project layout

```text
app/            pages: home (/), client link (/answer), proposal (/proposal/[token]), /tested, API routes
components/     UI: decision grid, questions, client link panel, proposal, history, sign-in bar
lib/            the engine: ai/, rules/, evidence/, collab/ (cloud), proposal.ts, answer-link.ts
tests/          Vitest tests
fixtures/       made-up examples and the 54 real public requests
docs/           architecture, testing write-ups, limits
```

## Limits, said plainly

- The checks are careful rules plus AI, not full language understanding. Long, tangled sentences can still be
  misread; that is why every point shows its quote so the user can check it.
- The free Gemini tier can be busy. The app then falls back to rules only and says so.
- Our 54 real requests are public job posts, not private client chats, and all are in English.
- More in `docs/KNOWN_LIMITATIONS.md`.

## What comes next

- Learn from the user's corrections so the same mistake is not repeated
- WhatsApp Business integration, so client replies arrive without copy and paste
- More project types beyond websites (apps, logos, video), each with its own decision boxes
- Fuller Hindi script (Devanagari) support and more Indian languages
- Saved price templates and payment milestones in the proposal

## Team and disclosure

- **-0Degree**: Harshita Zope (team lead: frontend, rules engine, security), Smit Patil (backend, AI pipeline,
  quote checker), Diya Kothari (research, documentation, presentation). See `docs/CONTRIBUTIONS.md`.
- AI coding assistants helped with code, tests and documents under the team's review, with every change checked by
  the automated tests. At runtime, Gemini is treated as an untrusted helper: its answers only count after our code
  checks them.
- Open-source libraries: Next.js, React, Tailwind CSS, Zod, Firebase, Vitest (all MIT or Apache 2.0).
