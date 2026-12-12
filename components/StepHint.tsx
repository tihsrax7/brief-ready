export type GuidePage =
  | 'overview'
  | 'questions'
  | 'proposal'
  | 'history'
  | 'review'
  | 'risks'
  | 'ambiguity'
  | 'brief'
  | 'inspector';

/** What each page is for and what to do there, in plain words for someone using it the first time. */
const PAGE_GUIDE: Record<GuidePage, { title: string; text: string }> = {
  overview: {
    title: 'Step 1 of 3 · Check the message',
    text: 'Here is what your client told you: what is clear, what is vague and what is missing. Next, ask them about the gaps in step 2.',
  },
  questions: {
    title: 'Step 2 of 3 · Ask the client',
    text: 'Send these friendly questions as a link your client can answer on their phone. When they reply, paste their answers at the bottom.',
  },
  proposal: {
    title: 'Step 3 of 3 · Make your proposal',
    text: 'Turn the clear parts into a proposal. Add your price for each piece of work. Vague parts show your guess, so the client can correct it.',
  },
  history: {
    title: 'History',
    text: 'Every message from the client in order, and what changed each time. Save the plan you both agreed on, so new asks stand out.',
  },
  review: {
    title: 'Client’s words',
    text: 'Every point found in the message, next to the exact words the client used. Tap a point to see where it came from.',
  },
  risks: {
    title: 'Risks',
    text: 'Vague parts that could make the work bigger, later or more costly, and the question that clears each one up.',
  },
  ambiguity: {
    title: 'Different meanings',
    text: 'Some words can mean very different jobs. See the options side by side, then ask the client which one they mean.',
  },
  brief: {
    title: 'Full brief',
    text: 'The whole project written out as one plan you can copy, print or share with your team.',
  },
  inspector: {
    title: 'How it was checked',
    text: 'For the curious: how the AI and the rules read the message, and how each point was matched to the client’s own words.',
  },
};

/** One plain line at the top of each page, so a first-time user knows what the page is for. */
export function StepHint({ page }: { page: GuidePage }) {
  const s = PAGE_GUIDE[page];
  return (
    <p className="br-page-guide no-print">
      <b>{s.title}</b>
      <span>{s.text}</span>
    </p>
  );
}
