import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'A few questions from your freelancer · BriefReady',
  description: 'Answer a few short questions so your freelancer can send an accurate quote.',
  robots: { index: false, follow: false },
};

export default function AnswerLayout({ children }: { children: React.ReactNode }) {
  return children;
}
