const STEPS: Record<1 | 2 | 3, { title: string; text: string }> = {
  1: {
    title: 'Check',
    text: 'The 8 boxes show what the client already settled. Anything unclear or missing becomes a short question below.',
  },
  2: {
    title: 'Ask the client',
    text: 'Send the link or copy the questions. When the client answers, paste their reply at the bottom of this page.',
  },
  3: {
    title: 'Proposal',
    text: 'Add your prices. Only confirmed work goes into the quote; unclear parts stay marked “to be confirmed”.',
  },
};

/** One plain line at the top of each step, so a first-time user knows what to do here. */
export function StepHint({ step }: { step: 1 | 2 | 3 }) {
  const s = STEPS[step];
  return (
    <p className="br-hint no-print">
      <b>
        Step {step} of 3 · {s.title}
      </b>
      <span>{s.text}</span>
    </p>
  );
}
