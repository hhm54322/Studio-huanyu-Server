import { budgetScope, intakeScope } from './comparisonScope.js'
import { consultationTopic } from './consultationTopics.js'
import { separateVisitAndTreatment, treatmentBudgetRequested } from './serviceScope.js'
import { hasOtherSite } from './pricing/providerSheet.js'
import { internationalVisits } from './pricing/internationalVisits.js'
import { namedClinicExample } from './pricing/initialConsultation.js'
import { routineVisitCopy, visitAmount } from './pricing/officeVisit.js'
import { patientCopy, triageOnly, type PatientLanguage } from './patientContext.js'
import type { GeneratedReport } from './types.js'
import type { ArchiveIntake } from './archiveReadiness.js'
import type { Evidence } from './pricing/catalog.js'
import type { ReportSubmissionInput } from '../validators/reportSubmission.js'
import { clearUnsupportedOffer, outsideService } from './patientComparison.js'
import { recoverPurpose } from './clinicalPurpose.js'

type Listing=keyof typeof internationalVisits
const namedService=/指定|方案对比|分别|全程|第二(?:诊疗)?意见|会诊|复诊|复杂|治疗预算|疗程|手术|切除|放疗|化疗|免疫治疗|质子|种植|置换|仅体检|只体检|异地|国际(?:部|门诊|医疗)|专家门诊|特需|私立|住院|医保|转诊|second opinion|biopsy|MDT|surgery|resection|radiotherapy|lobectomy|chemotherapy|implant|proton|international clinic|insurance|follow[- ]?up|terapi|pembedahan|operasi|asuransi|insurans|segunda opinião|cirurgia|seguro|tratamento completo|pendapat kedua|opini kedua|pemeriksaan kesehatan/i
const specificallyReview=/来华(?:初步)?评估|仅(?:咨询|评估|门诊)|只(?:想|希望|需|要)(?:做|问|了解)?(?:门诊|初诊|评估)|初诊安排|arrange (?:an? )?(?:initial )?evaluation|assessment only|consultation only|first consultation only|apenas (?:a )?(?:consulta|avaliação)|hanya (?:untuk )?(?:konsultasi|evaluasi|penilaian)|(?:konsultasi|penilaian) sahaja/i
// Apply the same intake decision to an archive when the request was limited
// to evaluation and an old estimate chose a treatment without the patient's
// instruction. Do not reinterpret a named procedure, facility, second opinion,
// package, diagnosis-specific work-up, separate treatment budget or triage.
export function assessmentRequest(raw:unknown,input?:ArchiveIntake) {
  const r=raw as GeneratedReport|undefined
  const b=r?.aning?.budget
  if(!b?.standard || !b.medical?.length || triageOnly(b) ||
     budgetScope(b)!=='treatment' || b.scoreBasis?.version===4)return
  const q=[input?.chiefComplaint||r?.need,input?.careNeedOther].filter(Boolean).join(' ').trim()
  if(!q || namedService.test(q) || hasOtherSite(q) || separateVisitAndTreatment(q) ||
     treatmentBudgetRequested(q) || input?.visitPurpose==='premium_checkup')return
  const request=consultationTopic(q)
  const scope=intakeScope(b.disease||'',{basicInfo:{chiefComplaint:q,careNeedOther:'',visitPurpose:input?.visitPurpose||'other'},
    uploadedFiles:[],parsedFiles:[]} as unknown as ReportSubmissionInput)
  if(!scope?.evaluation && !specificallyReview.test(q))return
  const topic=/肺癌|肺腺癌|肺恶性|lung (?:cancer|carcinoma)|NSCLC|kan[ks]er paru|câncer de pulmão/i.test(request)?'肺癌':request
  const options=(Object.keys(internationalVisits) as Listing[]).filter(id=>internationalVisits[id].match(topic))
  return {listing:options.length===1 ? options[0] : undefined}
}

export function restoreAssessment(report:GeneratedReport,lang:PatientLanguage,extra:NonNullable<Evidence['references']>,input?:ArchiveIntake){
  const intent=assessmentRequest(report,input)
  if(!intent)return
  const tx=patientCopy(lang)
  const a=report.aning,b=a.budget
  const page=intent.listing && namedClinicExample(intent.listing,extra,lang)
  const ordinary=routineVisitCopy(lang)
  const source=visitAmount(a.pricing)
  const maximum=source?.items[0].amount
  b.standard=tx('北京公立三级医院普通门诊初诊','First general outpatient consultation in Beijing','Primeira consulta ambulatorial comum em Pequim',
    'Konsultasi rawat jalan umum pertama di Beijing','Konsultasi pesakit luar biasa pertama di Beijing')
  const contact=tx('先向门诊确认能否以自费身份预约普通号。','Check if the clinic accepts a general self-pay booking.',
    'Pergunte se o ambulatório aceita agendamento comum com pagamento particular.',
    'Pastikan klinik menerima pendaftaran umum dengan biaya sendiri.',
    'Semak sama ada klinik menerima tempahan biasa dengan bayaran sendiri.')
  b.standardNote=maximum?ordinary.only:contact
  b.standardDescription=contact
  const available=tx('北京协和医院国际门诊初诊','Peking Union Medical College Hospital international consultation',
    'Primeira consulta internacional do Peking Union Medical College Hospital',
    'Konsultasi internasional awal di Peking Union Medical College Hospital',
    'Konsultasi antarabangsa pertama di Peking Union Medical College Hospital')
  const area=tx('肿瘤内科','Medical oncology','Oncologia clínica','Onkologi medik','Onkologi perubatan')
  b.alternative=page ? available+(page.department?' · '+area:'') :
    tx('国际门诊初诊','International clinic visit','Consulta em clínica internacional','Konsultasi di klinik internasional','Konsultasi di klinik antarabangsa')
  b.alternativeNote=page?.note || tx('询问一次国际门诊问诊费及语言服务收费，不含检查和治疗。',
    'Ask for the consultation and interpreter fees separately. Tests and treatment are extra.',
    'Pergunte separadamente pelos valores da consulta e da interpretação. Exames e tratamento são cobrados à parte.',
    'Tanyakan biaya konsultasi dan juru bahasa secara terpisah. Tes dan pengobatan dihitung terpisah.',
    'Tanya caj konsultasi dan jurubahasa secara berasingan. Ujian dan rawatan dicaj berasingan.')
  b.alternativeCny=page?.cny??null
  b.alternativeBasis='independent'
  delete b.alternativeDescription
  delete b.imrtSessions
  b.medical=[{item:ordinary.visit,chartLabel:ordinary.visit,note:maximum?ordinary.fee:contact,cny:maximum?[maximum,maximum]:null,billing:'separate'}]
  b.planComparison=tx('普通门诊和国际门诊是两种预约渠道，选择其一。','Choose either a general or an international outpatient visit.','Escolha uma das duas modalidades de consulta.','Pilih salah satu jenis konsultasi.','Pilih salah satu jenis konsultasi.')
  b.costAdvice=ordinary.check
  // Retired treatment charges remain in the signed source. They cannot
  // become optional charges of an unrelated initial consultation.
  b.extras=[]
  b.patientReminders=b.reminders=[b.standardNote,b.planComparison,ordinary.check]
  if (a.pricing) {
    delete a.pricing.budgetBasis
    delete a.pricing.optionalPrices
    delete a.pricing.scenarios
    delete a.pricing.studySamples
    if(source) a.pricing.budgetBasis={kind:'posted',source:source.id,checkedAt:source.checkedAt,digest:source.digest}
    if(page && intent.listing)
      a.pricing.references=[...(a.pricing.references||[]).filter(r=>r.id!==intent.listing),...extra.filter(r=>r.id===intent.listing)]
  }
  {
    // Changing the priced episode does not erase the person's reason for
    // travelling. Keep a genuine question for the first visit, never an old
    // assumption about treatment, charges, a completed test or a booking.
    const promise=/可提供|可完成|能安排|已确定|已做|已上传|保证|报价|费用|预算|自费|疗程|治疗后|手术后|回国|出院|治疗期间|\b(?:can (?:provide|offer|arrange)|after (?:treatment|surgery)|price|payment|budget|costs?|inpatient|is confirmed|confirmed diagnosis|preço|custos?|biaya|harga|bayaran|kos|caj)\b/i
    const clinical=/是否|如何判断|需不需要|能否|哪种|区别|鉴别|whether|which|what would|apakah|adakah|sama ada|para saber se|para decidir se/i
    b.message=recoverPurpose(b,lang,line=>promise.test(line)||!clinical.test(line))||''
    b.next=''
    b.uncertainty=''
    delete b.guide
    const t=a.team
    for(const key of ['advancedQuestion','advancedAnswer','upgrade','duration'] as const)t[key]=''
    if(!/(?:专科|评估|门诊|初诊|consult|specialist|avaliação|penilaian|evaluasi|klinik)/i.test(t.selection) ||
      promise.test(t.selection)||/术式|切除|疗程|手术|放化疗|术后|住院|有能力|最早|最短|擅长|earliest|fastest|surgery|inpatient|treatment|operasi|cirurgia|pembedahan|strongest|MDT/i.test(t.selection))t.selection=''
    a.world.interpretation=[]
    for(const key of ['quoteNote','costFactors','requiredRecords','requiredTests','upgradeIntro','teamOverview'] as const)delete t[key]
    for(const item of t.timeline)item.title=item.description=''
    for(const row of t.hospitals)row.tech=row.reason=row.fit=row.choiceSummary=row.highlight=row.fee=''
    for(const row of t.roles)row.title=row.description=''
    for(const label of ['teamCaption','rolesHeading','coordination'] as const)delete t[label]
    delete t.requiredTests
  }
  for(const [i,row] of a.world.routes.entries()){
    clearUnsupportedOffer(row)
    row.method=i%2?b.alternative:b.standard
    if(i>=2)row.method=outsideService(row.method,true,i%2===1,lang)
  }
  return true
}
