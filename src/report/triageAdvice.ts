import { patientCopy, triageOnly, type PatientLanguage } from './patientContext.js'
import type { GeneratedReport } from './types.js'
import type { ArchiveIntake } from './archiveReadiness.js'
import { withoutVisitScore } from './visitScore.js'
import { currentSymptoms, type SafetyReason } from './currentSymptoms.js'

const priority=(r:GeneratedReport,input?:ArchiveIntake)=>
  currentSymptoms([input?.chiefComplaint?.trim()||r.need,input?.careNeedOther].filter(s=>typeof s==='string').join('\n'),
    input?.visitPurpose || '')

export function safetyStatus(raw: unknown,input?:ArchiveIntake) {
  const r=raw as GeneratedReport
  const a=r?.aning,b=a?.budget
  if(!b)return
  if(triageOnly(b)&&b.scoreBasis&&'status' in b.scoreBasis)return b.scoreBasis.status
  if((b.scoreBasis && 'status' in b.scoreBasis && b.scoreBasis.status==='urgent')||priority(r,input)||a.alert?.trim())return 'urgent'
}

type Copy=ReturnType<typeof patientCopy>
type Guidance={title:string; action:string; detail:string; follow:string}

function routing(tx:Copy):Guidance {
  return {
    title:tx('先帮你找对就诊科室','Let’s find the right specialty','Vamos identificar a especialidade adequada',
      'Mari tentukan spesialis yang tepat','Mari kenal pasti kepakaran yang sesuai'),
    action:tx('你写的困扰和所选科室可能不完全对应。即使还没有诊断，也可以先告诉我们你最想解决的问题。',
      'The concern you described may need a different specialty. Tell us what you most want help with, even if you do not yet have a diagnosis.',
      'A queixa pode precisar de outra especialidade. Mesmo sem diagnóstico, conte o que mais gostaria de resolver.',
      'Keluhan Anda mungkin memerlukan spesialis lain. Meski belum ada diagnosis, ceritakan masalah utama yang ingin Anda atasi.',
      'Masalah anda mungkin memerlukan bidang kepakaran lain. Walaupun belum ada diagnosis, beritahu perkara utama yang anda mahu selesaikan.'),
    detail:tx('从哪里不舒服、持续多久、最近有什么变化说起。如果看过医生，可以补充医生怎么说、你还想弄清哪一点。',
      'Start with where you feel the problem, how long you have had it and what has changed. If you have seen a clinician, include their advice and what remains unclear.',
      'Conte onde sente o problema, há quanto tempo e o que mudou. Se passou por consulta, diga o que foi recomendado e o que ainda não ficou claro.',
      'Mulai dari bagian yang terasa tidak nyaman, sudah berapa lama, dan apa yang berubah. Jika sudah berkonsultasi, jelaskan saran dokter dan hal yang masih belum jelas.',
      'Mulakan dengan bahagian yang terasa tidak selesa, tempohnya dan perubahan terkini. Jika pernah berjumpa doktor, nyatakan nasihatnya dan perkara yang masih belum jelas.'),
    follow:tx('我们可以帮你梳理该找哪类医生，了解中国医院能否先看已有资料。明确这次需要解决什么，再一起估算费用和所需时间。',
      'We can help identify the right specialist and ask whether a hospital in China can review existing records first. With the purpose of the visit clear, we can help estimate the cost and time involved.',
      'Podemos ajudar a identificar o especialista e verificar se um hospital na China pode analisar os exames que já tem. Com o objetivo da consulta definido, podemos estimar custos e duração.',
      'Kami bisa membantu menentukan jenis spesialis dan menanyakan apakah rumah sakit di Tiongkok dapat meninjau hasil pemeriksaan yang ada lebih dahulu. Setelah tujuannya jelas, kami dapat membantu memperkirakan biaya dan waktu.',
      'Kami boleh membantu mengenal pasti pakar dan bertanya sama ada hospital di China boleh menyemak rekod sedia ada terlebih dahulu. Apabila tujuan lawatan jelas, kami boleh membantu menganggarkan kos dan masa.'),
  }
}

// This is an additional warning on a full report. It must never take the
// place of answering what care in China would involve, its cost or the CTA.
function briefWarning(tx:Copy,reason:SafetyReason) {
  switch(reason) {
    case 'oralFever':case 'oralPain':case 'oralInfection':
      return tx('请今天就近看牙医。若吞咽、说话或呼吸困难，或眼周、颈部肿胀，请立即呼叫当地急救。',
        'See a dentist nearby today. If swallowing, speaking or breathing is difficult, or your eye area or neck is swollen, call emergency services now.',
        'Procure um dentista hoje. Se tiver dificuldade para engolir, falar ou respirar, ou inchaço perto dos olhos ou no pescoço, acione a emergência agora.',
        'Periksa ke dokter gigi terdekat hari ini. Jika sulit menelan, berbicara, atau bernapas, atau ada bengkak di sekitar mata atau leher, segera hubungi layanan darurat.',
        'Jumpa doktor gigi berdekatan hari ini. Jika sukar menelan, bercakap atau bernafas, atau bengkak di sekitar mata atau leher, hubungi perkhidmatan kecemasan segera.')
    case 'chemotherapy':return tx('化疗期间发热可能是感染信号。请立即联系治疗团队或到急诊，不要等线上回复。',
      'Fever during chemotherapy can signal infection. Contact your treatment team or go to emergency care now. Do not wait for a reply.',
      'Febre durante a quimioterapia pode indicar infecção. Contate a equipe ou vá à emergência agora, sem esperar resposta online.',
      'Demam saat kemoterapi bisa menandakan infeksi. Segera hubungi tim perawatan atau pergi ke IGD tanpa menunggu balasan daring.',
      'Demam semasa kemoterapi boleh menandakan jangkitan. Hubungi pasukan rawatan atau ke jabatan kecemasan segera tanpa menunggu balasan.')
    case 'stroke':return tx('突发说话不清、脸歪或单侧无力，即使已经好转也要立即呼叫急救。请说明症状开始的时间。',
      'For sudden slurred speech, facial drooping or one-sided weakness, call emergency services now, even if symptoms have passed. Tell them when it started.',
      'Fala enrolada, boca torta ou fraqueza súbita de um lado exigem socorro imediato, mesmo se passarem. Informe quando começou.',
      'Bicara pelo, wajah mencong, atau lemah sebelah yang timbul mendadak memerlukan bantuan darurat segera meski sudah reda. Sampaikan waktu mulainya.',
      'Pertuturan tidak jelas, muka senget atau lemah sebelah badan secara tiba-tiba memerlukan bantuan kecemasan segera walaupun sudah reda. Maklumkan masa bermula.')
    case 'chest':case 'breathing':
      return tx('请尽快就医。若胸痛突然出现或持续不缓解、呼吸明显困难或意识异常，立即呼叫急救。',
        'Seek urgent medical help. Call emergency services now for sudden or persistent chest pain, severe breathing difficulty or a change in alertness.',
        'Procure atendimento urgente. Em caso de dor no peito súbita ou persistente, falta de ar intensa ou alteração da consciência, acione a emergência agora.',
        'Segera cari bantuan medis. Hubungi layanan darurat jika nyeri dada tiba-tiba atau menetap, sesak napas berat, atau kesadaran berubah.',
        'Dapatkan rawatan segera. Hubungi perkhidmatan kecemasan jika sakit dada tiba-tiba atau berterusan, sesak nafas teruk atau tahap kesedaran berubah.')
    case 'airway':case 'spine':case 'vision':case 'diabetes':case 'headache':
      return tx('请立即联系当地急救服务。不要自行驾车或等待线上答复。请让医生确认何时适合出行。',
        'Call local emergency services now. Do not drive yourself or wait for an online reply. Ask your clinician when travel is safe.',
        'Acione a emergência agora. Não dirija nem espere uma resposta online. Consulte seu médico sobre quando será seguro viajar.',
        'Segera hubungi layanan darurat. Jangan menyetir sendiri atau menunggu balasan daring. Tanyakan kepada dokter kapan aman bepergian.',
        'Hubungi perkhidmatan kecemasan sekarang. Jangan memandu sendiri atau menunggu balasan. Tanya doktor bila selamat untuk melakukan perjalanan.')
    default:return tx('请尽快就近就医，症状严重或迅速加重时立即呼叫急救。不要为了等回复或安排行程延误就诊。',
      'Get urgent medical help nearby. For severe or rapidly worsening symptoms call emergency services now. Do not delay care for a reply or travel.',
      'Procure atendimento próximo com urgência. Se os sintomas forem graves ou piorarem rapidamente, acione a emergência. Não espere resposta ou viagem.',
      'Segera cari pertolongan terdekat. Jika gejala berat atau cepat memburuk, hubungi layanan darurat. Jangan menunda demi balasan atau perjalanan.',
      'Dapatkan rawatan segera berdekatan. Jika gejala teruk atau cepat bertambah buruk, hubungi perkhidmatan kecemasan. Jangan tunggu balasan atau perjalanan.')
  }
}

export function applyTriageAdvice(report:GeneratedReport,lang:PatientLanguage,input?:ArchiveIntake) {
  const status=safetyStatus(report,input)
  if(status!=='urgent' && status!=='mismatch')return false
  const a=report.aning,b=a.budget,tx=patientCopy(lang),reason=priority(report,input)
  report.score=b.score=null
  delete b.factors
  if(b.scoreBasis?.version!==4||b.scoreBasis.status!==status)b.scoreBasis={version:4,status,checks:{site:false,technology:false,pathway:false,tariff:false,secondIssuer:false,timing:false,international:false}}
  if(status==='mismatch'){
    const advice=routing(tx)
    a.alert=reason?briefWarning(tx,reason):advice.action
    report.subtitle=advice.title
    b.message=report.treatment=advice.detail
    b.next=advice.follow
    b.uncertainty=report.disclaimer=a.alert
  }else {
    a.alert=briefWarning(tx,reason??'emergency')
    if(b.message)b.message=withoutVisitScore(b.message)
    if(report.treatment)report.treatment=withoutVisitScore(report.treatment)
  }
  return true
}
