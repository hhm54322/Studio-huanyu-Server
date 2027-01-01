import type { PartnerMatch } from '../partners/match.js'
import { departments } from './pricing/consultationPair.js'
import {
  consultationDepartments,
  internationalVisits,
  isVisitListing,
} from './pricing/internationalVisits.js'
import { applicableClinic } from './pricing/references.js'
import { oralCancer, paediatricRequest } from './pricing/serviceTopics.js'
import { consultationFocus } from './knowledgeScope.js'
import { consultationTopic } from './consultationTopics.js'
import { team } from './aningSchema.js'
import { knowledgeFor } from './clinicalReferences.js'
import { clinicalSite } from './clinicalNames.js'
import { specialtyQuestion, specialtySubject, lungSurgicalVisit } from './clinicalIntent.js'
import { clinicalDetails, surgicalQuestion } from './clinicalDetails.js'
import { budgetScope } from './comparisonScope.js'
import { phaseCopy, treatmentStage } from './patientContext.js'
import { specifiesSite } from './archiveStage.js'
import type { Evidence } from './pricing/catalog.js'
import { departmental } from './pricing/departmentProfiles.js'
import { publishedGuides } from './pricing/clinicPublication.js'
import { clinicalServices } from './pricing/serviceEvidence.js'
import { directoryClinics } from './pricing/teamEvidence.js'
import { implantTopic } from './dentalVisit.js'
import type { z } from 'zod'
import type { estimate } from './aningBudget.js'

type Plan = z.infer<typeof estimate>
type Hospital = z.infer<typeof team>['hospitals'][number]
type Referral = {
  name: string
  city: string
  department: string
  question?: string
  fit?: string
  focus?: string
  tech?: string
}
const sites = team.pick({ hospitals: true, selection: true })

// Each service is tied to a specific department, provider and campus. The
// source check below is independent of the order of recommendations.
const serviceDepartments = {
  btThoracic: ['北京清华长庚医院', '北京', '胸腔外科', 'Thoracic surgery'],
  pkuConservation: ['北京大学肿瘤医院', '北京', '乳腺癌预防治疗中心', 'Breast Cancer Center'],
  pkuLungSystemic: ['北京大学肿瘤医院', '北京', '胸部肿瘤内二科', 'Thoracic Medical Oncology II'],
  btPancreas: ['北京清华长庚医院', '北京', '肝胆胰外科', 'Hepatobiliary and pancreatic surgery'],
  btBypass: ['北京清华长庚医院', '北京', '心脏外科', 'Cardiac surgery'],
  btHepatic: ['北京清华长庚医院', '北京', '肝胆胰中心', 'Hepatobiliary and pancreatic centre'],
  btGlioma: ['北京清华长庚医院', '北京', '神经外科', 'Neurosurgery'],
  btVein: ['北京清华长庚医院', '北京', '血管外科', 'Vascular surgery'],
  btTrunkImrt: ['北京清华长庚医院', '北京', '放射治疗科', 'Radiation oncology'],
  btImrt: ['北京清华长庚医院', '北京', '放射治疗科', 'Radiation oncology'],
  btLens: ['北京清华长庚医院', '北京', '眼科中心', 'Eye centre'],
  pumchLumbar: ['北京协和医院', '北京', '骨科', 'Orthopaedics'],
  szHeadNeckImrt: ['中国医学科学院肿瘤医院深圳医院', '深圳', '放射治疗科', 'Radiation oncology'],
} as const satisfies Partial<Record<keyof typeof clinicalServices, readonly [string,string,string,string]>>

// Department descriptions support an enquiry, never a quote, treatment
// recommendation or a dated appointment. Keep the campus/department pair.
const referralDepartments = {
  btVeinVisit: ['北京清华长庚医院', '北京', '血管外科', 'Vascular surgery'],
  btVisionVisit: ['北京清华长庚医院', '北京', '眼科中心', 'Eye centre'],
  btKneeVisit: ['北京清华长庚医院', '北京', '骨科与运动医学中心', 'Orthopaedics and sports medicine'],
  btGyn: ['北京清华长庚医院', '北京', '妇科肿瘤中心', 'Gynecologic oncology'],
  pkuBone: ['北京大学肿瘤医院', '北京', '骨与软组织肿瘤科', 'Bone and soft tissue tumours'],
  pkuNeck: ['北京大学肿瘤医院', '北京', '头颈外科', 'Head and neck surgery'],
  pkuCol: ['北京大学肿瘤医院', '北京', '胃肠肿瘤中心', 'Gastrointestinal oncology'],
  shChildNeuro: ['上海市儿童医院', '上海', '神经外科', 'Paediatric neurosurgery'],
  shChildDental: ['上海市儿童医院', '上海', '口腔科', 'Paediatric dentistry'],
  pumchGenetics: ['北京协和医院','北京','儿科遗传专业门诊','Paediatric genetics clinic'],
  pumchRareCare: ['北京协和医院','北京','罕见病医学科','Rare diseases'],
  btSpinalMetastases: ['北京清华长庚医院','北京','神经外科脊柱脊髓组','Spine and spinal cord neurosurgery'],
  btCordClinic: ['北京清华长庚医院','北京','神经外科脊柱脊髓中心','Spine and spinal cord centre'],
  btChronicCare: ['北京清华长庚医院','北京','全科医学科','General practice'],
  pkuRenalClinic: ['北京大学肿瘤医院','北京','泌尿肿瘤内科','Genitourinary medical oncology'],
  pkuSupportCare: ['北京大学肿瘤医院','北京','支持治疗科','Supportive care'],
  shChild: ['上海市儿童医院', '上海', '血液肿瘤科', 'Paediatric haematology and oncology'],
} as const satisfies Partial<
  Record<keyof typeof consultationDepartments, readonly [string, string, string, string]>
>

/** Assemble a referral when the verified directory already resolves it.
 * No invented staff, tariff, room, insurance, opening or appointment status.
 * Prices remain owned exclusively by the medical budget. */
export function institutionalTeams(
  disease: string,
  plan: Plan,
  language: string,
  request: string,
  evidence: Evidence,
  partners: readonly PartnerMatch[] = [],
  birth?: string | null,
) {
  if ((language !== 'zh' && language !== 'en') || specifiesSite(request)) return
  const zh = language === 'zh'
  const scope = budgetScope(plan)
  const step = scope === 'treatment' ? treatmentStage(plan.standard) : scope
  // Resolve one complete patient-selected topic. A service name alone
  // (e.g. cardiology) cannot qualify a subspecialist for a different problem.
  const exact = scope === 'consultation' ? consultationFocus(request, plan.disease, 'zh') : undefined
  const subject = specialtySubject(exact || [disease, plan.disease].join('，'))
  const child = paediatricRequest(birth, [request, subject].join(' '))
  const appropriate = (id:string) => applicableClinic(id, subject, child)
  const choices = new Map<string, Referral>()
  const add = (site: Referral) => {
    if (!choices.has(site.name) && choices.size < 3) choices.set(site.name, site)
  }
  const thoracic = lungSurgicalVisit(subject, plan.standard)
  // A directory match is a contact for the requested specialty only. Check
  // the actual first service, campus and department again independently.
  // Never move facts about a public unit to the cooperating centre.
  if (partners.length && !child) {
    const procedure = (entry: (typeof clinicalServices)[keyof typeof clinicalServices]) =>
      entry.indication(subject) && entry.procedure(plan.standard)
    const pancreas = procedure(clinicalServices.btPancreas)
    const breast = procedure(clinicalServices.gxuBreast) || procedure(clinicalServices.pkuConservation)
    for (const { hospital, department, subject: match } of partners) {
      if (scope !== 'treatment' || !match.includes('外科治疗')) continue
      const { name, city } = hospital
      if (clinicalSite(name, 'zh')?.city !== city) continue
      const unit =
        thoracic && match.includes('肺癌') && /^(?:胸外科|胸腔外科)$/.test(department)
          ? 'Thoracic surgery'
          : pancreas && match.includes('胰腺癌') && /^(?:普外科|肝胆胰外科|胰腺外科)$/.test(department)
            ? department === '普外科'
              ? 'General surgery'
              : 'Pancreatic surgery'
            : breast && match.includes('乳腺癌') && /^(?:乳腺外科|乳腺肿瘤中心)$/.test(department)
              ? department === '乳腺外科'
                ? 'Breast surgery'
                : 'Breast cancer centre'
              : undefined
      if (unit) add({ name, city, department: zh ? department : unit })
    }
    // Other modalities still need a specific hospital review. Preserve the
    // original directory constraints rather than silently replacing the list.
    if (!choices.size) return
  }
  const refs = evidence.references || []
  const now = Date.now()
  const verified = (id: string, entry: { url: string; zh: string; en: string }) =>
    !evidence.flags.includes('missing_reference:' + id) &&
    refs.some(
      (r) =>
        r.id === id &&
        r.url === entry.url &&
        r.summary === entry.zh &&
        r.summaryEn === entry.en &&
        /^[\da-f]{64}$/i.test(r.digest) &&
        now >= Date.parse(r.checkedAt),
    )
  const curated = knowledgeFor(disease).centres
  if (!child && curated && zh && /鼻咽/.test(subject))
    for (const row of curated)
      add({
        name: row.name,
        city: row.city,
        department: row.service.split(' · ')[0],
        question: row.guidance.question,
        fit: row.guidance.fit,
        focus: row.guidance.goal,
      })
  const lungConsult = scope === 'consultation' && /肺癌肺叶切除|肺叶切除|lobectomy/i.test(subject)
  const oesophagusConsult = scope === 'consultation' && /食管癌手术|(?:oe|e)sophageal cancer surgery/i.test(subject)
  if (!child && (thoracic || lungConsult || oesophagusConsult) && publishedGuides(['pkuThoracicSurgery']).some((r) => r.id === 'pkuThoracicSurgery'))
    add({
      name: '北京大学肿瘤医院',
      city: '北京',
      department: zh ? '胸外一科' : 'Thoracic Surgery I',
      question: oesophagusConsult
        ? zh ? '可咨询胸外科，病灶位置和已有分期结果会怎样影响手术选择和进食恢复。'
          : 'Ask how the location and stage of the tumour affect surgical options and recovery of swallowing.'
        : zh
        ? '请胸外科结合原始影像和心肺功能，判断手术能切除哪些组织、术后肺功能会受多大影响。'
        : 'Ask how the scans and lung function tests affect the planned resection and expected breathing after surgery.',
    })
  for (const id of Object.keys(serviceDepartments) as (keyof typeof serviceDepartments)[]) {
    const entry = clinicalServices[id]
    if (
      child || scope !== 'treatment' ||
      !entry.indication(subject) ||
      !entry.procedure(plan.standard) ||
      !verified(id, entry)
    )
      continue
    const [name, city, cn, en] = serviceDepartments[id]
    add({ name, city, department: zh ? cn : en, question: zh ? entry.zh : entry.en })
  }
  if(!child && !partners.length && scope==='treatment'){
    for(const clinic of directoryClinics(evidence,subject,plan.standard,step,zh))add(clinic)
  }
  for (const [id, profile] of Object.entries(departmental)) {
    // A non-diagnostic label such as tooth loss need not repeat the name
    // of the restoration. Use the independently requested and budgeted
    // service together, never a treatment volunteered by the writer.
    const scopeText=(id==='dzLuohu'||id==='dzFumin')&&step==='implant'&&implantTopic(request)&&!oralCancer.test(subject)
      ? subject+' '+plan.standard : subject
    if (!appropriate(id) || !profile.match(scopeText) || !verified(id, profile)) continue
    if ((id === 'pkuPulmonary' && (thoracic || lungConsult)) ||
        (id === 'pkuDigestive' && (oesophagusConsult || /直肠癌根治术|根治性直肠切除/.test(subject)))) continue
    if (id === 'btGeneral' && (choices.size || scope !== 'consultation')) continue
    const [name, city] = profile.org
    if(step==='implant'&&(id==='dzLuohu'||id==='dzFumin')){
      const branch=zh?profile.subject:profile.enSubject
      add({name,city,department:zh?'口腔种植与修复':'Implant dentistry',focus:branch,
        question:zh?'可以请种植医生结合缺牙位置、骨量和咬合，说明临时牙和最终修复各适合安排在什么时候。':
          'Ask the implant team how bone support and your bite affect the design and when temporary and final teeth can be fitted.',
        fit:zh?'希望先了解修复后的咀嚼稳定性，并安排好各阶段复查。':
          'You want to discuss stability when eating and plan follow-up between treatment stages.',
        tech:zh?'医生会评估植体的支撑条件，再说明修复材料和日常维护的选择。':
          'The team can discuss implant support, materials and the care your final restoration would need.'})
      continue
    }
    add({ name, city, department: zh ? profile.subject.replace(/评估$/, '') : profile.enSubject })
  }
  // For oral cancer, the hospital's head and neck department is an
  // evidence-backed first contact, including when treatment is the question.
  // Its scope says nothing about admission, fees or suitability for surgery.
  if (!child && oralCancer.test(subject) && verified('pkuNeck', consultationDepartments.pkuNeck)) {
    const [name, city, cn, en] = referralDepartments.pkuNeck
    add({ name, city, department: zh ? cn : en, question: zh
      ? '请头颈外科结合病灶位置和已有检查，评估不同方案对说话、吞咽和日后功能恢复的影响。'
      : 'Ask how the location and extent of the tumour affect your options, speech, swallowing and recovery.' })
  }
  if (scope === 'consultation') {
    const topic = exact || consultationTopic(subject)
    for (const id of Object.keys(referralDepartments) as (keyof typeof referralDepartments)[]) {
      const entry = consultationDepartments[id]
      if (!appropriate(id) || !entry.match(topic) || !verified(id, entry)) continue
      const [name, city, cn, en] = referralDepartments[id]
      add({ name, city, department: zh ? cn : en })
    }
    for (const ref of refs) {
      const id = ref.id
      if (!isVisitListing(id) || !appropriate(id) || !Array.isArray(ref.visitRates)) continue
      const listing = internationalVisits[id]
      if (
        !listing.match(topic) ||
        ref.url !== listing.url ||
        evidence.flags.includes('missing_reference:' + id)
      )
        continue
      const age = now - Date.parse(ref.checkedAt)
      if (!(age >= 0) || !/^[\da-f]{64}$/i.test(ref.digest)) continue
      const available = Object.keys(departments).filter((d) => listing.department.test(d))
      // More than one department may share a public directory search. Use
      // an unambiguous speciality, never the first listing or cheapest rate.
      const translated = [...new Set(available.map((d) => departments[d][0]))]
      if (translated.length !== 1) continue
      const approved = available.filter((d) =>
        ref.visitRates!.some((r) => r.clinic === '国际医疗(' + d + ')'),
      )
      const cn =
        approved.length === 1
          ? approved[0]
          : available.length === 1
            ? available[0]
            : translated[0] === 'Hematology'
              ? '血液科'
              : translated[0] === 'Rheumatology'
                ? '风湿免疫科'
                : undefined
      if (!cn) continue
      add({ name: '北京协和医院', city: '北京', department: zh ? cn : translated[0] })
    }
  }
  if (!choices.size) return
  const hospitals=referralCards([...choices.values()],plan,language)
  if (!hospitals.length) return
  const selection = hospitals.map((h) => h.choiceSummary).join(zh ? '。' : ' / ')
  const result = sites.safeParse({ hospitals, selection })
  return result.success ? result.data : undefined
}

// A provider identity and clinical department must already be supplied.
// Details below describe what to ask, not verified prices or availability.
export function referralCards(choices:Referral[],plan:Plan,language:'zh'|'en'){
  const zh=language==='zh'
  const scope=budgetScope(plan)
  const step=scope==='treatment'?treatmentStage(plan.standard):scope
  const details=clinicalDetails(plan.standard,step,language,plan.disease)
  const decision=details?.outcome||phaseCopy(step,language).decision
  const hospitals: Hospital[] = []
  for (const { name, city, department, question, fit, focus, tech } of choices.values()) {
    const site = clinicalSite(name, language)
    const localName = zh ? name : site?.name??name
    const localCity = zh ? city : site?.city??city
    if (!zh && /\p{Script=Han}/u.test(localName+localCity+department)) continue
    const specialty = specialtyQuestion(department, plan.standard, language)
    const reason =
      question ||
      (zh
        ? '可向' + department + '咨询，了解现有资料能否支持下一步决定。'
        : 'Ask the ' + department + ' team which decisions can be made using your existing records.')
    const aim =
      fit || (specialty && (zh ? '需要在决定手术前听取相关专科的意见。' : 'You would like a specialist opinion before deciding on surgery.')) ||
      (zh
        ? '如果考虑在' + city + '就诊，可先向该院了解' + plan.standard + '的适用条件。'
        : 'If you are considering ' +
          localCity +
          ', ask whether ' +
          plan.standard +
          ' is suitable for your situation.')
    const next = zh
      ? '预约时说明已有检查，问清需要带哪些原件。'
      : 'Describe your prior tests when booking and ask which originals to bring.'
    hospitals.push({
      name,
      city,
      level: department,
      volume: '',
      wait: '',
      fee: '',
      profile: department,
      tech: tech || specialty || details?.tech ||
        (step==='surgery' && surgicalQuestion(plan.standard,plan.disease,language)) || phaseCopy(step,language).outcome,
      mdt: zh
        ? '如涉及多个专科，先问是否需要联合会诊。'
        : 'If several specialties are involved, ask whether they can review the case together.',
      international: zh
        ? '出发前了解外文病历的接收要求和口译安排。'
        : 'Check the clinic’s requirements for overseas records and interpretation before travel.',
      fit: aim,
      reason,
      highlight: focus || department,
      choiceSummary: localName + ' · ' + (focus || department),
      doctors: [{ department, role: department, duty: next, why: specialty || decision }],
    })
  }
  return hospitals
}
