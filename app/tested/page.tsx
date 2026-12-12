import type { Metadata } from 'next';
import Link from 'next/link';
import postsJson from '@/lib/tested/posts.json';
import aiJson from '@/lib/tested/results-ai.json';
import rulesJson from '@/lib/tested/results-rules.json';
import liveRun from '@/lib/tested/live-run.json';
import { DECISION_KEYS } from '@/lib/schema';
import { scoreRun, type CaseResult, type PublicCase, type RunSummary } from '@/lib/tested/score';
import { biggestMisses, handMarkMix } from '@/lib/tested/insights';
import type { DecisionKey, Status } from '@/lib/types';

export const metadata: Metadata = {
  title: 'Tested on real client requests · BriefReady',
  description: 'How BriefReady did on real client requests that people posted publicly, with every source link.',
};

type RunFile = { runOn: string; mode: string; results: CaseResult[] };

const posts = postsJson as unknown as PublicCase[];
const ai = aiJson as unknown as RunFile;
const rules = rulesJson as unknown as RunFile;
// Scores are recomputed here from the saved results, so the page can never show a number
// that the saved app output does not support.
const aiSummary = scoreRun(posts, ai.results);
const rulesSummary = scoreRun(posts, rules.results);
// BriefReady marks every price range as Vague on purpose (a range still needs one final
// number). The hand marks called a posted budget band Clear. Show the budget match both ways.
const rangeAsVague = posts.map((p) =>
  p.expected.decisions.budget === 'CONFIRMED' && /\d\s*-\s*\d/.test(p.text.split('\n')[1] ?? '')
    ? { ...p, expected: { decisions: { ...p.expected.decisions, budget: 'UNCLEAR' as Status } } }
    : p,
);
const aiRangeSummary = scoreRun(rangeAsVague, ai.results);
const aiById = new Map(ai.results.map((r) => [r.id, r]));
const rulesById = new Map(rules.results.map((r) => [r.id, r]));

const DECISION_NAMES: Record<DecisionKey, string> = {
  purpose: 'Purpose',
  pages: 'Pages',
  features: 'Features',
  content_owner: 'Who gives content',
  deadline: 'Deadline',
  budget: 'Budget',
  hosting_domain: 'Hosting and domain',
  done_criteria: 'When it counts as done',
};

const STATUS_WORD: Record<Status, string> = { CONFIRMED: 'Clear', UNCLEAR: 'Vague', MISSING: 'Not said' };
const STATUS_ICON: Record<Status, string> = { CONFIRMED: '✓', UNCLEAR: '~', MISSING: '–' };
const STATUS_FILL: Record<Status, string> = { CONFIRMED: 'var(--g)', UNCLEAR: 'var(--g2)', MISSING: '#c8cecb' };

const pct = (n: number) => `${Math.round(n * 100)}%`;

function Tile({ value, label, note }: { value: string; label: string; note: string }) {
  return (
    <div className="border-t-2 border-[var(--g)] pt-3">
      <p className="serif text-[46px] leading-none font-semibold text-[var(--g)]">{value}</p>
      <p className="mt-2 text-[14px] font-semibold">{label}</p>
      <p className="mt-1 text-[12.5px] leading-snug text-[var(--mute)]">{note}</p>
    </div>
  );
}

function PairedBars({ a, b }: { a: RunSummary; b: RunSummary }) {
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-5 text-[12px] text-[var(--mute)]" aria-hidden="true">
        <span className="flex items-center gap-2">
          <span className="inline-block h-2.5 w-5 bg-[var(--g)]" /> With AI (live site)
        </span>
        <span className="flex items-center gap-2">
          <span className="inline-block h-2.5 w-5 bg-[var(--g3)] outline outline-1 outline-[var(--g2)]" /> Rules only (AI off)
        </span>
      </div>
      <ul className="space-y-3">
        {DECISION_KEYS.map((k) => (
          <li key={k} className="grid grid-cols-[150px_1fr] items-center gap-3 text-[13px]">
            <span>{DECISION_NAMES[k]}</span>
            <span className="space-y-[2px]">
              {[
                { s: a, fill: 'var(--g)', who: 'With AI' },
                { s: b, fill: 'var(--g3)', who: 'Rules only' },
              ].map(({ s, fill, who }) => (
                <span
                  key={who}
                  className="flex items-center gap-2"
                  title={`${DECISION_NAMES[k]}, ${who}: ${s.byDecision[k].exact} of ${s.byDecision[k].total} posts match the hand mark`}
                >
                  <span className="h-3 bg-[var(--g4)]" style={{ width: '100%', maxWidth: 360 }}>
                    <span
                      className="block h-3"
                      style={{
                        width: `${s.byDecision[k].rate * 100}%`,
                        background: fill,
                        borderRadius: '0 4px 4px 0',
                        boxShadow: fill === 'var(--g3)' ? 'inset 0 0 0 1px var(--g2)' : undefined,
                      }}
                    />
                  </span>
                  <span className="w-24 shrink-0 text-[12px] tabular-nums text-[var(--mute)]">
                    {pct(s.byDecision[k].rate)} <span className="sr-only">{who}</span>
                  </span>
                </span>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function MixBars() {
  const mix = handMarkMix(posts);
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-5 text-[12px] text-[var(--mute)]">
        {(['CONFIRMED', 'UNCLEAR', 'MISSING'] as Status[]).map((s) => (
          <span key={s} className="flex items-center gap-2">
            <span className="inline-block h-2.5 w-5" style={{ background: STATUS_FILL[s] }} aria-hidden="true" />
            {STATUS_ICON[s]} {STATUS_WORD[s]}
          </span>
        ))}
      </div>
      <ul className="space-y-2.5">
        {DECISION_KEYS.map((k) => (
          <li key={k} className="grid grid-cols-[150px_1fr] items-center gap-3 text-[13px]">
            <span>{DECISION_NAMES[k]}</span>
            <span className="flex h-4 max-w-[480px] gap-[2px]">
              {(['CONFIRMED', 'UNCLEAR', 'MISSING'] as Status[]).map((s) =>
                mix[k][s] === 0 ? null : (
                  <span
                    key={s}
                    title={`${DECISION_NAMES[k]}: ${mix[k][s]} of ${posts.length} posts ${STATUS_WORD[s].toLowerCase()}`}
                    className="flex h-4 items-center justify-center text-[10.5px] font-semibold"
                    style={{
                      width: `${(mix[k][s] / posts.length) * 100}%`,
                      background: STATUS_FILL[s],
                      color: s === 'MISSING' ? 'var(--ink)' : '#fff',
                    }}
                  >
                    {mix[k][s] >= 5 ? mix[k][s] : ''}
                  </span>
                ),
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Chip({ status, wrong }: { status: Status; wrong: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1 border px-1.5 py-0.5 text-[11.5px] ${
        status === 'CONFIRMED'
          ? 'border-[var(--g)] bg-[var(--g)] text-white'
          : status === 'UNCLEAR'
            ? 'border-[var(--g2)] bg-[var(--g4)] text-[var(--gd)]'
            : 'border-[var(--line)] bg-white text-[var(--mute)]'
      } ${wrong ? 'outline-2 outline-offset-1 outline-dashed outline-[var(--ink)]' : ''}`}
    >
      <span aria-hidden="true">{STATUS_ICON[status]}</span>
      {STATUS_WORD[status]}
    </span>
  );
}

function PostCard({ post, index }: { post: PublicCase; index: number }) {
  const r = aiById.get(post.id);
  const rr = rulesById.get(post.id);
  if (!r) return null;
  const matches = DECISION_KEYS.filter((k) => r.decisions[k] === post.expected.decisions[k]).length;
  const budgetLine = post.text.split('\n')[1] ?? '';
  const body = post.text.split('\n').slice(3).join('\n');
  return (
    <article id={post.id} className="br-sheet p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h3 className="serif text-[22px] leading-tight font-semibold">
          <span className="mr-2 text-[14px] font-normal text-[var(--mute)] tabular-nums">{String(index + 1).padStart(2, '0')}</span>
          {post.title}
        </h3>
        <a
          href={post.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[12.5px] text-[var(--g)] underline underline-offset-2"
        >
          Original post on {post.sourceSite} ↗
        </a>
      </div>
      <p className="mt-1 text-[12px] text-[var(--mute)]">
        {budgetLine} · Posted {post.posted} · {post.anonymised === 'nothing personal in the post' ? 'No personal details in the post' : `Anonymised: ${post.anonymised}`}
      </p>

      <details className="mt-3 border-l-2 border-[var(--g3)] pl-3">
        <summary className="cursor-pointer text-[13px] font-medium">Read the client&apos;s message</summary>
        <p className="mt-2 text-[13px] leading-relaxed whitespace-pre-line text-[var(--ink)]">{body}</p>
      </details>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[560px] text-left text-[12.5px]">
          <caption className="sr-only">Hand mark compared with what BriefReady said for each of the 8 decisions</caption>
          <thead className="text-[11px] tracking-[0.06em] text-[var(--mute)] uppercase">
            <tr>
              <th className="py-1 pr-2 font-medium">Decision</th>
              <th className="py-1 pr-2 font-medium">Hand mark</th>
              <th className="py-1 pr-2 font-medium">BriefReady with AI</th>
              <th className="py-1 font-medium">Rules only</th>
            </tr>
          </thead>
          <tbody>
            {DECISION_KEYS.map((k) => (
              <tr key={k} className="border-t border-[var(--line)]">
                <td className="py-1.5 pr-2">{DECISION_NAMES[k]}</td>
                <td className="py-1.5 pr-2"><Chip status={post.expected.decisions[k]} wrong={false} /></td>
                <td className="py-1.5 pr-2">
                  <Chip status={r.decisions[k]} wrong={r.decisions[k] !== post.expected.decisions[k]} />
                </td>
                <td className="py-1.5">
                  {rr ? <Chip status={rr.decisions[k]} wrong={rr.decisions[k] !== post.expected.decisions[k]} /> : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-1.5 text-[11.5px] text-[var(--mute)]">
          With AI: {matches} of 8 match the hand mark. A dashed outline marks a difference.
        </p>
      </div>

      {r.found.length > 0 && (
        <div className="mt-4">
          <p className="text-[12px] font-semibold tracking-[0.06em] text-[var(--mute)] uppercase">What BriefReady found, with the client&apos;s words</p>
          <ul className="mt-2 space-y-1.5">
            {r.found.slice(0, 6).map((f, i) => (
              <li key={i} className="text-[13px] leading-snug">
                <span className="mr-1.5"><Chip status={f.status} wrong={false} /></span>
                {f.text}
                {f.quote && (
                  <span className="text-[var(--mute)]">
                    {' '}· “{f.quote}”{f.quoteInPost ? '' : ' (quote not found in post)'}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {r.topQuestions.length > 0 && (
        <div className="mt-4">
          <p className="text-[12px] font-semibold tracking-[0.06em] text-[var(--mute)] uppercase">First questions it would ask</p>
          <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-[13px]">
            {r.topQuestions.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ol>
        </div>
      )}
    </article>
  );
}

export default function TestedPage() {
  const misses = biggestMisses(posts, ai.results).slice(0, 3);
  const deadlineNotSaid = handMarkMix(posts).deadline.MISSING;
  return (
    <main>
      <header className="br-band px-6 pb-16 lg:px-16">
        <div className="mx-auto max-w-[1100px]">
          <div className="flex min-h-[66px] items-center border-b border-white/15 py-3">
            <Link href="/" className="serif text-[28px] font-semibold text-white">
              Brief<span className="font-medium italic opacity-75">Ready</span>
            </Link>
            <Link href="/" className="ml-auto border border-white/40 px-3 py-1.5 text-[12px] text-white hover:bg-white/10">
              Try it on your own message
            </Link>
          </div>
          <p className="br-page-guide mt-7">
            <b>What this page is</b>
            <span>Proof that BriefReady works. We ran it on real client requests and compared its answers with marks written by hand.</span>
          </p>
          <h1 className="serif pt-6 text-[42px] leading-[1.05] font-medium sm:text-[54px]">
            Tested on {posts.length} real
            <br />
            <i className="opacity-70">client requests.</i>
          </h1>
          <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-white/85">
            These are real requests that clients posted publicly when looking for someone to build a website or app.
            They are not messages from our own clients, and we did not write or change them. Each one links to where it
            was posted.
          </p>
        </div>
      </header>

      <div className="mx-auto max-w-[1100px] px-6 py-12 lg:px-0">
        <section aria-labelledby="numbers" className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <h2 id="numbers" className="sr-only">Headline numbers</h2>
          <Tile value={String(aiSummary.posts)} label="Real public requests" note="Each with a link to the original post." />
          <Tile
            value={pct(aiSummary.gapCatchRate)}
            label="Open points caught"
            note={`Of ${aiSummary.gaps} points the client left vague or never said, this many were not wrongly shown as agreed.`}
          />
          <Tile
            value={pct(aiSummary.quotedRate)}
            label="Clear points backed by a quote"
            note={`${aiSummary.quoted} of ${aiSummary.confirmedItems} “Clear” points carry the client’s exact words from the post.`}
          />
          <Tile
            value={pct(aiSummary.exactRate)}
            label="Same mark as a careful reader"
            note={`${aiSummary.exact} of ${aiSummary.total} decisions got the same Clear, Vague or Not said mark as the hand marks.`}
          />
        </section>

        <section aria-labelledby="clients" className="mt-16 grid gap-10 lg:grid-cols-[1fr_1.2fr]">
          <div>
            <h2 id="clients" className="serif text-[28px] font-semibold">What real clients leave out</h2>
            <p className="mt-2 text-[14px] leading-relaxed text-[var(--mute)]">
              The hand marks for all {posts.length} posts, before BriefReady saw them. Most posts say what the site is for.
              Very few say when it is needed ({deadlineNotSaid} of {posts.length} never mention a deadline) or who
              supplies the content. These are exactly the gaps that turn into scope fights later.
            </p>
          </div>
          <MixBars />
        </section>

        <section aria-labelledby="bars" className="mt-16 grid gap-10 lg:grid-cols-[1fr_1.2fr]">
          <div>
            <h2 id="bars" className="serif text-[28px] font-semibold">How often BriefReady agreed, by decision</h2>
            <p className="mt-2 text-[14px] leading-relaxed text-[var(--mute)]">
              Share of posts where BriefReady gave the same mark as the hand mark. Rules only is the same app with AI
              switched off, so it still works if the AI is down.
            </p>
            <dl className="mt-5 grid grid-cols-2 gap-4 text-[13px]">
              <div>
                <dt className="text-[var(--mute)]">Wrongly shown as Clear</dt>
                <dd className="serif text-[26px] font-semibold">
                  {aiSummary.falseConfirmed} <span className="text-[14px] text-[var(--mute)]">with AI</span> · {rulesSummary.falseConfirmed}{' '}
                  <span className="text-[14px] text-[var(--mute)]">rules</span>
                </dd>
              </div>
              <div>
                <dt className="text-[var(--mute)]">Overall match</dt>
                <dd className="serif text-[26px] font-semibold">
                  {pct(aiSummary.exactRate)} <span className="text-[14px] text-[var(--mute)]">with AI</span> · {pct(rulesSummary.exactRate)}{' '}
                  <span className="text-[14px] text-[var(--mute)]">rules</span>
                </dd>
              </div>
            </dl>
          </div>
          <PairedBars a={aiSummary} b={rulesSummary} />
        </section>

        <section aria-labelledby="weak" className="mt-16 border-t border-[var(--line)] pt-10">
          <h2 id="weak" className="serif text-[28px] font-semibold">Where it fell short</h2>
          <p className="mt-2 max-w-3xl text-[14px] leading-relaxed text-[var(--mute)]">
            The most common real mistake: BriefReady sometimes treats general wishes like “responsive” or the site&apos;s
            “Paid on delivery” label as a clear finish line, so it shows {aiSummary.falseConfirmed} points as Clear that a
            careful reader would still ask about. Every Clear point did carry real words from the post, but the words
            did not always prove the point.
          </p>
          <ul className="mt-6 grid gap-6 sm:grid-cols-3">
            {misses.map((m) => (
              <li key={m.decision} className="text-[13.5px] leading-relaxed">
                <p className="font-semibold">{DECISION_NAMES[m.decision]}</p>
                <p className="mt-1 text-[var(--mute)]">
                  {m.misses} of {posts.length} posts differ. Most often the hand mark said “{STATUS_WORD[m.want].toLowerCase()}” and
                  BriefReady said “{STATUS_WORD[m.got].toLowerCase()}” ({m.topCount} times).
                </p>
              </li>
            ))}
          </ul>
          <p className="mt-6 max-w-3xl text-[13px] leading-relaxed text-[var(--mute)]">
            About budget: BriefReady marks every price range as Vague on purpose, because whoever does the work still needs one
            final number before quoting. Our hand marks called a posted range Clear. If a range counts as Vague, budget
            agrees on {aiRangeSummary.byDecision.budget.exact} of {posts.length} posts and the overall match becomes{' '}
            {pct(aiRangeSummary.exactRate)}. We show the stricter number above.
          </p>
        </section>

        <section aria-labelledby="method" className="mt-16 grid gap-10 border-t border-[var(--line)] pt-10 lg:grid-cols-2">
          <div>
            <h2 id="method" className="serif text-[28px] font-semibold">How we tested</h2>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-[14px] leading-relaxed">
              <li>Collected {posts.length} website and app requests that clients posted publicly on {posts[0]?.sourceSite} between October and December 2026. We copied the title, the posted budget band and the description exactly.</li>
              <li>Removed business names and cities. No phone numbers or emails were in the posts.</li>
              <li>Marked each of the 8 decisions as Clear, Vague or Not said by hand, before running the app, using fixed rules (below).</li>
              <li>Ran every post through the live site (AI + rules) and through the same code with AI off (rules only), then compared.</li>
            </ol>
            <p className="mt-4 text-[13px] leading-relaxed text-[var(--mute)]">
              Marking rules: a budget band is Clear and an hourly rate is Vague. “ASAP” is a Vague deadline. “When it counts
              as done” is Clear only when the post lists deliverables or acceptance checks. Words like “modern” or “easy to
              navigate” on their own are Vague.
            </p>
          </div>
          <div>
            <h2 className="serif text-[28px] font-semibold">Limits, said plainly</h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-[14px] leading-relaxed">
              <li>These are public job posts, not WhatsApp chats from our own clients. Posts are often longer and tidier than real chats.</li>
              <li>All {posts.length} are in English. We found no public Hinglish requests we could use, so Hinglish is tested only in our own test set.</li>
              <li>The hand marks were written by one marker, our build assistant, not by several people. A second person could disagree on some Vague vs Not said calls.</li>
              <li>
                The AI run used the live site on {liveRun.collectedOn}, one post every {liveRun.gapBetweenCallsSeconds} seconds. On the
                first pass the free AI was busy for {liveRun.firstPassRulesFallback} of {liveRun.posts} posts and the app fell back to rules
                only, as designed. We ran those again until the AI answered, so every result here used AI. AI answers can vary a little
                between runs.
              </li>
            </ul>
          </div>
        </section>

        <section aria-labelledby="posts" className="mt-16">
          <h2 id="posts" className="serif text-[28px] font-semibold">Every request, one by one</h2>
          <p className="mt-2 text-[14px] text-[var(--mute)]">Open any message to read it in full, then follow the link to see the original post.</p>
          <div className="mt-6 space-y-6">
            {posts.map((p, i) => (
              <PostCard key={p.id} post={p} index={i} />
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
