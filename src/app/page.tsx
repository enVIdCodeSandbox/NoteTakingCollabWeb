'use client';

import dynamic from 'next/dynamic';

const AxiomBoardApp = dynamic(() => import('../components/AxiomBoardApp'), {
  ssr: false,
  loading: () => <div className="ab-loading">Loading AxiomBoard Studio...</div>,
});

export default function HomePage() {
  return <AxiomBoardApp />;
}
