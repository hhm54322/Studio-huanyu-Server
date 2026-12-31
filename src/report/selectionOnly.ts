import type { ArchiveIntake } from './archiveReadiness.js'
import { selectedTopic } from './knowledgeScope.js'
import { patientCopy, triageOnly, visitStage, type PatientLanguage } from './patientContext.js'
import type { GeneratedReport } from './types.js'

// A choice in the specialty menu is not a clinical finding. Do not carry
// assertions from old first-visit drafts into the case heading or the advice.
// Free text, records, a different visit stage or urgent symptoms take priority.
export function alignTopicEnquiry(report:GeneratedReport,lang:PatientLanguage,input?:ArchiveIntake) {
  const {budget:b,team:t}=report.aning
  delete b.enquiryOnly
  if(!input || input.hasRecords || input.chiefComplaint?.trim() || input.careNeedOther?.trim() ||
    report.need?.trim() || triageOnly(b) || report.aning.alert ||
    (b.scoreBasis && 'status' in b.scoreBasis && b.scoreBasis.status==='urgent') ||
    visitStage(b)!=='consultation')return false
  const topic=selectedTopic(input.visitPurpose,lang)
  if(!topic)return false
  const tx=patientCopy(lang)
  b.enquiryOnly=true
  report.disease=b.disease=topic.label
  const ungrounded=/你(?:已|有|想在|愿意|出现|发现)|你(?:的)?检查(?:异常|显示)|\byou (?:have|already|want|are willing|were diagnosed)|\byour (?:symptoms?|lump|mass|diagnosis)|você (?:tem|já|quer)|anda (?:telah|sudah|mengalami|memiliki|mempunyai|bersedia|mahu|ingin)/iu
  for(const h of t.hospitals) {
    if(ungrounded.test(h.fit))h.fit=''
    if(ungrounded.test(h.choiceSummary || ''))h.choiceSummary=''
    if(ungrounded.test(h.reason))h.reason=''
  }
  // Short, role-specific descriptions preserve the actual itinerary.
  for(const item of [...(t.roles || []),...t.timeline]) {
    if(!/(?:your (?:test results|records|reports|scans|pathology)|你(?:的|已有的)(?:检查结果|影像|病理|资料|报告)|seus (?:laudos|exames)|(?:hasil|laporan|keputusan) (?:pemeriksaan )?anda)/iu.test(item.description))continue
    if(/specialist|医生|médico|dokter|doktor|pakar/iu.test(item.description))
      item.description=tx('医生会先听你介绍情况。如有检查报告，可一起讨论是否还需检查。',
        'Discuss your concerns with the specialist. Bring any results you have to help decide if tests are needed.',
        'Converse com o especialista sobre suas dúvidas. Se tiver exames, leve-os para avaliar se precisa de outros.',
        'Sampaikan keluhan kepada dokter. Jika ada, bawalah hasil tes agar dokter dapat menilai perlunya tes lain.',
        'Bincangkan kebimbangan anda dengan pakar. Bawa keputusan ujian jika ada untuk menilai keperluan ujian lain.')
    else item.description=tx('说明你希望解决的问题。如有资料，可先交给我们整理，方便联系专科。',
      'Tell us what you would like to find out. We can organise any reports you have for the clinic.',
      'Diga o que quer esclarecer. Podemos organizar os laudos que tiver para a consulta.',
      'Sampaikan hal yang ingin Anda ketahui. Kami dapat menyiapkan laporan yang ada untuk konsultasi.',
      'Beritahu kami perkara yang ingin anda ketahui. Kami boleh menyusun laporan yang ada untuk konsultasi.')
  }
  return true
}
