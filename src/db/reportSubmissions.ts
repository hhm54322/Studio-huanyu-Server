import { createHash, randomBytes } from 'node:crypto'
import type { AssessmentStep } from '../report/assessmentProgress.js'
import { pool } from './pool.js'
import type { ReportSubmissionInput } from '../validators/reportSubmission.js'

export type ReportSubmissionRow = {
  portal_account_id: string | null
  portal_scope: string | null
  id: string
  submission_no: string
  locale: string
  full_name: string
  gender: string
  date_of_birth: string | null
  nationality: string
  id_type: string | null
  id_number: string | null
  phone: string | null
  email: string
  city: string
  preferred_language: string
  visit_purpose: string
  care_need: string
  care_need_other: string
  expected_treatment_time: string
  chief_complaint: string
  selected_regions: string[]
  uploaded_files: unknown[]
  parsed_files: unknown[]
  report_status: string
  report_result: unknown
  source: string
  user_agent: string | null
  ip_hash: string | null
  created_at: string
  updated_at: string
}

const createSubmissionNo = () => {
  const now = new Date()
  const date = now.toISOString().slice(0, 10).replace(/-/g, '')
  return `rpt_${date}_${randomBytes(4).toString('hex')}`
}

export const hashIp = (ip?: string) => {
  if (!ip) return null
  return createHash('sha256').update(ip).digest('hex')
}

export const createReportSubmission = async (
  input: ReportSubmissionInput,
  meta: { userAgent?: string; ip?: string },
) => {
  const submissionNo = createSubmissionNo()
  const { basicInfo } = input
  const result = await pool.query<Pick<ReportSubmissionRow, 'id' | 'submission_no' | 'report_status' | 'created_at'>>(
    `
    INSERT INTO report_submissions (
      submission_no, locale, full_name, gender, date_of_birth, nationality,
      id_type, id_number, phone, email, city, preferred_language, visit_purpose,
      care_need, care_need_other, expected_treatment_time, chief_complaint,
      selected_regions, uploaded_files, parsed_files, user_agent, ip_hash
    )
    VALUES (
      $1, $2, $3, $4, $5, $6,
      $7, NULLIF($8, ''), NULLIF($9, ''), $10, $11, $12, $13,
      $14, $15, $16, $17, $18::jsonb, $19::jsonb, $20::jsonb, $21, $22
    )
    RETURNING id, submission_no, report_status, created_at
    `,
    [
      submissionNo,
      input.locale,
      basicInfo.fullName,
      basicInfo.gender,
      basicInfo.dateOfBirth || null,
      basicInfo.nationality,
      basicInfo.idType || 'passport',
      basicInfo.idNumber || '',
      basicInfo.phone || '',
      basicInfo.email,
      basicInfo.city,
      basicInfo.preferredLanguage,
      basicInfo.visitPurpose,
      basicInfo.careNeed,
      basicInfo.careNeedOther,
      basicInfo.expectedTreatmentTime,
      basicInfo.chiefComplaint,
      JSON.stringify(input.selectedRegions),
      JSON.stringify(input.uploadedFiles),
      JSON.stringify(input.parsedFiles),
      meta.userAgent || null,
      hashIp(meta.ip),
    ],
  )

  return result.rows[0]
}

// A delayed progress event must never reopen or replace a completed result.
export async function noteReportProgress(submissionNo:string,step:AssessmentStep){
  await pool.query(
    `UPDATE report_submissions SET report_result=jsonb_build_object('step',$2::text)
     WHERE submission_no=$1 AND report_status='generating'`,[submissionNo,step],
  )
}

export const updateReportSubmissionResult = async (
  submissionNo: string,
  status: 'generating' | 'generated' | 'failed',
  reportResult: unknown,
) => {
  const result = await pool.query<Pick<ReportSubmissionRow, 'id' | 'submission_no' | 'report_status' | 'report_result' | 'updated_at'>>(
    `
    UPDATE report_submissions
    SET report_status = $2,
        report_result = $3::jsonb
    WHERE submission_no = $1 AND report_status <> 'generated'
    RETURNING id, submission_no, report_status, report_result, updated_at
    `,
    [submissionNo, status, JSON.stringify(reportResult)],
  )
  return result.rows[0] || null
}

export const listReportSubmissions = async (limit = 20) => {
  const result = await pool.query<ReportSubmissionRow>(
    `
    SELECT *
    FROM report_submissions
    ORDER BY created_at DESC
    LIMIT $1
    `,
    [limit],
  )
  return result.rows
}

export const getReportSubmission = async (submissionNo: string) => {
  // The form and report use a calendar day. pg otherwise decodes DATE as
  // local midnight, which can serialize as the previous day in UTC.
  const result = await pool.query<ReportSubmissionRow & { birth_day: string | null }>(
    `
    SELECT *, to_char(date_of_birth, 'YYYY-MM-DD') AS birth_day
    FROM report_submissions
    WHERE submission_no = $1 OR id::text = $1
    LIMIT 1
    `,
    [submissionNo],
  )
  if (!result.rows[0]) return null
  const { birth_day, ...row } = result.rows[0]
  return { ...row, date_of_birth: birth_day }
}

export const exportReportSubmissions = async (from?: string, to?: string) => {
  const params: string[] = []
  const filters: string[] = []

  if (from) {
    params.push(from)
    filters.push(`created_at >= $${params.length}`)
  }
  if (to) {
    params.push(to)
    filters.push(`created_at < ($${params.length}::date + interval '1 day')`)
  }

  const result = await pool.query<ReportSubmissionRow>(
    `
    SELECT *
    FROM report_submissions
    ${filters.length ? `WHERE ${filters.join(' AND ')}` : ''}
    ORDER BY created_at DESC
    `,
    params,
  )
  return result.rows
}
