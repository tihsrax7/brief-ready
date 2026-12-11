import { NextResponse } from 'next/server';
import { loadEvaluationDashboardSummary } from '@/lib/eval-summary';

export async function GET() {
  return NextResponse.json(loadEvaluationDashboardSummary(), {
    headers: { 'Cache-Control': 'no-store' },
  });
}
