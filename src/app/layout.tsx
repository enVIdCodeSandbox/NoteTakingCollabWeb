import type { Metadata, Viewport } from 'next';
import 'katex/dist/katex.min.css';
import '../styles/app.scss';

export const metadata: Metadata = {
  title: 'AxiomBoard — Collaborative STEM & Teaching Canvas',
  description:
    'Real-time cross-device teaching notebook with Concepts-style vector ink, Xournal++ PDF annotation, KaTeX math, and runnable Physics/Chemistry/Biology simulations.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
