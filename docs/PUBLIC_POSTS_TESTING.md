# Testing on 54 real client requests

Round 3 promise: test BriefReady on 50+ real client messages. This is how we did it and what we found.
The results are also shown inside the app at **/tested** ("See how it did on real client requests" on the home page).

## What we tested on

- **54 real requests** that clients posted publicly on Freelancer.in when looking for someone to build a website
  or app (posted between October and December 2026). Each one keeps its link to the original post.
- These are **public posts, not messages from our own clients**. We did not write or change them. We copied the
  title, the posted budget band and the description exactly.
- We removed business names and cities (shown as `[BUSINESS]`, `[CITY]`). The posts had no phone numbers or emails.
- All 54 are in English. We found no public Hinglish requests we could use, so Hinglish is covered only by our
  own test set (`tests/romanised-hinglish.test.ts`).
- Files: `fixtures/public/p001.json` to `p054.json`.

## How we scored it

1. **Hand marks first.** For each post, each of the 8 decisions (purpose, pages, features, who gives content,
   deadline, budget, hosting and domain, when it counts as done) was marked Clear, Vague or Not said **before**
   the app was run. Marking rules: a posted budget band is Clear and an hourly rate is Vague; "ASAP" is a Vague
   deadline; "done" is Clear only when the post lists deliverables or acceptance checks; words like "modern" or
   "easy to navigate" on their own are Vague. The marks were written by one marker (our build assistant).
2. **AI + rules:** every post was sent to the live site's `/api/review` on 11 Dec 2026, one every 8 seconds.
3. **Rules only:** the same code with AI switched off (`AI_DISABLED=true npm run eval:public`).
4. Scores are computed by `lib/tested/score.ts` (unit tested in `tests/tested-score.test.ts`). The /tested page
   recomputes them from the saved outputs in `lib/tested/`, so it cannot show a number the outputs do not support.

## Results

| Measure | AI + rules (live) | Rules only |
| --- | --- | --- |
| Open points caught (hand mark Vague or Not said, app did not wrongly say Clear) | **83%** (220/265) | 95% (253/265) |
| "Clear" points backed by the client's exact words from the post | **100%** (386/386) | 100% (95/95) |
| Same mark as the hand mark, all 8 decisions | **58%** (251/432) | 56% (243/432) |
| Wrongly shown as Clear | 45 | 12 |
| Too careful (hand mark Clear, app said open) | 100 | 121 |
| Median time per post | 2.8 s | under 0.01 s |

Match by decision (AI + rules): purpose 63%, pages 61%, features 37%, who gives content 78%, deadline 91%,
budget 9%, hosting and domain 80%, when it counts as done 46%.

**What real clients leave out** (hand marks): 50 of 54 posts never say a deadline, 38 never say who provides the
content, and 36 never say who handles hosting and domain. Only 8 of 54 say clearly who supplies the content.

## Weak spots, said plainly

- **"Done" read too easily.** With AI, BriefReady sometimes treats general wishes ("responsive", "works well on
  mobile") or the job site's "Paid on delivery" label as a clear finish line. This is the main source of the 45
  wrong "Clear" marks. The quote is always real, but it does not always prove the point.
- **Template text misread.** The job site hides links as "[login to view URL]"; BriefReady sometimes reads this as
  a login feature and asks about it.
- **Some "Excluded" labels are wrong** in long sentences (for example, a book site's must-have integrations were
  listed as excluded in one post).
- **Budget is a policy difference, not a bug.** BriefReady marks every price range as Vague on purpose, because a
  freelancer still needs one final number. Our hand marks called a posted range Clear, so budget agrees on only 5
  of 54. If ranges count as Vague, budget agrees on 54 of 54 and the overall match is 69%. We report the stricter
  58%.
- **Free AI limits.** On the first pass the free Gemini tier was busy for 13 of 54 posts; the app fell back to
  rules only, as designed, and showed a note. We re-ran those 13 until the AI answered.
- One marker, English only, and public posts are tidier than real WhatsApp chats.

## Rerun it

```bash
AI_DISABLED=true npm run eval:public                       # rules only, runs locally
npm run eval:public -- --from=<saved live responses.json>  # score saved /api/review responses
```
