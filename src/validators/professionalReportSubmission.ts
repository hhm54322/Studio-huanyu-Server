import { z } from 'zod'
import { careNeedValues, expectedTreatmentTimeValues } from '../report/patientIntent.js'

const supportedLocales = ['zh', 'en', 'id', 'ms', 'pt', 'ru', 'mn'] as const
const genders = ['male', 'female', 'other'] as const
const urgencyLevels = ['routine', 'priority', 'urgent'] as const

const phoneRegex = /^\+?[0-9][0-9\s\-()]{6,19}$/

const isValidBirthDate = (value: string) => {
  const date = new Date(`${value}T00:00:00.000Z`)
  if (Number.isNaN(date.getTime())) return false
  const now = new Date()
  const earliest = new Date(Date.UTC(now.getUTCFullYear() - 120, now.getUTCMonth(), now.getUTCDate()))
  return date <= now && date >= earliest
}

const normalizeDateOnly = (value: unknown) => {
  if (value === null || value === undefined) return ''
  const text = String(value).trim()
  const dateOnly = text.match(/^(\d{4}-\d{2}-\d{2})/)
  return dateOnly ? dateOnly[1] : text
}

export const professionalUploadedFileSchema = z.object({
  fieldName: z.string().trim().min(1).max(80),
  originalName: z.string().trim().min(1).max(240),
  storedName: z.string().trim().min(1).max(240),
  relativePath: z.string().trim().min(1).max(500),
  mimeType: z.string().trim().max(120).default('application/octet-stream'),
  size: z.number().int().min(0).max(50 * 1024 * 1024),
})

export const professionalParsedFileSchema = z.object({
  originalName: z.string(),
  mimeType: z.string(),
  parser: z.string(),
  status: z.enum(['parsed', 'partial', 'unsupported', 'failed']),
  text: z.string(),
  summary: z.string(),
  metadata: z.record(z.unknown()).default({}),
  error: z.string().optional(),
})

export const professionalReportSubmissionSchema = z.object({
  channelRef: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,30}$/).optional(),
  locale: z.enum(supportedLocales).default('zh'),
  patient: z.object({
    fullName: z.string().trim().min(2).max(120),
    gender: z.enum(genders),
    dateOfBirth: z.preprocess(normalizeDateOnly, z.string().trim().max(10).optional().default('').refine((value) => (
      !value || (/^\d{4}-\d{2}-\d{2}$/.test(value) && isValidBirthDate(value))
    ), 'Invalid date of birth')),
    nationality: z.string().trim().max(80).optional().default(''),
    phone: z.string().trim().max(40).optional().default('').refine((value) => !value || phoneRegex.test(value), 'Invalid phone number'),
    email: z.string().trim().min(1).max(160).refine((value) => z.string().email().safeParse(value).success, 'Invalid email'),
    city: z.string().trim().max(120).optional().default(''),
    preferredLanguage: z.string().trim().max(40).optional().default(''),
  }),
  medical: z.object({
    visitPurpose: z.string().trim().min(1).max(80),
    careNeed: z.enum(careNeedValues).or(z.literal('')).optional().default(''),
    careNeedOther: z.string().trim().max(300).optional().default(''),
    expectedTreatmentTime: z.enum(expectedTreatmentTimeValues).or(z.literal('')).optional().default(''),
    diagnosis: z.string().trim().max(160).optional().default(''),
    stage: z.string().trim().max(160).optional().default(''),
    chiefComplaint: z.string().trim().min(6).max(2000),
    pathologySummary: z.string().trim().max(3000).optional().default(''),
    imagingSummary: z.string().trim().max(3000).optional().default(''),
    geneticSummary: z.string().trim().max(3000).optional().default(''),
    treatmentHistory: z.string().trim().max(3000).optional().default(''),
    medicationHistory: z.string().trim().max(2000).optional().default(''),
    comorbidities: z.string().trim().max(2000).optional().default(''),
    allergyHistory: z.string().trim().max(1000).optional().default(''),
  }),
  preferences: z.object({
    selectedRegions: z.array(z.string().trim().min(1).max(80)).min(1).max(20),
    budgetRange: z.string().trim().max(120).optional().default(''),
    insuranceType: z.string().trim().max(160).optional().default(''),
    desiredCity: z.string().trim().max(120).optional().default(''),
    urgency: z.enum(urgencyLevels).optional().default('routine'),
  }),
  uploadedFiles: z.array(professionalUploadedFileSchema).max(20).default([]),
  parsedFiles: z.array(professionalParsedFileSchema).max(20).default([]),
}).superRefine((value, ctx) => {
  if (value.medical.careNeed === 'other' && value.medical.careNeedOther.trim().length < 2) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['medical', 'careNeedOther'],
      message: 'Care need details are required',
    })
  }

  if (value.uploadedFiles.length || value.parsedFiles.length) return

  ctx.addIssue({
    code: z.ZodIssueCode.custom,
    path: ['uploadedFiles'],
    message: 'Professional report requires at least one uploaded medical record file.',
  })
})

export type ProfessionalReportSubmissionInput = z.infer<typeof professionalReportSubmissionSchema>
export type ProfessionalUploadedFile = z.infer<typeof professionalUploadedFileSchema>
export type ProfessionalParsedFile = z.infer<typeof professionalParsedFileSchema>
