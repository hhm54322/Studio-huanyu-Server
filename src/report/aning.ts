import {reviewEstimate} from './pricing/estimateReview.js'
import { completeTreatmentPlanning } from './pricing/feeCompletion.js'
import { standardLiving } from './pricing/living.js'
import { withoutGenericRequest } from './archiveStage.js'
import { bindEpisode, useSelfPayEpisode } from './archiveEstimates.js'
import { incompatibleEstimate, unsupportedRange } from './pricing/rangeBasis.js'
import { paediatricRequest } from './pricing/serviceTopics.js'
import { institutionalTeams } from './institutionalTeams.js'
import type { ProgressCallback } from './assessmentProgress.js'
import { resetDraftTiming } from './patientGuide.js'
import { discardHospitalQuotes } from './hospitalCosts.js'
import { applyVisitExample } from './pricing/visitExample.js'
import { applyPatientContent } from './patientContent.js'
import { applyScreeningMenu, screeningSections } from './screening.js'
import { publishedCourse, bindCourseEvidence } from './pricing/publishedCourse.js'
import { serviceBudget, bindGuide } from './pricing/serviceGuide.js'
import { knownBudget, knownRecordsVisit } from './pricing/episodeBudget.js'
import { patientLanguage } from './patientContext.js'
import { generalQuestionRule, knowledgeScope, unsupportedCaseClaim } from './knowledgeScope.js'
import { dentalVisit, implantTopic } from './dentalVisit.js'
import { marketPlan } from './marketPlan.js'
import { pathwayFields, pathwayShape } from './pathwayFields.js'
import { outcomeQuestion } from './pricing/feeText.js'
import { pathwayContext, modulatedRadiation } from './pricing/scopePrompt.js'
import { reconcileBillingNotes } from './billingNotes.js'
import { describeDual, separateVisitOptions } from './priceScenarios.js'
import { consultationTopic } from './consultationTopics.js'
import { budgetScope, evaluationOnly, scoringService, scopeConflict } from './comparisonScope.js'
import {queueDiscovery} from './pricing/discovery.js'
import {courseEvidence,type CourseSpan} from './courseEvidence.js'
import { readiness } from './readiness.js'
import { bindPackage, catalogueExample } from './quoteContext.js'
import { partnerEstimate } from './dentalKnowledge.js'
import {populationReferences} from './pricing/cohorts.js'
import { partnerMatches, prioritize, type PartnerMatch } from '../partners/match.js'
import { splitVisitTreatment } from './pricing/visitTreatment.js'
import { distinctPaths, separateDeclaredAlternative } from './pricing/exclusivePaths.js'
import { ambiguousCharges, reconcilePackageFees } from './includedServices.js'
import { recoverBudget, sectionFields, sectionObject } from './sectionRecovery.js'
import { projectBudget, projectPathway } from './sectionProjection.js'
import { recordRepair } from './medicalLlmProvider.js'
import { alignVisitInclusions, invalidAlternative, separateReviewOption } from './clinicalIntent.js'
import { coreTreatment, visitOption, conflictingProcedures, positiveRequests, assessmentFeeConflict, draftScopeIssues, sectionConflict, checkServiceScope, preTravelOption } from './serviceScope.js'
import { writePatientGuide } from './writePatientGuide.js'
import { repairDescriptions } from './repairDescriptions.js'
import { applyVisitBasis, describeItinerary } from './visitPlanning.js'
import { briefScope, sectionPrompt, type BriefSection } from './briefInstructions.js'
import { alignImplantOptions } from './implantSite.js'
import { selectRequestedVisit } from './requestedVisit.js'
import { selectTests } from './pricing/examScope.js'
import { displayStrings, localizeAdditions } from './reportLocale.js'
import {
  knowledgeFor,
  verifyClinical,
  protectNarrative,
  qualifyComparisons,
} from './clinicalReferences.js'
import { mergeRepair } from './feeReview.js'
import { evidencedProviders } from './pricing/providers.js'
import { beamQuestion, isPlanningForBeam, pricedBeamExample } from './pricing/radiationExample.js'
import { lookupReferences, isProfile, beamReferences } from './pricing/references.js'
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
import { appointmentRates, bindPair, pairRequest, visitSections } from './pricing/consultationPair.js'
import { internationalVisits } from './pricing/internationalVisits.js'
import { appendExpertKnowledge } from '../expert/knowledge.js'
import { reportServices } from './reportServices.js'
import { briefSpecialty,serviceInquiry } from './briefCatalogue.js'
import { hospitalChoice, hospitalFields, hospitalKeys } from './hospitalFields.js'
import { caseIssues, repairConditionalNotes } from './caseConsistency.js'
import { caseFacts, partnerInquiry, type CaseFacts } from './caseFacts.js'
import { generatedReportSchema, type GeneratedReport } from './types.js'

import { budget, world, team, aningSchema } from './aningSchema.js'
import { unassignedDrugAmount } from './pricing/stageBudget.js'
import { total, estimate, finalizeEstimate, normalizeBudgetDraft, restoreBudgetCopy } from './aningBudget.js'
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
  onProgress?:ProgressCallback
  history?: CaseFacts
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
  const topic=context && !context.mismatch && !context.urgent ? knowledgeScope(input) : undefined
  const { request, dual, treatment, reviewOnly, visitScope, assessmentOnly, comparisonScope, preTravel } =
    briefScope(input, disease, topic, context?.mismatch)
  const imrt = !assessmentOnly && modulatedRadiation.test(positiveRequests(request).join(' '))
  const knowledge = knowledgeFor(disease)
  const specialty = context ? briefSpecialty(context.specialty) : undefined
  const oral = context?.specialty==='dental' ? dentalVisit(request) : undefined
  const child = paediatricRequest(p.dateOfBirth, [request,disease].join(' '))
  const travel = child || !context || context.mismatch ? undefined :
    standardLiving(input.locale,withoutGenericRequest([p.chiefComplaint,p.careNeedOther].filter(Boolean).join(' ')))
  const fixedCentres = child ? undefined :
    knowledge.centres?.map(({name,city,service})=>({name,city,service})) ??
    (specialty?.hospitals.length === 1
      ? specialty.hospitals.map(({ name, city, reason }) => ({ name, city, service: oral?.service ?? reason }))
      : undefined)
  const partner = fixedCentres?.length === 1
  const example = !dual && !assessmentOnly && context && partner
    ? catalogueExample(context.specialty,request) : undefined
  const history=context?.history ?? caseFacts([p.chiefComplaint,p.careNeedOther].filter(Boolean).join('\n'))
  const facts = {
    // Pass only current intake context. Prices and clinic details use their
    // own scoped evidence, never numbers from a document search summary.
    context: context && {
      specialty: context.specialty, caseFacts:history,
      medicalEvidence: context.medicalEvidence.filter(v=>v && v!=='暂未形成可用医学事实摘要'),
      uploadStatus: context.uploadStatus, guidance: context.guidance,
      priorities: context.priorities, materials: context.materials,
      urgent: context.urgent, mismatch: context.mismatch,
    },
    // The catalogue amount is bound server-side after the clinical scope
    // is known. No reference amount or prior offer is a model input.
    example:example&&{label:example.label,scope:example.scope},
    // A partner directory is for referrals. Only a matched package supplies a price.
    clinicalContext: knowledge.summary,
    ...(child && {ageGroup:'儿童，仅按明确提供儿童服务的机构和科室匹配，不使用成人收费或成人诊疗案例推断本次费用和安排。'}),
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
    selectedPlan?:z.infer<typeof estimate>,
  ): Promise<z.infer<T>> {
    let centres = fixedCentres
    if (key === 'hospitals' && !child && !centres && pricing && profiles) {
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
    const careScope=selectedPlan&&{
      service:selectedPlan.standard,includes:selectedPlan.standardNote,items:selectedPlan.medical.map(line=>line.item),
      ...(!selectedPlan.singlePlan&&selectedPlan.alternativeCny?{otherOption:selectedPlan.alternative}:{}),
    }
    const count = centres?.length ?? 3
    // When repairing shape or scope, keep valid prices in the local draft.
    // Only the field names and the non-monetary context go back on the wire.
    const withoutAmounts=(value:unknown,field=''):unknown=>{
      if(/^(?:cny|usd|amount|total|alternativeCny|estimatedCost|price|fee)$/i.test(field))return null
      if(Array.isArray(value))return value.map(x=>withoutAmounts(x))
      if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,withoutAmounts(v,k)]))
      return value
    }
    const repairable =
      key === 'budget' ? estimate.shape : team.shape
    function budgetShape(fields?: string[]) {
      // Array slots describe the two amounts without seeding an example price.
      const range = ['下限数字', '上限数字']
      const full = {
        disease:'仅写当前病名、症状或就诊目的，保留疑似、复发、部位等限定。分级和分期要分清。不要写病史经过、结果清单或患者提问',
        standard: treatment ? '实际治疗的简短名称和计费阶段。条件与除外项另写在说明中' : '本次主要服务的简称，和medical中的服务类别一致。需要第二意见时明确写出第二意见',
        alternative: dual ? '仅门诊评估与已有资料复核' : assessmentOnly ? '同一评估阶段可选的另一种咨询方式。未确定加做的检查只写条件' : '与原病灶和当前分期相符的另一选择，或一次专科初诊',
        planComparison:'一句话说清两项实际服务的做法或就诊安排有何不同。适用条件和收费范围分别写入各自的说明。', standardDescription:'只写临床适用条件，不写报价或包含项目', alternativeDescription:'只写备选的临床适用条件',
        standardNote:'与所有计价明细一致的包含项与除外项，不能只按手术或单个项目描述整个预算', alternativeNote:'另一种选择包含哪些服务，哪些条件会改变开支',
        alternativeBasis: 'independent 独立价格（含仅评估）或 basePlus 在本次方案上加一项升级差价或 variable 按需检查组合',
        alternativeCny:range, course:'预算覆盖的临床阶段',
        ...(imrt ? {imrtSessions:'只按本次明确的调强放疗预算假设填次数，不能从限价推算，无依据填null'} : {}),
        medical:[{item:treatment ? '本阶段核心治疗或整包，独立备选只填alternativeCny' : '独立收费项目',cny:range,billing:'separate 独立计费或 bundlable 可能打包或 historical 仅历史单价',note:'说明服务量和变动原因。有明确出处时另传facility机构全名、channel接诊渠道。若单价计费，另传unitCny数字对、quantity正整数及unit（日day、晚night、次session、周期cycle、月month、眼eye、牙tooth、侧side、颌arch、关节joint、剂dose）。整项不传单价和数量字段'}],
        extras:[{item:'本阶段可能需要且未含的独立收费项目。无适用项目时整个数组填[]',cny:null,billing:'conditional 按需或 upgrade 唯一升级差价或 replacement 整项替换',note:'何时另付费，保留原项目的范围和计费单位'}],
        ...(travel ? {} : {living:['住宿每晚','市内交通每天','餐饮每天','签证和旅行保险单次'].map(item=>({item,cny:range,note:'旅行开支的计价单位和影响因素，不涉及医疗保障'}))}),
        costAdvice:'本次哪项服务在什么条件下会改变费用',reminders:['估算范围','波动因素','不含项目'],
        ...(writerOpening ? {} : {message:'本次评估目标，限一句话',next:'现阶段可以就哪项选择继续咨询',uncertainty:'哪个条件会改变选择，如何弄清'}),
      }
      return Object.fromEntries(Object.entries(full).filter(([k]) =>
        (!fields||fields.includes(k))&&(!preTravel||(!k.startsWith('alternative')&&k!=='planComparison'))))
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
        maxTokens: patch && patch.fields.length<=3 ? 2600 : key === 'pathway' ? 5000 : 14000,
        timeoutMs:60000,
        stream: false,
        responseFormat: !patch && attempt % 2 && key !== 'budget' ? '' : 'json_object',
        maxAttempts: 2,
        expertKnowledgeModules:
          patch||key==='budget' ? [] : key === 'pathway' ? ['assessment','itinerary'] : key === 'hospitals'
            ? ['hospitals', 'itinerary']
            : ['assessment', 'cost'],
        messages: [
          {
            role: 'system',
            content: sectionPrompt({
              key, locale:input.locale, urgent:!!context?.urgent, fields:repair?.fields, treatment, assessmentOnly, dual, preTravel, knownLiving:!!travel,
              count, fixedCentres:!!centres, example:!!example, correction,
            }),
          },
          {
            role: 'user',
            content: JSON.stringify(
              patch
                ? {
                    locale: input.locale, disease, complaint:p.chiefComplaint, other:p.careNeedOther,
                    need:p.careNeed, expected:p.expectedTreatmentTime, generalQuestion:facts.generalQuestion,
                    context: facts.context, comparisonScope, careScope, outputKeys: {root:patch.fields},
                    requiredPathway:pathwayShape(patch.fields),
                    correctionContext:{fields:patch.fields,
                      timeline:team.shape.timeline.safeParse(patch.original.timeline).data},
                  }
                : {
                      ...facts,
                      careScope,
                      billingUnits:key==='budget' ? pathwayContext(request,assessmentOnly,dual,treatment) : undefined,
                      requiredShape: key === 'budget' ? budgetShape(repair?.fields) : undefined,
                      correctionContext: repair
                        ? {
                            fields: repair.fields,
                            standard: repair.original.standard,
                            ...(key === 'budget'
                              ? { course:repair.original.course, alternative:repair.original.alternative,
                                  standardNote:repair.original.standardNote, alternativeNote:repair.original.alternativeNote,
                                  medical:withoutAmounts(repair.original.medical),
                                  extras:repair.fields.includes('medical') && !repair.fields.includes('extras')
                                    ? undefined : withoutAmounts(repair.original.extras) }
                              : { timeline:repair.original.timeline }),
                            previous: Object.fromEntries(
                              repair.fields.map((k) => [k, key==='budget'?withoutAmounts(repair!.original[k],k):repair!.original[k]]),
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
                              root: ['hospitals'],
                              hospitalFields: hospitalKeys,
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
      if(attempt)recordRepair(key,repair?.fields)
      let content = !attempt && unit?.prior!==undefined ? JSON.stringify(unit.prior) :
        await requestMedicalChatCompletion(options).catch((err: unknown) => {
        if (err instanceof Error && err.message === 'Incomplete medical response') return null
        throw err
      })
      let parsed=sectionObject(content)
      if(key==='budget' && attempt===0 && Date.now()-started<60000 && !parsed) {
        recordRepair('budget')
        const source=JSON.parse(options.messages[1].content as string)
        content=await recoverBudget(source.requiredShape,{},async(shape,known)=>{
          if(Date.now()-started>100000)return
          const fields=Object.keys(shape)
          return requestMedicalChatCompletion({
            ...options,maxTokens:6500,maxAttempts:1,
            messages:[
              {role:'system',content:sectionPrompt({key,locale:input.locale,urgent:!!context?.urgent,fields,treatment,assessmentOnly,dual,preTravel,
                count,fixedCentres:!!centres,example:!!example,knownLiving:!!travel,
                correction:'仅返回本组要求的字段。已知内容用于保持前提一致，不能重复、改写或另立计价单位。'})},
              {role:'user',content:JSON.stringify({...source,requiredShape:shape,correctionContext:{...withoutAmounts(known) as object,fields}})},
            ]
          }).catch((err:unknown)=>{
            if(err instanceof Error && err.message==='Incomplete medical response')return null
            throw err
          })
        }) ?? null
        parsed=sectionObject(content)
      }
      if (process.env.ANING_QA === '1')
        console.log(key, 'ms', Date.now() - started, 'chars', content?.length)
      // When a narrow patch is repeatedly interrupted, give the local
      // projection the previously parsed fields. It cannot supply prices,
      // hospital identities or case facts. A full invalid response is never
      // a substitute for an empty patch to a known draft.
      if(repair&&attempt>=2&&!parsed&&(!content||content.trim().length<3))parsed={}
      if (!parsed&&(!content || content.trim().length < 3)) {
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
        const cleaned = (content||'').trim().replace(/^```(?:json)?\s*|\s*```$/gi, '')
        let json = parsed
        if (!json) {
          // Never guess a lost digit, range boundary or currency on damaged JSON.
          if (key === 'budget') throw Error('Invalid price JSON')
          json = JSON.parse(jsonrepair(cleaned))
        }
        const shape = key === 'budget' ? budgetShape(repair?.fields) :
          key === 'pathway' ? pathwayShape(repair?.fields) : {}
        json = key==='hospitals'&&selectedPlan ? hospitalFields(json,input.locale,selectedPlan,centres) :
          sectionFields(json,shape,[key,key==='budget'?'requiredShape':'requiredPathway','data','result'])
        if (key==='pathway') {
          // The "if available" list is projected from preparation cards.
          // Only extra structured record/purpose pairs can extend that list.
          if(!repair?.fields.includes('optional'))delete json.optional
          json=pathwayFields(json,repair?.fields) as Record<string,unknown>
        }
        const candidate = repair ? mergeRepair(repair.original, repair.fields, json, repairable) : json
        if(key==='pathway'&&selectedPlan&&!context?.urgent&&!context?.mismatch&&(input.locale==='zh'||input.locale==='en'))
          projectPathway(candidate,selectedPlan,input.locale,request,!!repair&&attempt>=2)
        // The intake has no confirmed calendar. Discard guessed trips, totals and provenance.
        if (key === 'budget' && candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
          if (travel) candidate.living = structuredClone(travel)
          if(preTravel&&(input.locale==='zh'||input.locale==='en'))Object.assign(candidate,preTravelOption(input.locale))
          normalizeBudgetDraft(candidate,repair?.fields,input.locale,!!repair&&attempt>=2)
          if(input.locale==='zh'||input.locale==='en')projectBudget(candidate,input.locale,dual,!!repair&&attempt>=2)
          restoreBudgetCopy(candidate, history, input.locale)
          if(topic) candidate.disease=topic.label
          if (writerOpening) {
            // The guide owns the lead and follow-up. A fee request should
            // not re-decide the care sequence or the consultation offer.
            candidate.message = candidate.standard
            candidate.next = candidate.standard
            candidate.uncertainty = candidate.costAdvice
          }
          if (!imrt) delete candidate.imrtSessions
          resetDraftTiming(candidate,input.locale)
        }
        if (key === 'budget' && candidate && typeof candidate==='object' && !repair) {
          try {
            await repairDescriptions(candidate,input.locale)
          } catch (error) {
            // A rejected text-only patch leaves all fields for normal schema repair.
            if (!(error instanceof SyntaxError || error instanceof z.ZodError ||
              (error instanceof Error && /Incomplete medical response|timeout/.test(error.message)))) throw error
          }
        }
        const result = schema.superRefine((obj,ctx)=>{
          if(!obj || typeof obj!=='object')return
          // Reject an incompatible operation and all its associated text and
          // prices as a unit. Validate the replacement and the primary bill
          // against the intake before requesting any other edits.
          if (key === 'budget') {
            separateReviewOption(obj, request, input.locale)
            alignVisitInclusions(obj, input.locale)
            if (repair?.fields.includes('extras'))
              repairConditionalNotes(obj.extras, history, input.locale)
          }
          for (const {field,reason} of caseIssues(obj,history)) {
            ctx.addIssue({code:'custom',path:[field],message:reason+'与自述冲突，按原始病史校正，未证实的结论不能写成既定事实。'})
          }
          if(!topic)return
          for(const [field,value] of Object.entries(obj)){
            if(unsupportedCaseClaim(topic,value))
              ctx.addIssue({code:'custom',path:[field],message:generalQuestionRule})
          }
        }).safeParse(candidate)
        if (
          (attempt < 2 || (attempt === 2 && Date.now() - started < 45000)) &&
          !result.success &&
          json &&
          typeof json === 'object' &&
          !Array.isArray(json)
        ) {
          const issues=result.error.issues
          const fields = Array.from(new Set(issues.map((x) => String(x.path[0]))))
          if (
            fields.length > 0 &&
            fields.every((k) => Object.hasOwn(repairable, k)) &&
            (repair ||
              Object.keys(json).some((k) => !fields.includes(k) && Object.hasOwn(repairable, k)))
          ) {
            const repeatedClinicalClaim = !!repair && issues.some(e =>
              e.code === 'custom' && e.message.includes('与自述冲突')) && fields.every(field =>
              repair!.fields.includes(field) && Object.hasOwn(json, field) &&
              JSON.stringify(repair!.original[field]) === JSON.stringify(json[field]))
            if (attempt === 2 && !repeatedClinicalClaim) retryIncompletePatch = true
            repair = {
              original: repair
                ? mergeRepair(repair.original, repair.fields, json, repairable)
                : json,
              fields,
            }
            correction =
              '仅返回列出的键，不覆盖其他字段。修正 ' +
              issues.slice(0, 8).map(e => {
                const field=e.path.join('.')
                if (key==='budget' && e.path.some(k=>k==='cny'||k==='alternativeCny'))
                  return field+' 只能填由两个人民币数字组成的数组，未知填null。禁止把数组或数字包成字符串。'
                return field+' '+e.code
              }).join(', ') + '。' +
              issues.filter(e => e.code==='custom').map(e => e.message).join(' ')
            if (repeatedClinicalClaim)
              correction += '上次原样返回，问题仍在。请逐项核对原始病史。适用前提用假设表达，不得当作患者经历。保留所有已核实项目和费用。'
            continue
          }
        }
        if (result.success) {
          if(key==='budget'){
            alignImplantOptions(result.data,request)
            reconcilePackageFees(result.data,input.locale)
            separateDeclaredAlternative(result.data)
            if(!context?.mismatch&&!context?.urgent&&!example&&!dual&&!input.uploadedFiles.length&&!input.parsedFiles.length&&
               (input.locale==='zh'||input.locale==='en'))selectTests(result.data,input.locale,request)
            if(reviewOnly && !context?.mismatch && !context?.urgent && !example && (input.locale==='zh'||input.locale==='en'))
              selectRequestedVisit(result.data,input.locale,request,p.careNeed)
            if(treatment && !example && !context?.mismatch && !context?.urgent)
              splitVisitTreatment(result.data,input.locale,request)
          }
          const separateBeamEstimate=key==='budget' && !!context && !context.mismatch && !context.urgent &&
            treatment && !dual && (input.locale==='zh'||input.locale==='en') &&
            isPlanningForBeam(result.data) && beamQuestion(request,p.dateOfBirth) &&
            pricedBeamExample(request,await beamReferences(),p.dateOfBirth)
          const conflict = key==='budget' && oral?.specific && implantTopic(
              [result.data.standard,result.data.alternative,...result.data.medical.map((m:{item:string})=>m.item)].join(' '))
            ? '用户问的是患牙本身和保牙，种植修复不能列为本次方案、备选或收费明细。分清初诊检查和可能的后续治疗。'
            : example && key==='budget' && !partnerEstimate(result.data.standard)
            ? '选定计价单位与example不一致，只能按单颌All-on-6即刻负重这一参考套餐列一项，不能推断个人适用。'
            : sectionConflict(key, result.data, request,separateBeamEstimate)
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
          if (invalidAlternative(result.data.alternative, request)) {
            repair = { original: result.data, fields: ['alternative','alternativeDescription','alternativeNote',
              'alternativeCny','alternativeBasis','planComparison'] }
            correction = '备选与分期或手术前提矛盾。仅重写备选相关字段。没有适用的第二种治疗时改为专科复核，不能将原治疗金额移给复核。'
            continue
          }
          if (scopeConflict(visitScope, result.data)) {
            repair = undefined
            retryDraft = true
            correction = '未通过范围核对。按comparisonScope修正两个选择与明细。'
            continue
          }
          if(example) bindPackage(result.data,example,input.locale)
          separateVisitOptions(result.data,input.locale)
          if (attempt<2 && incompatibleEstimate(result.data)) {
            const fields=unsupportedRange(result.data).alternative
              ? ['alternativeCny','alternativeNote'] : ['medical','standardNote','reminders']
            repair = { original: result.data, fields }
            correction = '核对上下限是否同院、同渠道、同规格和同数量。去掉医保报销、赠药、押金、采购价和拼价。单价需有实际数量或本阶段整项金额，不乘旅行天数。只修正冲突项，保留其余价格，不能只换措辞。无依据的金额填null。'
            continue
          }
          if ((input.locale === 'zh' || input.locale === 'en') &&
              result.data.medical.some((row: z.infer<typeof estimate>['medical'][number]) => row.cny) &&
              result.data.medical.every((row: z.infer<typeof estimate>['medical'][number]) => !row.cny || unassignedDrugAmount(row, result.data))) {
            repair = { original: result.data, fields: ['medical','standardNote'] }
            correction = '请注明本次估算的用药量或周期数。每周期单价不能当成全疗程，未确定疗程时只按一次或一个周期说明。保留其他服务的包含范围。'
            continue
          }
          const initialConflict = assessmentFeeConflict(result.data)
          if (initialConflict) {
            repair = { original: result.data, fields: ['medical','standardNote','extras','costAdvice'] }
            correction = initialConflict+'仅修正correctionContext.fields。保留独立收费项目已有金额，不新增价格。'
            continue
          }
          if(distinctPaths(result.data)){
            repair={original:result.data,fields:['medical','standard','standardDescription','standardNote','alternative','alternativeDescription','alternativeNote','alternativeCny','planComparison']}
            correction='把互斥路径拆成两个独立的选择。medical只保留本次主方案的明细，第二种选择的包含范围和整项金额独立填写。需确认的支持治疗写明适用条件。术后等前后阶段按实际方案处理。'
            continue
          }
          if(ambiguousCharges(result.data.medical,input.locale)){
            repair={original:result.data,fields:['medical','standardNote']}
            correction='收费项目重复或两个套餐相互包含。只保留一个不重叠的本次自费组合，不同次数或阶段要写在名称中。不能确认的金额用null，保留无关项目和金额。'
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
            (centres && hs.length !== count) ||
            new Set(hs.map((h) => h.name.trim())).size !== hs.length ||
            centres?.some((c) => !hs.some((h) => h.name === c.name && h.city === c.city))
          ) {
            repair = undefined
            correction = `按候选原名和城市输出${count}家不同机构。`
            continue
          }
        }
        if (result.success) {
          if (process.env.ANING_QA === '1') console.log(key, 'ok', attempt + 1)
          unit?.accept(result.data)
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
  const request=[input.basicInfo.chiefComplaint,input.basicInfo.careNeedOther].filter(Boolean).join(' ')
  const scope=briefScope(input,disease)
  const unbound=!input.uploadedFiles.length&&!input.parsedFiles.length&&input.basicInfo.visitPurpose!=='premium_checkup'
  const course=unbound?await publishedCourse(request,input.locale,input.basicInfo.dateOfBirth):undefined
  const known=!course&&unbound ? knownRecordsVisit(request,input.locale,input.basicInfo.dateOfBirth)??
    (scope.treatment&&!scope.dual&&!scope.assessmentOnly?
      knownBudget(request,input.locale,input.basicInfo.dateOfBirth):undefined) : undefined
  const [prices, raw] = await Promise.all([
    pricing,
    course?.budget??known?.budget??sections(input, disease, undefined, undefined, pricing)('budget', estimate),
  ])
  if(course)bindCourseEvidence(prices,course.courseReference)
  if(known)bindEpisode(prices,known.episode)
  auditComponents(raw, prices, input.locale)
  const b = finalizeEstimate(raw, input.locale, prices, [input.basicInfo.chiefComplaint,input.basicInfo.careNeedOther].filter(Boolean).join(' '))
  if(unbound&&!known&&(input.locale==='zh'||input.locale==='en'))
    await completeTreatmentPlanning(b,input.locale,request,prices,scope.treatment,scoringService(b).assessment,input.basicInfo.dateOfBirth)
  return Object.assign(b,readiness(input,prices,false,Date.now(),{standard:scoringService(b).standard,spans:await courseEvidence(prices,disease,b.standard)}))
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
  const visitIntent = [disease,serviceInquiry(topic?.topic ?? consultationTopic(complaint))].join(' ').trim()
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
  const history = context.history ?? caseFacts(complaint)
  const unconfirmed = !history.reported.length &&
    (history.familyOnly.length > 0 || history.suspected.length > 0 || history.denied.some(k =>
      k !== 'diabetes' && k !== 'hypertension' && k !== 'metastases'))
  const partners = partnerMatches(disease, partnerInquiry(complaint),
    context.mismatch || context.urgent || context.specialty === 'dental' || history.conflictingHistory || unconfirmed ||
    paediatricRequest(input.basicInfo.dateOfBirth, intent))
  await context.onProgress?.('planning')
  const part = sections(input, disease, context, profiles, pricing, partners)
  // Use a whole matching service with its provider. A standalone visit
  // cannot price a treatment, or a single product the entire episode.
  const candidate=!context.mismatch&&!context.urgent&&!history.conflictingHistory ? pairRequest(input) : undefined
  const fromDirectory=async()=>{
    if(!context.mismatch&&!context.urgent&&!history.conflictingHistory&&!input.uploadedFiles.length&&
       !input.parsedFiles.length&&input.basicInfo.visitPurpose!=='premium_checkup'){
      const course=await publishedCourse(complaint,input.locale,input.basicInfo.dateOfBirth)
      if(course&&!(await partners).length){
        recordSourceUse('budget')
        recordSourceUse('hospitals')
        return course
      }
      // The platform's self-pay guide covers only the bill. Match the
      // treating team independently, never attribute this price to them.
      const guide=(!candidate&&knownRecordsVisit(complaint,input.locale,input.basicInfo.dateOfBirth))||
        serviceBudget(complaint,input.locale,input.basicInfo.dateOfBirth)
      if(guide&&!(await partners).length){
        recordSourceUse('budget')
        return guide
      }
      const scope=briefScope(input,disease,topic)
      if(scope.treatment&&!scope.assessmentOnly&&!scope.dual&&!(await partners).length){
        const match=knownBudget(complaint,input.locale,input.basicInfo.dateOfBirth)
        if(match){
          recordSourceUse('budget')
          return match
        }
      }
    }
    if(input.basicInfo.visitPurpose==='premium_checkup' && !context.mismatch && !context.urgent &&
      patientLanguage(input.locale) && !(await partners).length){
      const packages=screeningSections(input,input.locale,(await profiles).references)
      if(packages){
        recordSourceUse('budget')
        recordSourceUse('hospitals')
        return packages
      }
    }
    if(!candidate || (!candidate.discussion && context.specialty!=='other' && !internationalVisits[candidate.listing].match(disease)) ||
       (await partners).length)return
    const pair=appointmentRates(candidate.listing,(await profiles).references)
    if(!pair)return
    const pieces=visitSections(pair,candidate.topic.label,candidate.topic.language,candidate.discussion)
    recordSourceUse('budget')
    recordSourceUse('hospitals')
    return {...pieces,pair}
  }
  const sourced=fromDirectory()
  const draft=sourced.then(x=>x?.budget ?? part('budget',estimate))
  const budgetTask = Promise.all([pricing, draft]).then(
    async ([initial, original]) => {
      // A directory match by diagnosis is not a hospital quote. A
      // requested site or a service that names one remains bound to it.
      const episode=patientLanguage(input.locale) && !context.urgent && !context.mismatch &&
        !(await sourced) && !input.uploadedFiles.length && !input.parsedFiles.length &&
        !initial.budgetBasis?.source && !initial.consultationPair && !initial.visitExample &&
        !initial.screeningExample &&
        !(await partners).some(({hospital})=>[complaint,original.standard,original.standardNote,
          ...original.medical.map(m=>m.item+' '+m.note)].some(text=>text.includes(hospital.name)))
        ? useSelfPayEpisode(original,input.locale,complaint,input.basicInfo.dateOfBirth) : undefined
      if(episode)recordSourceUse('budget')
      // A generic intake may only identify the procedure once the budget
      // is structured. Match locally again before reviewing the actual rows.
      const {assessment:consultation,standard:service}=scoringService(original)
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
        lookupReferences(consultation ? [referenceIntent, service].join(' ') : [plan, disease, original.standard].join(' '),
          input.selectedRegions, referenceIntent, service, disease || intent),
      ])
      const evidence:Evidence = { ...prices, references: refs.references, flags: [...prices.flags, ...refs.flags] }
      const source=await sourced
      if(source&&'courseReference'in source)bindCourseEvidence(evidence,source.courseReference)
      if(source&&'guideSource'in source)bindGuide(evidence,source.guideSource)
      if(source&&'episode'in source)bindEpisode(evidence,source.episode)
      if(episode)bindEpisode(evidence,episode)
      const spans = context.mismatch || consultation
        ? [] : await courseEvidence(evidence, disease, original.standard)
      if (process.env.ANING_QA === '1') console.log('reviewed ms', Date.now() - started)
      return {raw: original, prices: evidence, spans}
    },
  )
  const hospitalsTask=async()=>{
    const source=await sourced
    if(source&&'sites'in source)return source.sites
    // Urgent cases retain the immediate-care alert. Any later enquiry in
    // China still has to use the same verified procedure and department.
    const {raw,prices}=await budgetTask
    if(!context.mismatch){
      const sites=institutionalTeams(disease,raw,input.locale,complaint,prices,await partners,input.basicInfo.dateOfBirth)
      if(sites){recordSourceUse('hospitals');return sites}
    }
    const {hospitals}=await part('hospitals',team.pick({hospitals:true}),raw)
    return {hospitals,selection:hospitalChoice(hospitals,input.locale)}
  }
  // The care pathway, including a partial repair, must describe the
  // selected service. Prices, diagnostic assertions and scheduling remain
  // owned by their respective sources. No amounts or invented bookings.
  const pathwayTask=budgetTask.then(({raw})=>part('pathway',team.omit({hospitals:true,selection:true}),raw))
  const [{ raw, prices, spans }, h, path] = await Promise.all([
    budgetTask,
    hospitalsTask(),
    pathwayTask,
  ])
  if (scopeConflict(briefScope(input, disease, topic, context.mismatch).visitScope, raw))
    throw Error('Reviewed fees outside requested scope')
  if(!patientLanguage(input.locale))throw Error('UNSUPPORTED_REPORT_LANGUAGE')
  const w=marketPlan(raw,input.selectedRegions,input.locale)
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
  if(!context.mismatch&&!context.urgent&&!history.conflictingHistory&&!(await partners).length&&
    !input.uploadedFiles.length&&!input.parsedFiles.length&&(input.locale==='zh'||input.locale==='en'))
    await completeTreatmentPlanning(details,input.locale,request,prices,briefScope(input,disease,topic).treatment,scoringService(details).assessment,input.basicInfo.dateOfBirth)
  const basis=details.scoreBasis
  if(basis?.version===5 && !context.mismatch && basis.audit?.scope==='treatment' && basis.audit.gaps.length)
    void queueDiscovery(details.standard).catch(()=>console.warn('Literature discovery unavailable'))

  await context.onProgress?.('writing')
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
  if(localized.aning.pricing)reviewEstimate(localized.aning.budget,localized.aning.pricing,undefined,{request,locale:input.locale,birth:input.basicInfo.dateOfBirth})
  const previewPeople = (await partners).flatMap(m => {
    const hospitalIndex = h.hospitals.findIndex(row => row.name === m.hospital.name && row.city === m.hospital.city)
    return hospitalIndex < 0 ? [] : [{person:m.personId, hospitalIndex}]
  }).slice(0,3)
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
    standard: scoringService(b).standard,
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
