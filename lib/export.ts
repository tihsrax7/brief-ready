import type { Brief, ProfessionalBrief } from './brief';
export { questionsToClientMessage } from './rules/questions';
import type { ProjectWorkspaceState, Question } from './types';

const BRIEF_FIELDS: ReadonlyArray<keyof Omit<Brief, 'checklist'>> = [
  'Project',
  'Pages',
  'Features',
  'Content',
  'Deadline',
  'Budget',
  'Hosting',
  'Done when',
];

export function toPlainText(brief: Brief): string {
  const lines = BRIEF_FIELDS.map((field) => `${field}: ${brief[field]}`);
  const checklistLines = brief.checklist.map(
    (item) => `[${item.confirmed ? 'x' : ' '}] ${item.label}`,
  );

  return ['PROJECT BRIEF', ...lines, '', 'DELIVERABLES CHECKLIST', ...checklistLines].join('\n');
}

export function toMarkdown(brief: Brief): string {
  const lines = BRIEF_FIELDS.map((field) => `- **${field}:** ${brief[field]}`);
  const checklistLines = brief.checklist.map(
    (item) => `- [${item.confirmed ? 'x' : ' '}] ${item.label}`,
  );

  return ['## Project Brief', '', ...lines, '', '### Deliverables Checklist', '', ...checklistLines].join('\n');
}

export function checklistToText(brief: Brief): string {
  return brief.checklist.map((item) => `- [${item.confirmed ? 'x' : ' '}] ${item.label}`).join('\n');
}

export function questionsToText(questions: Question[]): string {
  if (questions.length === 0) {
    return '';
  }

  return questions.map((q, index) => `${index + 1}. ${q.text}`).join('\n');
}

export function professionalBriefToMarkdown(brief: ProfessionalBrief): string {
  const sections: string[] = [
    `# Project Brief — ${brief.projectCategory}`,
    '',
    `**Readiness:** ${brief.readiness.state} (${brief.readiness.clarityScore.confirmed}/8 clarity decisions confirmed)`,
    '',
    '## Summary Decisions',
    ...BRIEF_FIELDS.map((field) => `- **${field}:** ${brief[field]}`),
    '',
    '## Source-Supported Confirmed Scope',
    ...(brief.confirmedClientScope.length > 0
      ? brief.confirmedClientScope.map(
          (e) => `- ${e.statement}${e.quote ? ` (Quote: “${e.quote}”)` : ''}`,
        )
      : ['- To be confirmed']),
    '',
    '## Confirmed Deliverables Checklist',
    ...brief.checklist.map((c) => `- [${c.confirmed ? 'x' : ' '}] ${c.label}`),
  ];

  if (brief.explicitExclusions.length > 0) {
    sections.push(
      '',
      '## Explicit Exclusions (Out of Scope)',
      ...brief.explicitExclusions.map(
        (e) => `- ${e.statement}${e.quote ? ` (Quote: “${e.quote}”)` : ''}`,
      ),
    );
  }

  if (brief.userProposals.length > 0) {
    sections.push(
      '',
      '## Freelancer Proposals (Not Yet Client-Confirmed)',
      ...brief.userProposals.map((e) => `- ${e.statement}`),
    );
  }

  if (brief.conditionalOrPending.length > 0) {
    sections.push(
      '',
      '## Pending, Conditional & Ambiguous Items',
      ...brief.conditionalOrPending.map(
        (e) => `- ${e.statement}${e.quote ? ` (Quote: “${e.quote}”)` : ''}`,
      ),
    );
  }

  if (brief.openDecisions.length > 0) {
    sections.push(
      '',
      '## Open Decisions',
      ...brief.openDecisions.map((d) => `- ${d.label}: ${d.status}`),
    );
  }

  if (brief.risks.length > 0) {
    sections.push(
      '',
      '## Scope Risks',
      ...brief.risks.map((r) => `- **[${r.severity}] ${r.title}:** ${r.explanation}`),
    );
  }

  if (brief.brandAndInspiration?.length > 0) {
    sections.push('', '## Brand and Inspiration (from the client)', ...brief.brandAndInspiration.map((l) => `- ${l}`));
  }

  if (brief.clarificationQuestions.length > 0) {
    sections.push(
      '',
      '## Clarification Questions for Client',
      ...brief.clarificationQuestions.map((q, idx) => `${idx + 1}. ${q.text}`),
    );
  }

  return sections.join('\n');
}

export function professionalBriefToPlainText(brief: ProfessionalBrief): string {
  const lines: string[] = [
    `PROJECT BRIEF (${brief.projectCategory})`,
    `Readiness: ${brief.readiness.state} (${brief.readiness.clarityScore.confirmed}/8 clarity)`,
    '',
    ...BRIEF_FIELDS.map((field) => `${field}: ${brief[field]}`),
    '',
    'DELIVERABLES CHECKLIST',
    ...brief.checklist.map((c) => `[${c.confirmed ? 'x' : ' '}] ${c.label}`),
  ];

  if (brief.explicitExclusions.length > 0) {
    lines.push(
      '',
      'EXPLICIT EXCLUSIONS',
      ...brief.explicitExclusions.map(
        (e) => `- ${e.statement}${e.quote ? ` ("${e.quote}")` : ''}`,
      ),
    );
  }

  if (brief.conditionalOrPending.length > 0) {
    lines.push(
      '',
      'PENDING / CONDITIONAL / UNCLEAR',
      ...brief.conditionalOrPending.map(
        (e) => `- ${e.statement}${e.quote ? ` ("${e.quote}")` : ''}`,
      ),
    );
  }

  if (brief.brandAndInspiration?.length > 0) {
    lines.push('', 'BRAND AND INSPIRATION (FROM THE CLIENT)', ...brief.brandAndInspiration.map((l) => `- ${l}`));
  }

  if (brief.clarificationQuestions.length > 0) {
    lines.push(
      '',
      'CLARIFICATION QUESTIONS',
      ...brief.clarificationQuestions.map((q, i) => `${i + 1}. ${q.text}`),
    );
  }

  return lines.join('\n');
}

export function professionalBriefToJson(
  brief: ProfessionalBrief,
  workspace?: Partial<ProjectWorkspaceState>,
): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      brief,
      ...(workspace
        ? {
            projectCategory: workspace.projectCategory,
            revisions: workspace.revisions,
            baseline: workspace.baseline,
            trace: workspace.trace,
          }
        : {}),
    },
    null,
    2,
  );
}
