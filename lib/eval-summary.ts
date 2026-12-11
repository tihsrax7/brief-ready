import fs from 'node:fs';
import path from 'node:path';

export type EvalDashboardSummary = {
  syntheticAvailable: boolean;
  syntheticDate?: string;
  syntheticLines: string[];
  realAvailable: boolean;
  realDate?: string;
  realCaseCount: number;
  realLines: string[];
  automatedTestNote: string;
};

function safeRead(relPath: string): string | null {
  try {
    const abs = path.resolve(process.cwd(), relPath);
    if (!fs.existsSync(abs)) return null;
    return fs.readFileSync(abs, 'utf-8');
  } catch {
    return null;
  }
}

export function loadEvaluationDashboardSummary(): EvalDashboardSummary {
  const synthRaw = safeRead('docs/EVALUATION_RESULTS.md') ?? safeRead('eval-results.md');
  const realRaw = safeRead('docs/REAL_WORLD_RESULTS.md');

  let syntheticDate: string | undefined;
  const syntheticLines: string[] = [];
  if (synthRaw) {
    const dateMatch = /Run date:\s*([^\n]+)/i.exec(synthRaw);
    syntheticDate = dateMatch?.[1]?.trim();
    for (const line of synthRaw.split('\n')) {
      if (line.startsWith('| ') && !line.startsWith('| ---') && !line.startsWith('| Metric') && !line.startsWith('| Benchmark') && !line.startsWith('| Fixture') && !line.startsWith('| Case')) {
        syntheticLines.push(line);
      }
    }
  }

  let realDate: string | undefined;
  let realCaseCount = 0;
  const realLines: string[] = [];
  if (realRaw) {
    const dateMatch = /Run on\s+(\d{4}-\d{2}-\d{2})/i.exec(realRaw);
    realDate = dateMatch?.[1];
    const countMatch = /\*\*(\d+)\s+real,\s*anonymised/i.exec(realRaw);
    realCaseCount = countMatch ? Number(countMatch[1]) : 0;
    for (const line of realRaw.split('\n')) {
      if (line.startsWith('| ') && !line.startsWith('| ---') && !line.startsWith('| Measure')) {
        realLines.push(line);
      }
    }
  }

  return {
    syntheticAvailable: Boolean(synthRaw),
    ...(syntheticDate ? { syntheticDate } : {}),
    syntheticLines: syntheticLines.slice(0, 12),
    realAvailable: Boolean(realRaw) && realCaseCount > 0,
    ...(realDate ? { realDate } : {}),
    realCaseCount,
    realLines: realLines.slice(0, 16),
    automatedTestNote:
      'Automated Vitest checks verify deterministic code behavior and mocked AI fallbacks; they are separate from independent real-world client evaluation.',
  };
}
