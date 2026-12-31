import {bindUpgrade} from '../partners/orders.js'
import { publicReport } from '../partners/freeView.js'
import type { FastifyInstance } from 'fastify'
import { ZodError } from 'zod'
import { createReportSubmission, getReportSubmission, updateReportSubmissionResult } from '../db/reportSubmissions.js'
import { type ReportGenerationEvent, writeReportGenerationEvent } from '../report/generationEventLog.js'
import { createMedicalLlmUsageMetrics, medicalLlmUsageByModel, medicalLlmUsageTotals, runWithMedicalLlmUsageMetrics } from '../report/medicalLlmProvider.js'
import { generateReport } from '../report/generator.js'
import { reportSubmissionSchema } from '../validators/reportSubmission.js'
import { allowedOrigin, appendSetCookie, canReadReport, completePortalReport, newPortalSession, validateReportAccount } from '../channel/portal.js'
import { ChannelError } from '../channel/db.js'

const getErrorMessage = (error: unknown) => error instanceof Error ? error.message : String(error)
type GenerationLogMeta = Pick<ReportGenerationEvent, 'locale' | 'visitPurpose' | 'selectedRegionCount' | 'hasUploads' | 'uploadedFileCount' | 'parsedFileCount' | 'phaseDurationsMs' | 'llmUsage' | 'llmUsageByModel'>

export const registerReportSubmissionRoutes = async (app: FastifyInstance, generate = generateReport) => {
  const active = new Set<Promise<void>>()
  app.addHook('onClose', async () => { await Promise.allSettled(active) })
  const failure = {
    success: false,
    error: 'REPORT_GENERATION_FAILED',
    message: '本次报告生成时间较长或内容未通过质量检查，请稍后再试。我们没有使用通用模板替代，以避免生成不准确的报告。',
  }
  app.post('/api/report-submissions', async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    if (!allowedOrigin(request)) return reply.code(403).send({ error: 'INVALID_ORIGIN' })
    let createdSubmissionNo = ''
    let logMeta: Partial<GenerationLogMeta> = {}
    const phaseDurationsMs: Record<string, number> = {}
    const startedAt = Date.now()
    const markFailed = async (error: unknown) => {
      request.log.error(error)
      if (createdSubmissionNo) {
        await writeReportGenerationEvent({
          event: 'generation_completed',
          mode: 'free',
          status: 'failed',
          submissionNo: createdSubmissionNo,
          durationMs: Date.now() - startedAt,
          ...logMeta,
          errorCode: 'REPORT_GENERATION_FAILED',
          errorMessage: getErrorMessage(error),
        }).catch((logError) => request.log.error(logError))
        await updateReportSubmissionResult(createdSubmissionNo, 'failed', {
          error: 'REPORT_GENERATION_FAILED',
          message: 'Medical LLM did not return a complete qualified report.',
        }).catch((dbError) => request.log.error(dbError))
      }
    }
    try {
      if (request.isMultipart()) {
        return reply.code(400).send({
          success: false,
          error: 'FREE_REPORT_UPLOAD_DISABLED',
          message: 'Simple reports only use basic user input. Upload medical records on the professional report page.',
        })
      }

      const parseStartedAt = Date.now()
      const parsedInput = reportSubmissionSchema.parse(request.body)
      const signedIn = await validateReportAccount(request, parsedInput.basicInfo.email)
      phaseDurationsMs.requestParse = Date.now() - parseStartedAt
      const input = {
        ...parsedInput,
        uploadedFiles: [],
        parsedFiles: [],
      }
      logMeta = {
        locale: input.locale,
        visitPurpose: input.basicInfo.visitPurpose,
        selectedRegionCount: input.selectedRegions.length,
        hasUploads: false,
        uploadedFileCount: 0,
        parsedFileCount: 0,
        phaseDurationsMs,
      }
      const dbCreateStartedAt = Date.now()
      const created = await createReportSubmission(input, {
        userAgent: request.headers['user-agent'],
        ip: request.ip,
      })
      createdSubmissionNo = created.submission_no
      await bindUpgrade(request, reply, created.submission_no)
      await updateReportSubmissionResult(created.submission_no, 'generating', null)
      phaseDurationsMs.dbCreate = Date.now() - dbCreateStartedAt
      await writeReportGenerationEvent({
        event: 'generation_started',
        mode: 'free',
        status: 'started',
        submissionNo: created.submission_no,
        ...logMeta,
      }).catch((logError) => request.log.error(logError))

      const background = request.headers.prefer === 'respond-async'
      // The pending cookie only becomes a valid login when report and ticket commit together.
      const pendingSession = background && !signedIn ? newPortalSession() : undefined
      const generateAndSave = async () => {
        const generationStartedAt = Date.now()
        let report
        const usage = createMedicalLlmUsageMetrics()
        try {
          report = await runWithMedicalLlmUsageMetrics(usage, () =>
            generate(input, created.submission_no, {
              onPhaseDuration: (phase, durationMs) => {
                phaseDurationsMs[phase] = durationMs
              },
            }),
          )
        } finally {
          // Aggregate counts only. Never copy provider bodies or prompts into telemetry.
          logMeta.llmUsage = medicalLlmUsageTotals(usage)
          logMeta.llmUsageByModel = medicalLlmUsageByModel(usage)
          phaseDurationsMs.reportGeneration = Date.now() - generationStartedAt
        }
        const dbUpdateStartedAt = Date.now()
        await completePortalReport(request, background ? undefined : reply, 'free', created.submission_no,
          report, input.basicInfo, input.channelRef, pendingSession)
        phaseDurationsMs.dbUpdate = Date.now() - dbUpdateStartedAt
        await writeReportGenerationEvent({
          event: 'generation_completed',
          mode: 'free',
          status: 'generated',
          submissionNo: created.submission_no,
          durationMs: Date.now() - startedAt,
          ...logMeta,
          generatedBy: report.generatedBy,
        }).catch((logError) => request.log.error(logError))
        return report
      }
      if (background) {
        if (pendingSession) appendSetCookie(reply, pendingSession.cookie)
        const task = generateAndSave().then(() => undefined, markFailed)
        active.add(task)
        void task.finally(() => active.delete(task)).catch(error => request.log.error(error))
        return reply.code(202).send({
          submissionNo: created.submission_no, submissionId: created.id, status: 'generating',
        })
      }
      const report = await generateAndSave()
      return reply.code(201).send({
        success: true,
        locale: input.locale,
        submissionId: created.id,
        submissionNo: created.submission_no,
        status: 'generated',
        createdAt: created.created_at,
        basicInfo: input.basicInfo,
        selectedRegions: input.selectedRegions,
        uploadedFiles: input.uploadedFiles,
        parsedFiles: input.parsedFiles,
        report: await publicReport(report, input.locale, input.basicInfo),
      })
    } catch (error) {
      if (error instanceof ChannelError && !createdSubmissionNo) {
        return reply.code(error.status).send({ error: error.message })
      }
      if (error instanceof ZodError && !createdSubmissionNo) {
        return reply.code(400).send({
          success: false,
          error: 'VALIDATION_ERROR',
          message: 'Invalid report submission payload',
          issues: error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        })
      }

      await markFailed(error)
      return reply.code(500).send(failure)
    }
  })

  app.get('/api/report-submissions/:submissionNo', async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    const { submissionNo } = request.params as { submissionNo: string }
    const row = await getReportSubmission(submissionNo)

    // A job id can reveal progress only. Completed reports still require the portal session.
    if (row && request.headers['x-report-job'] === row.id) {
      if (row.report_status === 'generating') return reply.code(202).send({ status: 'generating' })
      if (row.report_status === 'failed') return reply.code(500).send(failure)
    }
    if (!row || !await canReadReport(request, row)) {
      return reply.code(404).send({
        success: false,
        error: 'NOT_FOUND',
        message: 'Report submission not found',
      })
    }

    reply.header('Cache-Control','private, no-store')
    return reply.send({
      success: true,
      locale: row.locale,
      submissionId: row.id,
      submissionNo: row.submission_no,
      status: row.report_status,
      createdAt: row.created_at,
      basicInfo: {
        fullName: row.full_name,
        gender: row.gender,
        dateOfBirth: row.date_of_birth || '',
        nationality: row.nationality,
        idType: row.id_type || '',
        idNumber: row.id_number || '',
        phone: row.phone || '',
        email: row.email,
        city: row.city,
        preferredLanguage: row.preferred_language,
        visitPurpose: row.visit_purpose,
        careNeed: row.care_need,
        careNeedOther: row.care_need_other,
        expectedTreatmentTime: row.expected_treatment_time,
        chiefComplaint: row.chief_complaint,
      },
      selectedRegions: row.selected_regions,
      uploadedFiles: row.uploaded_files,
      parsedFiles: row.parsed_files,
      report: await publicReport(row.report_result, row.locale, {
        hasRecords: !!(row.uploaded_files?.length || row.parsed_files?.length),
        gender: row.gender,
        dateOfBirth: row.date_of_birth,
        visitPurpose: row.visit_purpose,
        chiefComplaint: row.chief_complaint,
        careNeed: row.care_need,
        careNeedOther: row.care_need_other,
      }),
    })
  })
}
