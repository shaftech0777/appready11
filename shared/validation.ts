import { z } from 'zod';

export const targetPlatformSchema = z.enum(['android', 'ios', 'both']);

export const createApplicationSchema = z.object({
  name: z.string().trim().min(2, 'Application name must be at least 2 characters.').max(80),
  bundleId: z
    .string()
    .trim()
    .max(120)
    .regex(/^[a-zA-Z0-9._-]*$/, 'Bundle / Package ID may only contain letters, numbers, dots, hyphens, and underscores.')
    .optional()
    .or(z.literal('')),
  description: z.string().trim().min(5, 'Please provide a brief description of the app.').max(500),
  category: z.string().trim().min(2).max(60),
  targetPlatform: targetPlatformSchema,
});

export const updateApplicationSchema = createApplicationSchema.partial();

export const answerValueSchema = z.union([
  z.string().max(1000),
  z.array(z.string().max(120)).max(30),
  z.boolean(),
]);

export const submitQuestionnaireSchema = z.object({
  applicationId: z.string().trim().min(1),
  answers: z.record(z.string().min(1), answerValueSchema),
});

export const githubSubmissionSchema = z.object({
  applicationId: z.string().trim().min(1),
  githubUrl: z
    .string()
    .trim()
    .url('Enter a valid HTTPS GitHub repository URL.')
    .refine(
      (raw) => {
        try {
          const parsed = new URL(raw);
          return parsed.protocol === 'https:' && (parsed.hostname === 'github.com' || parsed.hostname === 'www.github.com');
        } catch {
          return false;
        }
      },
      { message: 'Only public https://github.com/owner/repo URLs are permitted.' },
    ),
  branch: z
    .string()
    .trim()
    .max(100)
    .regex(/^[a-zA-Z0-9._/-]*$/, 'Invalid branch name.')
    .optional()
    .or(z.literal('')),
});

export const sampleSubmissionSchema = z.object({
  applicationId: z.string().trim().min(1),
  sampleId: z.string().trim().min(1).max(64),
});

export const createAssessmentSchema = z.object({
  applicationId: z.string().trim().min(1),
  submissionId: z.string().trim().min(1).nullable().optional(),
  includeAiExplanation: z.boolean().optional().default(false),
});

export const aiExplainSchema = z.object({
  focus: z.enum(['all', 'action_required']).optional().default('all'),
});

export const updatePlatformOverrideSchema = z.object({
  platform: targetPlatformSchema,
});

export const demoProfileSchema = z.object({
  displayName: z.string().trim().min(2).max(60),
  email: z.string().trim().email(),
});

export const aiExplanationOutputSchema = z.object({
  executiveSummary: z.string().min(10).max(1600),
  uncertaintyNote: z.string().min(5).max(900),
  priorityActions: z.array(z.string().min(3).max(320)).max(6),
  platformAdvice: z.string().min(5).max(800).optional(),
  conclusion: z.string().min(5).max(600).optional(),
  findingExplanations: z.array(
    z.object({
      findingId: z.string().min(1),
      plainLanguageSummary: z.string().min(5).max(650),
      whyItMatters: z.string().min(5).max(550),
      practicalNextSteps: z.array(z.string().min(3).max(280)).max(4),
    }),
  ),
});

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  sort: z.enum(['createdAt', 'updatedAt', 'name']).optional().default('createdAt'),
  order: z.enum(['asc', 'desc']).optional().default('desc'),
  search: z.string().trim().max(120).optional(),
});

export const findingsFilterSchema = z.object({
  status: z.enum(['PASS', 'FAIL', 'NEEDS_REVIEW', 'NOT_APPLICABLE']).optional(),
  severity: z.enum(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFORMATIONAL']).optional(),
  platform: z.enum(['android', 'ios', 'cross_platform']).optional(),
  findingKind: z.enum(['store_policy', 'technical_security', 'informational']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const safeIdParamSchema = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^[a-zA-Z0-9._-]+$/, 'Invalid identifier format.');
