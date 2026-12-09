import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { CeReportPrintPage } from '@/features/ce-dossier/CeReportPrintPage';

createRoot(document.getElementById('root')!).render(<MemoryRouter initialEntries={['/projecten/p/ce-report']}><Routes><Route path="/projecten/:projectId/ce-report" element={<CeReportPrintPage/>}/></Routes></MemoryRouter>);
