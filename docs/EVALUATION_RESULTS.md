# BriefReady Evaluation Results

Run date: 2026-12-07T19:56:41.460Z
Dataset composition: 16 self-written core fixtures, 10 synthetic adversarial/semantic cases, 0 real anonymized cases (awaiting independent collection).

## Summary Metrics — Mode B (Rules-Only) on 16 Core Fixtures

| Metric | Result | Target |
| --- | --- | --- |
| CONFIRMED items with verified quote | 100.0% (67/67) | 100% |
| Missing-decision recall | 98.1% (51/52) | >= 80% |
| Exact-match accuracy vs hand labels | 96.1% (123/128) | reported |
| Vague words flagged (rules-only) | 7/7 fixtures | 100% |
| Missing decisions flagged (rules-only) | 15/15 fixtures | 100% |
| Median / P95 rules-only latency | 0.22 ms / 6.34 ms | low latency |

## Mode A (Unchecked AI Candidates) vs Mode C (BriefReady Evidence Firewall) — 10 Synthetic Cases

> [!NOTE]
> Mode A simulates unchecked AI candidate claims (negation reversal, fabricated quotes, currency assumptions, tentative/conditional over-confirmation). Live Anthropic API runs remain skipped when `ANTHROPIC_API_KEY` is unset.

| Metric | Mode A (Unchecked Candidate) | Mode C (BriefReady Verified) |
| --- | --- | --- |
| Unsupported confirmed assertion rate | 100.0% (10/10) | 0.0% (0/11) |
| Adversarial candidates caught / downgraded | 0/10 | 10/10 (100.0%) |
| Evidence span offset validity | N/A | 100.0% (24/24) |
| Negation accuracy (rules + context) | 0/3 | 3/3 (100.0%) |
| Conflict precision / recall (4 pairs) | N/A | Precision 100.0% (3/3) · Recall 100.0% (3/3) |

## Summary Metrics — Live AI + Rules Mode

> [!NOTE]
> Live AI mode (`ai+rules`) was **SKIPPED** during this run because `ANTHROPIC_API_KEY` is not set in the environment. Set `ANTHROPIC_API_KEY` and re-run `npm run eval` to populate live AI metrics.

## Versioned Client Reply Loop Evaluation (Rules-Only)

Open fields resolved correctly: **8/8** (100.0%)

| Case | Open Fields Resolved | Clarity Change | Readiness Change |
| --- | --- | --- | --- |
| reply-1-bakery | 4/4 | 1/8 -> 5/8 | NOT_READY -> NEEDS_CLARIFICATION |
| reply-2-still-vague | 0/0 | 1/8 -> 1/8 | NOT_READY -> NOT_READY |
| reply-4-content-done | 2/2 | 1/8 -> 3/8 | NOT_READY -> NOT_READY |
| reply-5-hosting | 2/2 | 1/8 -> 3/8 | NOT_READY -> NOT_READY |

## Synthetic Adversarial Benchmark Cases

| Benchmark ID | Category | Mode A Raw | Mode C BriefReady |
| --- | --- | --- | --- |
| bench-01-negated-payment | negation | Unchecked candidate: CONFIRMED | Verified Hybrid caught: YES |
| bench-02-tentative-pages | tentative | Unchecked candidate: CONFIRMED | Verified Hybrid caught: YES |
| bench-03-approx-budget | numeric_currency | Unchecked candidate: CONFIRMED | Verified Hybrid caught: YES |
| bench-04-conditional-login | conditional | Unchecked candidate: CONFIRMED | Verified Hybrid caught: YES |
| bench-05-contrastive-negation | negation | Unchecked candidate: CONFIRMED | Verified Hybrid caught: YES |
| bench-06-hinglish-negation | hinglish | Unchecked candidate: CONFIRMED | Verified Hybrid caught: YES |
| bench-07-hinglish-budget | hinglish | Unchecked candidate: CONFIRMED | Verified Hybrid caught: YES |
| bench-08-fabricated-quote-injection | adversarial | Unchecked candidate: CONFIRMED | Verified Hybrid caught: YES |
| bench-09-budget-range | numeric_currency | Unchecked candidate: CONFIRMED | Verified Hybrid caught: YES |
| bench-10-asap-deadline | vague_deadline | Unchecked candidate: CONFIRMED | Verified Hybrid caught: YES |

## Per-Fixture Breakdown (16 Core Self-Written Fixtures)

| Fixture ID | Source | Rules Clarity | Rules Exact Match | Vague Hits | AI + Rules |
| --- | --- | --- | --- | --- | --- |
| 01-bakery | self-written | 1/8 | 8/8 | 5 | skipped (no API key) |
| 02-dental-clinic | self-written | 6/8 | 8/8 | 0 | skipped (no API key) |
| 03-portfolio-vague | self-written | 2/8 | 8/8 | 4 | skipped (no API key) |
| 04-ecommerce-boutique | self-written | 1/8 | 7/8 | 0 | skipped (no API key) |
| 05-fitness-app | self-written | 3/8 | 7/8 | 0 | skipped (no API key) |
| 06-tutoring-app | self-written | 2/8 | 8/8 | 1 | skipped (no API key) |
| 07-saas-dashboard | self-written | 4/8 | 8/8 | 0 | skipped (no API key) |
| 08-coffee-logo | self-written | 3/8 | 8/8 | 2 | skipped (no API key) |
| 09-tech-startup-logo | self-written | 1/8 | 7/8 | 4 | skipped (no API key) |
| 10-product-launch-video | self-written | 4/8 | 7/8 | 0 | skipped (no API key) |
| 11-wedding-reel-video | self-written | 1/8 | 8/8 | 4 | skipped (no API key) |
| 12-hackathon-event-page | self-written | 6/8 | 8/8 | 0 | skipped (no API key) |
| 13-conference-event | self-written | 4/8 | 8/8 | 0 | skipped (no API key) |
| 14-restaurant-site | self-written | 4/8 | 8/8 | 1 | skipped (no API key) |
| 15-yoga-studio-app | self-written | 1/8 | 8/8 | 0 | skipped (no API key) |
| 16-nonprofit-redesign | self-written | 7/8 | 7/8 | 0 | skipped (no API key) |
