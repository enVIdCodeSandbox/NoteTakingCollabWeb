'use client';

import React from 'react';
import { useParams } from 'next/navigation';
import dynamic from 'next/dynamic';

const AxiomBoardApp = dynamic(() => import('../../../components/AxiomBoardApp'), {
  ssr: false,
  loading: () => <div className="ab-loading">Loading AxiomBoard Sheet...</div>,
});

export default function SheetPage() {
  const params = useParams<{ id: string }>();
  const sheetId = typeof params?.id === 'string' ? decodeURIComponent(params.id) : undefined;
  return <AxiomBoardApp initialSheetId={sheetId} />;
}
