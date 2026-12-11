# Baseline Verification Results (Pre-2.0 Upgrade)

**Verified At:** 2026-12-08T01:10:57+05:30  
**Commit:** `763e1c8`

## Commands & Actual Outcomes

| Check | Command | Outcome | Details |
|---|---|---|---|
| Unit & Integration Tests | `npm test` | **Passed** | 10 test files, 42/42 tests passed (`vitest run`) |
| ESLint | `npm run lint` | **Passed** | 0 errors, 0 warnings |
| TypeScript | `npx tsc --noEmit` | **Passed** | 0 type errors (strict mode) |
| Production Build | `npm run build` | **Passed** | `/` (`26.2 kB`), `/api/review` (`120 B`) |
| Evaluation Harness | `npm run eval` | **Passed (Rules-Only) / AI Skipped** | `ANTHROPIC_API_KEY` not set; live AI skipped |

## Baseline Evaluation Numbers (Rules-Only, 16 Self-Written Fixtures)

- **Fixtures:** 16 (`0` real anonymized, `16` self-written)
- **CONFIRMED items with verified quote:** `100.0%` (`66/66`)
- **Missing-decision recall:** `100.0%` (`52/52`)
- **Exact-match accuracy vs hand labels:** `97.7%` (`125/128`)
- **Vague words flagged (rules-only):** `7/7` fixtures with vague words
- **Missing decisions flagged (rules-only):** `15/15` fixtures with missing decisions
- **Client reply loop (5 synthetic cases):** `8/8` (`100.0%`) open fields resolved correctly
- **Live AI (`ai+rules`) mode:** **SKIPPED** (no `ANTHROPIC_API_KEY` configured in environment)

## Round 3 Baseline (`v3`, Commit `b2c80ad` merged on `a892144`)

**Verified At:** 2026-12-11T11:27:31+05:30

| Check | Command | Outcome | Details |
|---|---|---|---|
| Unit & Integration Tests | `npm test` | **Passed** | 26 test files, 205/205 tests passed (`vitest run`) |
| TypeScript | `npx tsc --noEmit` | **Passed** | 0 errors (strict mode) |
| ESLint | `npm run lint` | **Passed** | 0 errors, 0 warnings |
| Production Build | `npm run build` | **Passed** | `/`, `/answer`, `/api/review` built cleanly |
| Real-World Eval | `npm run eval:real` | **Pending Data** | `0` real anonymized messages collected yet in `fixtures/real/` |
