import { CreativeKitSchema } from '../creative';
import { z } from 'zod';
import { DecisionKeySchema } from '../schema';

export { DecisionKeySchema };

export const ProjectStatusSchema = z.enum([
  'DRAFT',
  'CLARIFYING',
  'READY_FOR_REVIEW',
  'PROPOSAL_SENT',
  'ACKNOWLEDGED',
  'ARCHIVED',
]);

export const QuestionTypeSchema = z.enum([
  'TEXT',
  'SINGLE_CHOICE',
  'MULTIPLE_CHOICE',
  'NUMBER',
  'CURRENCY',
  'DATE',
  'YES_NO',
]);

export const QuestionOptionSchema = z.object({
  id: z.string().min(1).max(60),
  label: z.string().min(1).max(160),
  value: z.string().min(1).max(160),
});

export const QuestionDependencySchema = z.object({
  parentQuestionId: z.string().min(1).max(100),
  equals: z.union([z.string().max(160), z.boolean()]).optional(),
  inValues: z.array(z.string().max(160)).max(10).optional(),
});

export const ClarificationQuestionSchema = z.object({
  id: z.string().min(1).max(100),
  projectId: z.string().min(1).max(100),
  revisionId: z.string().min(1).max(100),
  text: z.string().min(1).max(600),
  type: QuestionTypeSchema,
  required: z.boolean(),
  options: z.array(QuestionOptionSchema).max(12).optional(),
  requirementIds: z.array(z.string().max(120)).max(30),
  decisionKeys: z.array(DecisionKeySchema).min(1).max(8),
  priority: z.enum(['CRITICAL', 'HIGH', 'NORMAL']),
  priorityRank: z.number().int().min(1).max(50),
  dependsOn: z.array(QuestionDependencySchema).max(5).optional(),
  status: z.enum(['OPEN', 'ANSWERED', 'RESOLVED', 'NEEDS_FOLLOW_UP']),
  whyItMatters: z.string().max(400).optional(),
  language: z.enum(['en', 'hinglish', 'hi']),
  allowsUndecided: z.boolean().optional(),
});

export const ShareTokenParamSchema = z
  .string()
  .trim()
  .min(24)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/);

export const ProjectIdParamSchema = z
  .string()
  .trim()
  .min(4)
  .max(100)
  .regex(/^[A-Za-z0-9_-]+$/);

export const CreateProjectRequestSchema = z.object({
  title: z.string().trim().min(1).max(120),
  workspace: z
    .object({
      projectCategory: z.string().min(1).max(40),
      suggestedCategory: z.string().min(1).max(40),
      categoryReason: z.string().max(400),
      questionLanguage: z.enum(['en', 'hinglish', 'hi']),
      messages: z.array(z.unknown()).min(1).max(100),
      requirements: z.array(z.unknown()).max(200),
      decisions: z.record(z.unknown()),
      applicability: z.record(z.unknown()),
      vague: z.array(z.unknown()).max(200),
      conflicts: z.array(z.unknown()).max(100),
      revisions: z.array(z.unknown()).min(1).max(100),
      baseline: z.unknown().nullable(),
      scopeChanges: z.array(z.unknown()).max(100),
      risks: z.array(z.unknown()).max(100),
      ambiguities: z.array(z.unknown()).max(50),
      readiness: z.record(z.unknown()),
      questions: z.array(z.unknown()).max(50),
      trace: z.record(z.unknown()),
      review: z.record(z.unknown()),
      replaced: z.array(z.unknown()).max(50).optional(),
      proposal: z.record(z.unknown()).optional(),
    })
    .passthrough(),
});

export const UpdateProjectRequestSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  expectedRevisionId: z.string().min(1).max(100).optional(),
  workspace: CreateProjectRequestSchema.shape.workspace.optional(),
  status: ProjectStatusSchema.optional(),
});

export const CreateShareSessionRequestSchema = z
  .object({
    scope: z.enum(['CLARIFICATION', 'PROPOSAL']).default('CLARIFICATION'),
    questionIds: z.array(z.string().min(1).max(100)).max(20).optional(),
    proposalId: z.string().min(1).max(100).optional(),
    expiresInHours: z.number().int().min(1).max(24 * 30).default(72),
  })
  .refine(
    (d) => (d.scope === 'PROPOSAL' ? Boolean(d.proposalId) : true),
    { message: 'proposalId is required for PROPOSAL share sessions' },
  );

export const ClientAnswerValueSchema = z.object({
  undecided: z.boolean().optional(),
  choice: z.string().trim().max(300).optional(),
  choices: z.array(z.string().trim().min(1).max(300)).max(20).optional(),
  text: z.string().trim().max(1500).optional(),
  amount: z.number().finite().min(0).max(1_000_000_000).optional(),
  rangeMax: z.number().finite().min(0).max(1_000_000_000).optional(),
  currency: z.enum(['₹', '$', '€', '£', 'INR', 'USD', 'EUR', 'GBP']).optional(),
  budgetMode: z.enum(['FIXED', 'MAX', 'RANGE', 'UNDECIDED']).optional(),
  date: z.string().trim().max(40).optional(),
  yesNo: z.boolean().optional(),
});

export const SubmitShareResponseItemSchema = z.object({
  questionId: z.string().min(1).max(100),
  value: z.union([
    z.string().max(1500),
    z.array(z.string().max(300)).max(20),
    z.number().finite().min(0).max(1_000_000_000),
    z.boolean(),
  ]),
  structuredValue: ClientAnswerValueSchema.optional(),
});

export const SubmitShareResponsesRequestSchema = z.object({
  submissionId: z
    .string()
    .trim()
    .min(8)
    .max(120)
    .regex(/^[A-Za-z0-9_.:-]+$/),
  answers: z.array(SubmitShareResponseItemSchema).max(20),
  markComplete: z.boolean().optional(),
  /** Brand and inspiration from the "About your brand" and "Drop your inspos" sections. */
  creative: CreativeKitSchema.optional(),
}).refine((d) => d.answers.length > 0 || Boolean(d.creative), {
  message: 'Answer at least one question or share something about your brand.',
});

export const IssueProposalRequestSchema = z.object({
  currency: z.enum(['₹', '$', '€', '£']),
  prices: z.record(z.string().max(200), z.number().finite().min(0).max(1_000_000_000).nullable()),
  notes: z.record(z.string().max(200), z.string().max(500)).optional().default({}),
  extras: z
    .array(
      z.object({
        id: z.string().min(1).max(60),
        title: z.string().trim().min(1).max(160),
        amount: z.number().finite().min(0).max(1_000_000_000).nullable(),
      }),
    )
    .max(30)
    .optional()
    .default([]),
  acceptanceCriteria: z.array(z.string().trim().min(1).max(300)).max(30).optional().default([]),
  clientName: z.string().trim().max(120).optional(),
  freelancerName: z.string().trim().max(120).optional(),
  issueImmediately: z.boolean().default(true),
});

export const AcknowledgeProposalRequestSchema = z.object({
  proposalId: z.string().min(1).max(100),
  proposalVersion: z.number().int().min(1).max(1000),
  proposalHash: z.string().regex(/^[a-f0-9]{64}$/),
  confirmedReviewed: z.literal(true),
  acknowledgmentText: z.string().trim().min(10).max(500),
  clientNote: z.string().trim().max(600).optional(),
});

export const ScopeChangeActionSchema = z.object({
  action: z.enum(['ACCEPT', 'REJECT', 'DEFER']),
});
