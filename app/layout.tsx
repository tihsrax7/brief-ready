import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';

// Fonts are self-hosted (Latin subset, SIL Open Font License) so builds never
// depend on reaching Google Fonts.
const cormorant = localFont({
  src: [
    { path: './fonts/CormorantGaramond-latin.woff2', weight: '500 600', style: 'normal' },
    { path: './fonts/CormorantGaramond-italic-latin.woff2', weight: '500 600', style: 'italic' },
  ],
  variable: '--font-cormorant',
  display: 'swap',
});

const manrope = localFont({
  src: [{ path: './fonts/Manrope-latin.woff2', weight: '400 700', style: 'normal' }],
  variable: '--font-manrope',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'BriefReady — Turn vague client requests into verified briefs',
  description:
    'One-page tool for freelancers to review vague client requests, verify every claim against exact quotes, and generate polite clarification questions.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${cormorant.variable} ${manrope.variable}`}>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
