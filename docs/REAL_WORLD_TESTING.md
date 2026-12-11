# Real-world testing (Round 3 promise: 50+ real client messages)

Goal: check BriefReady on **real** client messages, not ones we wrote ourselves.
No message, label or result in this repo may be made up.

> **Done for Round 3:** we tested on 54 real public client requests (job posts with source links).
> See `docs/PUBLIC_POSTS_TESTING.md` and the in-app page `/tested`. The kit below stays for messages
> collected directly from clients later.

## 1. Collect (target 50+)

- Ask freelancers, agency friends, college clubs and small shop owners for client messages they
  actually received (WhatsApp, email, DM). Mix English, Hinglish and short or messy ones.
- Ask before you take one. Use this line:
  > "Can I use this client message, with names and numbers removed, to test a student project?
  > It is only stored in our test folder."
- Only keep messages where the answer was yes. Set `"consent": true` only then.

## 2. Anonymise

Before saving, replace:
- names with `[NAME]`, business names with `[BUSINESS]`
- phone numbers, emails, addresses, links with `[PHONE]`, `[EMAIL]`, `[ADDRESS]`, `[LINK]`
Keep everything else as it was: spelling mistakes, Hinglish, emojis and amounts stay.

## 3. Label first, then run

For each message, a teammate who has **not** run it through the app writes the 8 labels:
Confirmed (the client clearly said it), Unclear (said, but vague or open), Missing (not said).
The 8 decisions are purpose, pages, features, content owner, deadline, budget, hosting and
domain, done criteria. When two teammates disagree, talk it through and write the agreed label.

Save as `fixtures/real/r001.json` using `fixtures/real/TEMPLATE.json.txt`.
The sheet `docs/real-labels-template.csv` is there if you prefer to label in a spreadsheet first.

## 4. Run

```
npm run eval:real                    # AI + rules if GEMINI_API_KEY is set
AI_DISABLED=true npm run eval:real   # rules only
```

This writes `docs/REAL_WORLD_RESULTS.md` with counts only (no message text):
exact labels, Confirmed items backed by a real quote, gaps wrongly shown as Confirmed,
results by language, and a person-vs-app table. Mind the Gemini free-tier limit when running AI
on 50+ messages (the script runs them one by one).

## 5. Report honestly

- Say how many messages, from how many people, and how many were Hinglish.
- Show the misses too. Fix the top 3 patterns, re-run, and show before and after.
