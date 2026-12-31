import { resetDraftTiming } from './patientGuide.js'
import { discardHospitalQuotes } from './hospitalCosts.js'
import { applyVisitExample } from './pricing/visitExample.js'
import { applyPatientContent } from './patientContent.js'
import { applyScreeningMenu, screeningSections } from './screening.js'
import { patientLanguage, treatmentStage } from './patientContext.js'
import { generalQuestionRule, knowledgeScope, unsupportedCaseClaim } from './knowledgeScope.js'
import { dentalVisit, implantTopic } from './dentalVisit.js'
import { clinicalDetails } from './clinicalDetails.js'
import { pathwayFields, pathwayShape } from './pathwayFields.js'
import { outcomeQuestion } from './pricing/feeText.js'
import { pathwayContext, modulatedRadiation } from './pricing/scopePrompt.js'
import { reconcileBillingNotes } from './billingNotes.js'
import { describeDual, separateVisitOptions } from './priceScenarios.js'
import { consultationTopic } from './consultationTopics.js'
import { budgetScope, contradictoryRoute, evaluationOnly, comparisonRows, scopeConflict } from './comparisonScope.js'
import {queueDiscovery} from './pricing/discovery.js'
import {courseEvidence,type CourseSpan} from './courseEvidence.js'
import { readiness } from './readiness.js'
import { bindPackage, catalogueExample } from './quoteContext.js'
import { partnerEstimate } from './dentalKnowledge.js'
import {populationReferences} from './pricing/cohorts.js'
import { partnerMatches, prioritize, type PartnerMatch } from '../partners/match.js'
import { coreTreatment, visitOption, conflictingProcedures, positiveRequests, assessmentFeeConflict, draftScopeIssues, sectionConflict, checkServiceScope } from './serviceScope.js'
import { writePatientGuide } from './writePatientGuide.js'
import { repairDescriptions } from './repairDescriptions.js'
import { applyVisitBasis, describeItinerary } from './visitPlanning.js'
import { briefScope, sectionPrompt, type BriefSection } from './briefInstructions.js'
import { displayStrings, localizeAdditions } from './reportLocale.js'
import {
  knowledgeFor,
  verifyClinical,
  protectNarrative,
  qualifyComparisons,
} from './clinicalReferences.js'
import { mergeRepair } from './feeReview.js'
import { evidencedProviders } from './pricing/providers.js'
import { lookupReferences, isProfile } from './pricing/references.js'
import { lookupVolumes } from './pricing/centres.js'
import { retrieve, selectSources } from './pricing/retrieve.js'
import {
  attachEvidence,
  auditComponents,
  guardTotals,
} from './pricing/check.js'
import type { Evidence } from './pricing/catalog.js'
import { z } from 'zod'
import { jsonrepair } from 'jsonrepair'
import type { ReportSubmissionInput } from '../validators/reportSubmission.js'
import { requestMedicalChatCompletion } from './medicalLlmProvider.js'
import { knowledgeUnit, recordSourceUse, type ReusablePart } from './reportKnowledge.js'
import { bindPair, pairedRates, pairRequest, visitSections } from './pricing/consultationPair.js'
import { internationalVisits } from './pricing/internationalVisits.js'
import { appendExpertKnowledge } from '../expert/knowledge.js'
import { reportServices } from './reportServices.js'
import { diseases, regions } from './knowledgeBase.js'
import { generatedReportSchema, type GeneratedReport } from './types.js'

import { budget, world, team, aningSchema } from './aningSchema.js'
import { total, estimate, finalizeEstimate } from './aningBudget.js'
type Range = z.infer<typeof budget>['alternativeCny']
export { total }
const currency = (range: Range) => (range ? '￥' + range.join('–￥') : '—')
import { reportExchange, cnyPerUsd } from './pricing/exchange.js'
import { reconcileRoutePrices } from './routeReview.js'

export function reconcile(data: z.infer<typeof aningSchema>, locale = 'zh', exchange=reportExchange(data.pricing?.exchange)) {
  const { world: w, budget: b } = data
  // Model prose must not override arithmetic or expose serialization instructions.
  b.costAdvice =
    b.costAdvice
      .split(/(?<=[。！？])/)
      .filter((line) => !/[0-9][^。]*?(?:万|元|USD|CNY|%|％)/i.test(line))
      .join('') || b.reminders[0]
  w.interpretation = w.interpretation.map((line) =>
    /\bnull\b|local和usd|mandatoryRows/i.test(line) ? b.reminders[0] : line,
  )
  for (const [i, r] of w.routes.entries()) {
    if (i < 2) {
      r.method = i === 0 ? b.standard : b.alternative
      r.local = i === 0 ? total(b.medical) : b.alternativeCny
      r.currency = 'CNY'
    }
    r.scores[0] = null
    if (!r.days) r.scores[2] = null
    // No cross-country, method-matched technical assessment has been supplied.
    r.scores[1] = null
    // No verified outcome registry is attached to a free submission.
    r.scores[3] = null
    if (/[%％]|保证治愈|guaranteed cure|cura garantida|dijamin sembuh/i.test(r.outcome))
      r.outcome = outcomeQuestion(locale) ?? '—'
  }
  reconcileRoutePrices(data,exchange)
  return data
}

export type AssessmentContext = {
  specialty: string
  medicalEvidence: string[]
  uploadStatus: 'parsed' | 'unreadable' | 'none'
  guidance: string[]
  priorities: string[]
  materials: string[]
  urgent: boolean
  mismatch: boolean
}

function sections(
  input: ReportSubmissionInput,
  disease: string,
  context?: AssessmentContext,
  profiles?: ReturnType<typeof lookupReferences>,
  pricing?: Promise<Evidence>,
  partners: Promise<PartnerMatch[]> = Promise.resolve([]),
) {
  // Only a specialty mismatch or the standalone budget endpoint needs
  // an opening here. A brief safety notice is separate from the full guide.
  const writerOpening = !!context && !context.mismatch
  const p = input.basicInfo
  const destinations = [
    ...new Set(input.selectedRegions.map((k) => regions[k]?.[0]?.name || k)),
  ].slice(0, 6)
  const topic=context && !context.mismatch && !context.urgent ? knowledgeScope(input) : undefined
  const { request, dual, reviewOnly, visitScope, assessmentOnly, comparisonScope } =
    briefScope(input, disease, topic, context?.mismatch)
  const imrt = !assessmentOnly && modulatedRadiation.test(positiveRequests(request).join(' '))
  const countries = ['中国', ...destinations.filter((x) => x !== '中国')]
  const allRoutes = countries.flatMap((country) =>
    ['常规', '备选'].map((kind) => ({ country, kind })),
  )
  const knowledge = knowledgeFor(disease)
  const specialty = context ? diseases[context.specialty] : undefined
  const oral = context?.specialty==='dental' ? dentalVisit(request) : undefined
  const fixedCentres =
    knowledge.centres?.map(({name,city,service})=>({name,city,service})) ??
    (specialty?.hospitals.length === 1
      ? specialty.hospitals.map(({ name, city, reason }) => ({ name, city, service: oral?.service ?? reason }))
      : undefined)
  const partner = fixedCentres?.length === 1
  const example = !dual && !assessmentOnly && context && partner
    ? catalogueExample(context.specialty,request) : undefined
  const facts = {
    // Pass only current intake context. Prices and clinic details use their
    // own scoped evidence, never numbers from a document search summary.
    context: context && {
      specialty: context.specialty, medicalEvidence: context.medicalEvidence,
      uploadStatus: context.uploadStatus, guidance: context.guidance,
      priorities: context.priorities, materials: context.materials,
      urgent: context.urgent, mismatch: context.mismatch,
    },
    example,
    // A partner directory is for referrals. Only a matched package supplies a price.
    clinicalContext: knowledge.summary,
    comparisonScope,
    disease,
    complaint: p.chiefComplaint,
    generalQuestion:topic ? generalQuestionRule : undefined,
    need: p.careNeed,
    other: p.careNeedOther,
    expected: p.expectedTreatmentTime,
    locale: input.locale,
  }
  async function part<T extends z.ZodTypeAny>(
    key: BriefSection,
    schema: T,
    routeOrder = allRoutes,
    budget?: z.infer<typeof estimate>,
  ): Promise<z.infer<T>> {
    // A damaged long comparison can be retried in two independent batches.
    // Keep the two methods for each country together. There is no recursive
    // fan-out. The assembled comparison must pass the original schema.
    const mandatoryRows = budget ? comparisonRows(routeOrder, budget) : routeOrder.map(row => ({ ...row, method: undefined }))
    const language=patientLanguage(input.locale)?input.locale:undefined
    const clinicalFacts = budget && key === 'world' && language
      ? [budget.standard,budget.alternative].map((method,i)=>{
          const scope=budgetScope({standard:method,standardNote:i?budget.alternativeNote:budget.standardNote,medical:i?[]:budget.medical})
          return clinicalDetails(method,scope==='treatment'?treatmentStage(method):scope,language,budget.disease)
        }) : undefined
    const canSplit = key === 'world' && routeOrder === allRoutes && routeOrder.length >= 4
    const splitComparison = async (): Promise<z.infer<T>> => {
      const pivot = 2 * Math.ceil(routeOrder.length / 4)
      const [first, rest] = await Promise.all([
        part('world', world, routeOrder.slice(0, pivot), budget),
        part('world', world.pick({routes:true}), routeOrder.slice(pivot), budget),
      ])
      return schema.parse({...first, routes:[...first.routes,...rest.routes]})
    }
    // Large regions lists never have to fail once to qualify for batching.
    if (canSplit && routeOrder.length > 6) return splitComparison()
    const routesOnly = key === 'world' && routeOrder[0]?.country !== allRoutes[0].country
    let centres = fixedCentres
    if (key === 'hospitals' && !centres && pricing && profiles) {
      const [rates, refs] = await Promise.all([pricing, profiles])
      const verified = evidencedProviders({ ...rates, references: refs.references })
      if (verified.length) centres = verified
      else if (specialty?.hospitals.length)
        centres = specialty.hospitals
          .filter((h) => !h.name.includes('先行区'))
          .map(({ name, city }) => ({ name, city, service: '' }))
    }
    if (key === 'hospitals') {
      const matched = await partners
      if (matched.length) centres = prioritize(matched, centres ?? [])
    }
    const count = centres?.length ?? 3
    const repairable =
      key === 'budget' ? estimate.shape : key === 'world' ? world.shape : team.shape
    function budgetShape(fields?: string[]) {
      const full = {
        disease:'已知病名、症状或就诊目的，保留不确定性',
        standard: dual ? '假设实施的治疗名称，不能只写评估' : '本次主要服务的具体名称',
        alternative: dual ? '仅门诊评估与已有资料复核' : '按就医目的可比较的另一选择',
        planComparison:'分别适合什么条件，多解决什么', standardDescription:'适用前提，不把未计价的疗程环节写成费用包含项', alternativeDescription:'备选适用前提',
        standardNote:'本次已含和未含的项目，不写金额', alternativeNote:'备选只写包含与排除项，禁止金额',
        alternativeBasis: 'independent 独立价格（含仅评估）或 basePlus 在本次方案上加一项升级差价或 variable 按需检查组合',
        alternativeCny:'[低,高] 或 null', course:'预算覆盖的临床阶段',
        ...(imrt ? {imrtSessions:'只按本次明确的调强放疗预算假设填次数，不能从限价推算，无依据填null'} : {}),
        medical:[{item:dual ? '含核心治疗在内的独立收费项目' : '独立收费项目',cny:'[低,高] 或 null',billing:'separate 独立计费或 bundlable 可能打包或 historical 只有历史参考价',note:'计价单位及变动原因'}],
        extras:[{item:'按需独立收费项目，名称使用当前语言',cny:'固定null',billing:'conditional 按需或 upgrade 唯一升级差价或 replacement 整项替换',note:'何时另付费，保留原项目的范围和计费单位'}],living:['住宿每晚','市内交通每天','餐饮每天','签证保险单次'].map(item=>({item,cny:'[低,高] 或 null',note:'包含的服务或影响费用的因素'})),
        costAdvice:'本次哪项服务在什么条件下会改变费用',reminders:['估算范围','波动因素','不含项目'],
        ...(writerOpening ? {} : {message:'本次评估目标，限一句话'}),next:'现阶段可以就哪项选择继续咨询',uncertainty:'哪个条件会改变选择，如何弄清',
      }
      return fields ? Object.fromEntries(Object.entries(full).filter(([k]) => fields.includes(k))) : full
    }
    let correction = ''
    let unit:ReusablePart|undefined
    let retryIncompletePatch = false
    let retryDraft = false
    let repair: { original: Record<string, unknown>; fields: string[] } | undefined
    const started = Date.now()
    for (
      let attempt = 0;
      attempt <
      (retryIncompletePatch
        ? 4
        : repair || retryDraft || key === 'hospitals'
          ? 3
          : 2);
      attempt++
    ) {
      // Retry limits are independent of the wording of the correction.
      retryDraft = false
      const patch = key === 'pathway' ? repair : undefined
      const options:Parameters<typeof requestMedicalChatCompletion>[0]={
        temperature: attempt ? 0.15 : 0,
        requireComplete:true,
        disableFallbackVariants:true,
        maxTokens: patch ? 2600 : key === 'pathway' ? 5000 : 14000,
        timeoutMs:60000,
        stream: false,
        responseFormat: !patch && attempt % 2 && key !== 'budget' ? '' : 'json_object',
        maxAttempts: 2,
        expertKnowledgeModules:
          patch ? [] : key === 'pathway' ? ['assessment','itinerary'] : key === 'hospitals'
            ? ['hospitals', 'itinerary']
            : key === 'world'
              ? ['comparison']
              : ['assessment', 'cost'],
        messages: [
          {
            role: 'system',
            content: sectionPrompt({
              key, locale:input.locale, urgent:!!context?.urgent, fields:repair?.fields,
              count, fixedCentres:!!centres, example:!!example, routesOnly, correction,
            }),
          },
          {
            role: 'user',
            content: JSON.stringify(
              patch
                ? {
                    locale: input.locale, disease, complaint:p.chiefComplaint, other:p.careNeedOther,
                    need:p.careNeed, expected:p.expectedTreatmentTime, generalQuestion:facts.generalQuestion,
                    context: facts.context, comparisonScope, outputKeys: {root:patch.fields},
                    requiredPathway:pathwayShape(patch.fields),
                    correctionContext:{fields:patch.fields,
                      timeline:team.shape.timeline.safeParse(patch.original.timeline).data},
                  }
                : key === 'world' && repair
                ? {
                    ...facts,
                    correctionContext: { fields: repair.fields, routes: repair.original.routes },
                    outputKeys: { root: repair.fields },
                  }
                : key === 'world'
                  ? {
                      ...facts,
                      mandatoryRows, clinicalFacts,
                      outputKeys:{root:routesOnly ? ['routes'] : ['routes','warning','waitSummary'],
                        routeFields:['country','method','currency','local','usd','tech','wait','outcome','experience']},
                    }
                  : {
                      ...facts,
                      billingUnits:key==='budget' ? pathwayContext(request,assessmentOnly,dual) : undefined,
                      requiredShape: key === 'budget' ? budgetShape(repair?.fields) : undefined,
                      correctionContext: repair
                        ? {
                            fields: repair.fields,
                            standard: repair.original.standard,
                            ...(key === 'budget'
                              ? { course:repair.original.course, alternative:repair.original.alternative,
                                  standardNote:repair.original.standardNote, alternativeNote:repair.original.alternativeNote,
                                  medical:repair.original.medical, extras:repair.original.extras }
                              : { timeline:repair.original.timeline }),
                            previous: Object.fromEntries(
                              repair.fields.map((k) => [k, repair!.original[k]]),
                            ),
                          }
                        : undefined,
                      publicDepartmentContext:
                        key === 'hospitals' && !centres && profiles
                          ? (await profiles).references
                              .filter((r) => isProfile(r.id))
                              .map((r) => r.summary)
                          : undefined,
                      outputKeys: key === 'hospitals'
                          ? {
                              root: repair?.fields ?? ['hospitals', 'selection'],
                              hospitalFields: [
                                'name',
                                'city',
                                'level',
                                'volume',
                                'wait',
                                'fee',
                                'profile',
                                'tech',
                                'mdt',
                                'international',
                                'fit',
                                'reason',
                                'doctors',
                              ],
                              count,
                            }
                          : repair ? {root:repair.fields} : undefined,
                      requiredPathway: key==='pathway' ? pathwayShape() : undefined,
                      reviewedCentres: key === 'hospitals' ? centres?.map(c => c.service ? c : {name:c.name,city:c.city}) : undefined,
                    },
            ),
          },
        ],
      }
      if(!attempt)unit=await knowledgeUnit(key,appendExpertKnowledge(options.messages,options.expertKnowledgeModules))
      const content = !attempt && unit?.prior!==undefined ? JSON.stringify(unit.prior) :
        await requestMedicalChatCompletion(options).catch((err: unknown) => {
        if (err instanceof Error && err.message === 'Incomplete medical response') return null
        throw err
      })
      if (process.env.ANING_QA === '1')
        console.log(key, 'ms', Date.now() - started, 'chars', content?.length)
      if (!content || content.trim().length < 3) {
        if(canSplit && !repair && attempt===0) return splitComparison()
        retryDraft = true
        // An empty response to a narrow repair must not discard the validated
        // module. Permit one extra patch only, within the module time budget.
        if (attempt === 2 && Date.now() - started < 65000) retryIncompletePatch = true
        correction =
          '返回内容不完整。请严格返回完整合法JSON。' +
          (repair ? '只修复以下顶层键，所有键必须赋值：' + repair.fields.join('、') : '')
        continue
      }
      try {
        const cleaned = content.trim().replace(/^```(?:json)?\s*|\s*```$/gi, '')
        let json
        try {
          json = JSON.parse(cleaned)
        } catch {
          // Never guess a lost digit, range boundary or currency on damaged JSON.
          if (key === 'world' || key === 'budget') throw Error('Invalid price JSON')
          json = JSON.parse(jsonrepair(cleaned))
        }
        // Accept a sole section envelope, never arbitrary nested objects or a
        // different section. The same strict schema is applied to the payload.
        if (key === 'budget' && json && Object.keys(json).length === 1 &&
            json.requiredShape && typeof json.requiredShape === 'object' && !Array.isArray(json.requiredShape))
          json = json.requiredShape
        else if (key === 'pathway' && json && Object.keys(json).length === 1 &&
            json.requiredPathway && typeof json.requiredPathway === 'object' &&
            !Array.isArray(json.requiredPathway))
          json = json.requiredPathway
        else if (
          json &&
          typeof json === 'object' &&
          !Array.isArray(json) &&
          Object.keys(json).length === 1 &&
          Object.hasOwn(json, key) &&
          json[key] &&
          typeof json[key] === 'object' &&
          !Array.isArray(json[key])
        )
          json = json[key]
        if (key==='pathway') json=pathwayFields(json,repair?.fields)
        const candidate = repair ? mergeRepair(repair.original, repair.fields, json, repairable) : json
        // Both fields are derived after verification. In a free report there
        // is no schedule feed or comparable rating, so never ask for guesses.
        if (key==='world' && Array.isArray(candidate?.routes)) {
          // Take the three raw points directly from this comparison. The
          // writer interprets them only after money and timing are reconciled.
          if(!routesOnly && candidate.routes.length && candidate.warning) {
            const row=candidate.routes[0]
            candidate.interpretation=[candidate.warning,candidate.waitSummary||row?.wait,row?.tech]
          }
          for(const row of candidate.routes) if(row && typeof row==='object'){
            row.days=null
            row.scores=[null,null,null,null,null]
          }
        }
        // The intake has no confirmed calendar. Discard guessed trips, totals and provenance.
        if (key === 'budget' && candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
          if(topic) candidate.disease=topic.label
          if (writerOpening) candidate.message = candidate.standard
          if (!imrt) delete candidate.imrtSessions
          resetDraftTiming(candidate,input.locale)
        }
        if ((key === 'budget'||key==='world') && candidate && typeof candidate==='object' && !repair) {
          try {
            await repairDescriptions(candidate,key,input.locale)
          } catch (error) {
            // A rejected text-only patch leaves all fields for normal schema repair.
            if (!(error instanceof SyntaxError || error instanceof z.ZodError ||
              (error instanceof Error && /Incomplete medical response|timeout/.test(error.message)))) throw error
          }
        }
        const result = schema.superRefine((obj,ctx)=>{
          if(!topic || !obj || typeof obj!=='object')return
          for(const [field,value] of Object.entries(obj)){
            if(unsupportedCaseClaim(topic,value))
              ctx.addIssue({code:'custom',path:[field],message:generalQuestionRule})
          }
        }).safeParse(candidate)
        if (
          (key === 'budget' || key === 'pathway' || key === 'hospitals' || key === 'world') &&
          (attempt < 2 || (attempt === 2 && Date.now() - started < 45000)) &&
          !result.success &&
          json &&
          typeof json === 'object' &&
          !Array.isArray(json)
        ) {
          // Interpretation is computed after validating the actual routes.
          // Never ask for two competing interpretations in different passes.
          const issues = result.error.issues.filter(e => key !== 'world' || e.path[0] !== 'interpretation')
          const fields = Array.from(new Set(issues.map((x) => String(x.path[0]))))
          if(key==='world' && (!Array.isArray(json.routes) || json.routes.length!==routeOrder.length) && !repair)
            fields.push('routes')
          if (
            fields.length > 0 && fields.length <= (key==='budget' ? 6 : 3) &&
            (key !== 'world' || !fields.includes('routes')) &&
            fields.every((k) => Object.hasOwn(repairable, k)) &&
            (repair ||
              Object.keys(json).some((k) => !fields.includes(k) && Object.hasOwn(repairable, k)))
          ) {
            if (attempt === 2) retryIncompletePatch = true
            repair = {
              original: repair
                ? mergeRepair(repair.original, repair.fields, json, repairable)
                : json,
              fields,
            }
            correction =
              '仅返回列出的键，不覆盖其他字段。修正 ' +
              issues.slice(0, 8).map(e => e.path.join('.') + ' ' + e.code).join(', ') + '。' +
              issues.filter(e => e.code==='custom').map(e => e.message).join(' ')
            continue
          }
        }
        if (result.success) {
          const conflict = key==='budget' && oral?.specific && implantTopic(
              [result.data.standard,result.data.alternative,...result.data.medical.map((m:{item:string})=>m.item)].join(' '))
            ? '用户问的是患牙本身和保牙，种植修复不能列为本次方案、备选或收费明细。分清初诊检查和可能的后续治疗。'
            : example && key==='budget' && !partnerEstimate(result.data.standard)
            ? '选定计价单位与example不一致，只能按单颌All-on-6即刻负重这一参考套餐列一项，不能推断个人适用。'
            : sectionConflict(key, result.data, request)
          if (conflict) {
            // If just the second scenario drifted, keep all validated primary
            // charges and request only the missing visit. Revalidate both.
            if (key === 'budget' && dual &&
                !visitOption(result.data.alternative) && result.data.medical.some((row: {item:string}) => coreTreatment(row.item)) &&
                !sectionConflict(key, {...result.data, alternative:'门诊评估'}, request) && attempt < 2) {
              repair = { original: result.data, fields: ['alternative','alternativeDescription','alternativeNote',
                'alternativeCny','alternativeBasis','planComparison'] }
              correction = '只修正列出的备选字段。备选仅为门诊咨询与已有资料复核，名称必须明确写出评估或咨询。独立估价，无依据为null。'
              continue
            }
            if (key === 'budget' && (dual || reviewOnly || conflictingProcedures(result.data.medical)) &&
                (attempt < 2 || (attempt === 2 && Date.now() - started < 45000 && !repair))) {
              if (attempt === 2) retryIncompletePatch = true
              repair = {
                original: result.data,
                fields: [
                  'standard',
                  'standardNote',
                  'alternative',
                  'alternativeNote',
                  'medical',
                  'alternativeCny',
                  'alternativeBasis',
                  'standardDescription',
                  'alternativeDescription',
                  'planComparison',
                  'extras',
                  'costAdvice',
                  'reminders',
                  'course',
                ],
              }
              correction =
                '重新按所询范围填写相关费用和描述。' + conflict +
                '。只按requiredShape逐键返回，previous是有误的草稿。'
              continue
            }
            repair = undefined
            if (key === 'budget' && attempt === 2 && Date.now() - started < 45000)
              retryIncompletePatch = true
            retryDraft = true
            correction =
              '上次内容未通过范围核对。' +
              conflict +
              '。重新输出本模块的完整JSON。按患者实际所问的阶段保持名称、服务和费用一致。'
            continue
          }
        }
        // Repair conflicting scope copy without letting that patch modify
        // prices. A repeated contradiction can never escape as a valid report.
        if (result.success && key === 'budget') {
          if (scopeConflict(visitScope, result.data)) {
            repair = undefined
            retryDraft = true
            correction = '未通过范围核对。按comparisonScope修正两个选择与明细。'
            continue
          }
          if(example) bindPackage(result.data,example,input.locale)
          separateVisitOptions(result.data,input.locale)
          const initialConflict = assessmentFeeConflict(result.data)
          if (initialConflict) {
            repair = { original: result.data, fields: ['medical','standardNote','extras','costAdvice'] }
            correction = initialConflict+'仅修正correctionContext.fields。保留独立收费项目已有金额，不新增价格。'
            continue
          }
          const fields = draftScopeIssues(result.data)
          if (fields.length) {
            repair = { original: result.data, fields }
            correction =
              '仅返回correctionContext.fields中的说明字段。总价由系统计算，说明中删除金额、单价与价格区间。按本次方案与备选方案分别写清包含的服务。每个估算只用一种实际就诊渠道。' +
              '明确写出已计费项目，不能把medical已计费项目写成不含，extras仍为另计项。' +
              '保留其他除外项、适用条件和估算限制。不得改动金额或暗示医院报价。'
            continue
          }
        }
        if (result.success && key === 'hospitals') {
          const hs = result.data.hospitals as z.infer<typeof team>['hospitals']
          if (centres && (await partners).length)
            hs.sort((a,b) => centres.findIndex(c=>c.name===a.name) - centres.findIndex(c=>c.name===b.name))
          if (
            hs.length !== count ||
            new Set(hs.map((h) => h.name.trim())).size !== count ||
            centres?.some((c) => !hs.some((h) => h.name === c.name && h.city === c.city))
          ) {
            repair = undefined
            correction = `按候选原名和城市输出${count}家不同机构。`
            continue
          }
        }
        if (result.success && key === 'world') {
          const rows = result.data.routes as z.infer<typeof world>['routes']
          if (process.env.ANING_QA === '1') console.log('route count', rows.length)
          if (
            rows.length !== routeOrder.length ||
            rows.some((row, i) => {
              const expected = mandatoryRows[i]
              return row.country !== expected.country || (expected.method && row.method !== expected.method) ||
                contradictoryRoute(row.method, row.tech)
            })
          ) {
            repair = undefined
            correction =
              ' 上次国家或方法偏离预算，请逐字复制mandatoryRows的country和method。必须按这个次序逐行输出，country键字符串完全一致：' +
              routeOrder.map((r) => r.country).join('、')
            continue
          }
        }
        if (result.success) {
          if (process.env.ANING_QA === '1') console.log(key, 'ok', attempt + 1)
          unit?.accept(result.data,key==='world' ? allRoutes.indexOf(routeOrder[0]) : 0)
          return result.data
        }
        if (process.env.ANING_QA === '1')
          console.log(
            key,
            result.error.issues.slice(0, 4).map((e) => e.path.join('.')),
          )
        if (
          key === 'budget' &&
          attempt === 2 &&
          !repair &&
          Date.now() - started < 45000 &&
          result.error.issues.filter((e) => e.path.length === 1 && e.code === 'invalid_type')
            .length >= 4
        ) {
          retryIncompletePatch = true
        }
        // If a patch cannot cover the failed schema, explicitly request a
        // fresh object. Never merge a full rewrite into a stale list of keys.
        repair = undefined
        retryDraft = true
        correction =
          (key === 'budget'
            ? '必须直接返回完整预算对象，不嵌套budget或data。无可靠费用写null，勿写[0,0]。'
            : '') +
          ' 上次未通过结构校验，请完整重写本模块，修复这些字段 ' +
          result.error.issues
            .slice(0, 10)
            .map((e) => e.path.join('.') + ' ' + e.code)
            .join(', ')
      } catch {
        if(canSplit && !repair && attempt===0) return splitComparison()
        if (attempt === 2 && Date.now() - started < 65000) retryIncompletePatch = true
        retryDraft = true
        if (process.env.ANING_QA === '1') console.log(key, 'parse failure')
        correction =
          ' 请严格返回完整合法JSON。' + (repair ? '只修复 ' + repair.fields.join('、') : '')
      }
    }
    throw Error('Invalid report section ' + key + ' ' + correction)
  }
  return part
}
export async function generateAningBudget(input: ReportSubmissionInput, disease: string) {
  const query = [disease,input.basicInfo.chiefComplaint,input.basicInfo.careNeedOther].filter(Boolean).join('。')
  const pricing = retrieve(selectSources(query, false))
  const [prices, raw] = await Promise.all([
    pricing,
    sections(input, disease, undefined, undefined, pricing)('budget', estimate),
  ])
  auditComponents(raw, prices, input.locale)
  const b = finalizeEstimate(raw, input.locale, prices, [input.basicInfo.chiefComplaint,input.basicInfo.careNeedOther].filter(Boolean).join(' '))
  return Object.assign(b,readiness(input,prices,false,Date.now(),{standard:b.standard,spans:await courseEvidence(prices,disease,b.standard)}))
}
export async function generateAning(
  input: ReportSubmissionInput,
  id: string,
  disease: string,
  context: AssessmentContext,
) {
  const started = Date.now()
  const japan = input.selectedRegions.includes('japan_korea')
  const complaint = [input.basicInfo.chiefComplaint, input.basicInfo.careNeedOther].join(' ').trim()
  const intent = [disease, complaint].join(' ').trim()
  const topic=context.mismatch || context.urgent ? undefined : knowledgeScope(input)
  const visitIntent = [disease,topic?.topic ?? consultationTopic(complaint)].join(' ').trim()
  const ids = selectSources(intent, japan, input.selectedRegions)
  const profiles = lookupReferences(visitIntent, input.selectedRegions)
  const lookup = async (selected: typeof ids): Promise<Evidence> => {
    const [fees, volumes] = await Promise.all([
      retrieve(selected),
      selected.includes('bj') ? lookupVolumes() : [],
    ])
    return { ...fees, volumes }
  }
  const pricing = lookup(ids)
  if (process.env.ANING_QA === '1')
    void pricing.then((p) => console.log('pricing ms', Date.now() - started, p.status))
  const partners = partnerMatches(disease, [input.basicInfo.chiefComplaint, input.basicInfo.careNeedOther].join(' '),
    context.mismatch || context.specialty === 'dental')
  const part = sections(input, disease, context, profiles, pricing, partners)
  // The directory can supply the whole appointment bill and its clinic,
  // never a work-up, review of slides, second opinion or treatment. Preserve
  // a chosen specialty/partner. Do not block unrelated drafts on a lookup.
  const candidate=topic && pairRequest(input)
  const fromDirectory=async()=>{
    if(input.basicInfo.visitPurpose==='premium_checkup' && !context.mismatch && !context.urgent &&
      patientLanguage(input.locale) && !(await partners).length){
      const packages=screeningSections(input,input.locale,(await profiles).references)
      if(packages){
        recordSourceUse('budget')
        recordSourceUse('hospitals')
        return packages
      }
    }
    if(!candidate || (context.specialty!=='other' && !internationalVisits[candidate.listing].match(disease)) ||
       (await partners).length)return
    const pair=pairedRates(candidate.listing,(await profiles).references)
    if(!pair)return
    const pieces=visitSections(pair,candidate.topic.label,candidate.topic.language)
    recordSourceUse('budget')
    recordSourceUse('hospitals')
    return {...pieces,pair}
  }
  const sourced=fromDirectory()
  const draft=sourced.then(x=>x?.budget ?? part('budget',estimate))
  const budgetTask = Promise.all([pricing, draft]).then(
    async ([initial, original]) => {
      // A generic intake may only identify the procedure once the budget
      // is structured. Match locally again before reviewing the actual rows.
      const consultation = evaluationOnly(original.standard)
      const referenceIntent = consultation ? visitIntent : intent
      const plan = [
        intent,
        original.standard,
        original.alternative,
        ...original.medical.map((row) => row.item),
      ].join('。')
      const planIds = selectSources(plan, japan, input.selectedRegions)
      const rates = planIds.some((id) => !ids.includes(id)) ? lookup(planIds) : initial
      const [prices, refs] = await Promise.all([
        rates,
        lookupReferences(consultation ? [referenceIntent, original.standard].join(' ') : [plan, disease, original.standard].join(' '),
          input.selectedRegions, referenceIntent, original.standard, disease || intent),
      ])
      const evidence = { ...prices, references: refs.references, flags: [...prices.flags, ...refs.flags] }
      const spans = context.mismatch || evaluationOnly(original.standard)
        ? [] : await courseEvidence(evidence, disease, original.standard)
      if (process.env.ANING_QA === '1') console.log('reviewed ms', Date.now() - started)
      return {raw: original, prices: evidence, spans}
    },
  )
  const [{ raw, prices, spans }, w, h, path] = await Promise.all([
    budgetTask,
    draft.then(b => part('world', world, undefined, b)),
    sourced.then(x=>x?.sites ?? part('hospitals', team.pick({ hospitals: true, selection: true }))),
    part('pathway', team.omit({ hospitals: true, selection: true })),
  ])
  if (scopeConflict(briefScope(input, disease, topic, context.mismatch).visitScope, raw))
    throw Error('Reviewed fees outside requested scope')
  const original = displayStrings([raw, w, h, path])
  applyVisitBasis(raw, spans, disease, input.locale)
  // A model estimate is not a dated appointment. No booking feed is attached here.
  for (const row of w.routes) row.days = null
  const assembled = assembleAning(input, id, prices, raw, w, { ...h, ...path }, disease, await partners, context, spans)
  const origin=await sourced
  if(origin && 'pair' in origin)bindPair(assembled.aning,origin.pair)
  if(origin && 'variant' in origin && assembled.aning.pricing)
    assembled.aning.pricing.screeningExample=origin.variant
  const request=[input.basicInfo.chiefComplaint,input.basicInfo.careNeedOther].filter(Boolean).join(' ')
  // Match any published package before writing. The writer must see which
  // items belong together and must never narrate a discarded price scenario.
  if(patientLanguage(input.locale)&&!context.mismatch)
    applyScreeningMenu(assembled,input.locale,request,input.basicInfo.dateOfBirth,input.basicInfo)
  const details=assembled.aning.budget
  if (details.schedule) {
    const scope = budgetScope(details)
    if (scope === 'consultation') details.schedule.reviewOnly = true
    if (scope === 'planning') details.schedule.planningOnly = true
  }
  // A separately priced first visit must be present before authoring the
  // guide. Its receipt and scope will be rechecked on every public read.
  if(!origin && !context.mismatch && !context.urgent && patientLanguage(input.locale)) {
    const visit=applyVisitExample(assembled,input.locale,prices.references ?? [],input.basicInfo)
    if(visit){
      const home=assembled.aning.world.routes[0]
      home.local=total(details.medical)
      reconcileRoutePrices(assembled.aning,reportExchange(assembled.aning.pricing?.exchange))
      original.add(details.medical[0].note)
    }
  }
  const basis=details.scoreBasis
  if(basis?.version===4 && !context.mismatch && basis.audit?.scope==='treatment' && basis.audit.gaps.length)
    void queueDiscovery(details.standard).catch(()=>console.warn('Literature discovery unavailable'))

  await writePatientGuide(assembled,input,context)
  // Structured evidence remains on the private record. Its audit annotations
  // are not patient text, and should never trigger a translation request.
  if(details.patientReminders?.length===3)details.reminders=[...details.patientReminders]
  // Patient copy is authored directly in the requested language. Do not
  // translate it a second time merely because it contains Latin letters.
  for (const s of displayStrings([assembled.packages, details.guide, details.message, details.next, details.uncertainty,
    assembled.aning.team.timeline, assembled.aning.team.duration, assembled.aning.world.interpretation])) original.add(s)
  const localized = await localizeAdditions(assembled, input.locale, original)
  describeItinerary(localized, input.locale)
  reconcileBillingNotes(localized.aning, input.locale)
  applyPatientContent(localized,input.locale,undefined,request,{...input.basicInfo,hasRecords:!!(input.parsedFiles.length || input.uploadedFiles.length)},prices.references)
  const previewPeople = (await partners).slice(0,3).map(m => ({
    person: m.personId,
    hospitalIndex: h.hospitals.findIndex(row => row.name === m.hospital.name && row.city === m.hospital.city),
  }))
  return { ...localized, previewPeople }
}
export function assembleAning(
  input: ReportSubmissionInput,
  id: string,
  prices: Evidence,
  raw: z.infer<typeof estimate>,
  w: z.infer<typeof world>,
  t: z.infer<typeof team>,
  disease = '',
  partners: PartnerMatch[] = [],
  context?: Pick<AssessmentContext,'urgent'|'mismatch'|'specialty'>,
  spans:CourseSpan[]=[],
): GeneratedReport {
  const p = input.basicInfo
  if (input.locale === 'zh') {
    for (const key of [
      'disease',
      'message',
      'next',
      'uncertainty',
      'course',
      'standardNote',
      'alternativeNote',
    ] as const)
      raw[key] = protectNarrative(raw[key], p.chiefComplaint)
    for (const key of ['family', 'advancedAnswer', 'upgrade', 'background'] as const)
      t[key] = protectNarrative(t[key], p.chiefComplaint)
    for (const key of [
      'planComparison',
      'standardDescription',
      'alternativeDescription',
    ] as const) {
      const copy = raw[key]
      if (copy) raw[key] = protectNarrative(copy, p.chiefComplaint)
    }
    for (const key of [
      'teamCaption',
      'rolesHeading',
      'coordination',
      'requiredRecords',
      'requiredTests',
      'teamOverview',
      'upgradeIntro',
      'costFactors',
      'quoteNote',
    ] as const) {
      const copy = t[key]
      if (copy) t[key] = protectNarrative(copy, p.chiefComplaint)
    }
    for (const h of t.hospitals) {
      for (const key of [
        'volumeLabel',
        'feeLabel',
        'serviceLabel',
        'highlight',
        'choiceSummary',
      ] as const) {
        if (h[key]) h[key] = protectNarrative(h[key], p.chiefComplaint)
      }
      if (h.contacts) h.contacts = h.contacts.map((s) => protectNarrative(s, p.chiefComplaint))
    }
    if (w.waitSummary) w.waitSummary = protectNarrative(w.waitSummary, p.chiefComplaint)
    for (const r of w.routes) r.outcome = protectNarrative(r.outcome, p.chiefComplaint)
  }
  const { request: asked, dual } = briefScope(input, disease, undefined, context?.mismatch)
  checkServiceScope(raw, prices, asked, input.locale)
  auditComponents(raw, prices, input.locale)
  discardHospitalQuotes(t)
  if (dual) describeDual(raw, input.locale)
  const b = finalizeEstimate(raw, input.locale, prices, asked)
  if (!w.routes.slice(0, 2).every((r) => /中国|china|tiongkok|cina|🇨🇳/i.test(r.country)))
    throw Error('Missing domestic comparison')
  guardTotals(b, w, prices, input.locale)
  const exchange=reportExchange()
  const aning = reconcile({budget:b,world:w,team:t,rate:cnyPerUsd(exchange)},input.locale,exchange)
  // Keep the three patient-facing notes separate from audit and provenance notes.
  aning.budget.patientReminders = b.reminders.slice(0,3)
  attachEvidence(aning, prices, [p.chiefComplaint, p.careNeedOther].join(' ').trim(), disease)
  if (aning.pricing) aning.pricing.exchange=exchange
  if (aning.pricing) aning.pricing.studySamples = populationReferences(aning.pricing,disease+' '+p.chiefComplaint, b.standard)
  verifyClinical(aning, disease, input.locale)
  for (const hospital of aning.team.hospitals) {
    const selected = partners.find(({hospital:h}) => h.name===hospital.name && h.city===hospital.city)
    if (selected) {
      hospital.serviceLabel = input.locale === 'zh' ? '合作机构' : 'Partner hospital'
      hospital.profile = input.locale === 'zh' ? selected.hospital.service : 'Partner hospital for specialty review. Confirm acceptance directly with the hospital.'
    }
  }
  qualifyComparisons(aning, input.locale)
  // Only post-filter evidence can affect readiness. Never rank treatment efficacy
  // using a model's comparison, a fee estimate or the size of a study.
  const listed = partners.some(m=>aning.team.hospitals.some(h=>h.name===m.hospital.name && h.city===m.hospital.city))
  const evidence = aning.pricing ?? { status: 'no_match', records: [], flags: [], missing: [] }
  Object.assign(b, readiness(input, evidence, listed, Date.now(), {
    spans,
    specialty: context?.specialty,
    urgent: context?.urgent,
    mismatch: context?.mismatch,
    standard: b.standard,
    disease: [disease,b.disease].join(' '),
  }))
  Object.assign(aning.budget,{score:b.score,factors:b.factors,scoreBasis:b.scoreBasis})
  for (const route of aning.world.routes) route.scores=[null,null,null,null,null]
  const now = new Date()
  return generatedReportSchema.parse({
    id,
    date: now.toISOString().slice(0, 10),
    generatedAt: now.toISOString(),
    generatedBy: 'llm',
    freeAssessmentVersion: 1,
    aning,
    disease: b.disease,
    score: b.score,
    subtitle: b.next,
    treatment: b.message,
    need: p.chiefComplaint,
    countries: w.routes.map((r, i) => ({
      name: r.country,
      flag: '',
      tech: r.tech,
      fee: r.local ? r.currency + ' ' + r.local.join('–') : '—',
      wait: r.wait,
      service: r.experience,
      follow: t.timeline[3].description,
      visa: '',
      prognosis: r.outcome,
      recommended: i === 0,
    })),
    advantages: [{ label: b.standard, value: b.standardNote }],
    concerns: [{ concern: t.advancedQuestion, solution: t.advancedAnswer }],
    hospitals: t.hospitals.map((h) => ({
      name: h.name,
      city: h.city,
      reason: h.reason,
      waitTime: h.wait,
      department: h.doctors[0].department,
      internationalPatients: h.international,
    })),
    plan: {
      direction: b.next,
      duration: b.stay,
      totalCost: currency(total(b.medical)),
      breakdown: b.medical.map((i) => ({
        item: i.item,
        cost: currency(i.cny),
      })),
      timeline: t.timeline,
      preparation: t.preparation,
    },
    packages: reportServices(input.locale),
    highlights: w.interpretation,
    disclaimer: b.uncertainty,
  })
}
