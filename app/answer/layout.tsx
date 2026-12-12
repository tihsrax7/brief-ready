import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'A few quick questions about your project · BriefReady',
  description: 'Answer a few short questions so the plan and price for your project are right.',
  robots: { index: false, follow: false },
};

export default function AnswerLayout({ children }: { children: React.ReactNode }) {
  return children;
}
