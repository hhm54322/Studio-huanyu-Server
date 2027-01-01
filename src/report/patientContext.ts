import type { GeneratedReport } from './types.js'
import { budgetScope } from './comparisonScope.js'

export type ReportContent = GeneratedReport['aning']
export type Budget = ReportContent['budget']
const locales = ['zh', 'en', 'pt', 'id', 'ms'] as const
export type PatientLanguage = (typeof locales)[number]
export function patientLanguage(value: string): value is PatientLanguage {
  return locales.some(lang => value === lang)
}

// A service marked as pending in an early draft is neither a confirmed
// arrangement nor a question the patient can act on. Limit this test to
// service copy. A clinical finding can legitimately still be unconfirmed.
export function pendingService(text: string) {
  return /待院方(?:核实|确认)|需(?:由|向)?院方(?:确认|核实)|以院方为准|\b(?:pending|awaiting|subject to|need[s]?|requires?) (?:the )?(?:(?:hospital|clinic|cent(?:re|er)) )?(?:confirmation|verification)\b/i.test(text)
}

// Keep the five variants together. Clinical terminology and individual case
// descriptions are already in the document language when these are used.
export function patientCopy(lang: PatientLanguage) {
  const index = locales.indexOf(lang)
  return (...values: [string, string, string, string, string]) => values[index]
}

export function triageOnly(b: Budget) {
  return !!b.scoreBasis && 'status' in b.scoreBasis && b.scoreBasis.status==='mismatch'
}

// Classify the selected care stage, never a discarded alternative, a differential
// diagnosis, or text in the patient's question. Used for questions to the team,
// not to establish eligibility, prices, doses or a booked calendar.
export function visitStage(b: Budget) {
  const scope = budgetScope(b)
  if (scope === 'planning' || b.schedule?.planningOnly) return 'planning'
  if (scope === 'consultation' || b.schedule?.reviewOnly) return 'consultation'
  return treatmentStage(b.standard)
}

// A priced course and a procedure the patient actually asked to discuss
// can be different. Classify each text separately and never change the bill
// or the schedule by matching a word in the intake.
export function treatmentStage(label:string) {
  if (/CAR[\s‐‑–—-]*T\b|CAR[\s‐‑–—-]*T细胞/iu.test(label)) return 'cell'
  if (/放疗|调强放射|放射治疗|粒子治疗|质子|重离子|碳离子|IMRT|VMAT|SBRT|radi[oó]therap|radioterap|terapi (?:proton|radiasi)|pr[oó]ton|carbon ion/i.test(label)) return 'radiation'
  if (/种植牙|植体|种植修复|种植义齿|全口种植|半口种植|单颌种植|穿颧|All[\s‐‑–—-]*on[\s‐‑–—-]*[46]|(?:dental|gigi|dent[aá]ri[oa]) .{0,20}im?plant|(?:implant|implan|implante).{0,35}(?:dental|teeth|arch|jaw|gigi|rahang|dent[aá]ri|arcad)|(?:fixed|full)[\s‐‑–—-]*arch/i.test(label)) return 'implant'
  if (/手术|切除|摘除术|椎间孔镜|椎间盘镜|\b(?:PTED|PELD|UBE|TLIF|PLIF)\b|置换|内镜下|融合术|减压|白内障.*术|成形术|搭桥|矫正术|移植术|resection|arthroplast|replacement|surgery|surgical|lobectomy|lumpectomy|mastectomy|segmentectomy|pancreat(?:ic)?oduodenectomy|\bwhipple\b|decompression|fusion|discectomy|cir[uú]rg|artroplast|substituição|resse[cç]|descompress|fusão|operasi|pembedahan|pengganti|dekompres|penyahmampatan|pembuangan|reseksi|\blobe[ck]tomi[a]?\b|\bmaste[ck]tomi[a]?\b/i.test(label)) return 'surgery'
  return 'treatment'
}
export type Stage = ReturnType<typeof visitStage>

export function phaseCopy(stage: Stage, lang: PatientLanguage) {
  const tx = patientCopy(lang)
  switch (stage) {
    case 'consultation': return {
      rhythm: tx('初诊与结果解读', 'Visit and results', 'Consulta e resultados', 'Konsultasi dan hasil', 'Temu janji dan keputusan'),
      decision: tx('问清当天能否拿到意见，补查后能否远程解读结果。', 'Ask if you can get an opinion the same day and discuss any later results remotely.', 'Pergunte se pode receber um parecer no dia e discutir outros resultados à distância.', 'Tanyakan apakah pendapat dokter bisa diterima hari itu dan hasil susulan bisa dibahas secara daring.', 'Tanya sama ada anda boleh mendapat pandangan pada hari itu dan membincangkan keputusan lain secara dalam talian.'),
      outcome: tx('明确是否需要补查，以及下一步由哪个专科接手。', 'Identify any missing tests and who should review you next.', 'Saber se faltam exames e qual especialidade deve acompanhar o caso.', 'Menentukan pemeriksaan tambahan dan spesialis yang sesuai.', 'Kenal pasti ujian tambahan dan pakar yang sesuai.'),
    }
    case 'planning': return {
      rhythm: tx('评估与制定计划', 'Review and planning', 'Avaliação e plano', 'Evaluasi dan rencana', 'Penilaian dan pelan'),
      decision: tx('问清何时能拿到计划，实施治疗是否需要再次到院。', 'Ask when the plan will be ready and whether treatment requires another trip.', 'Pergunte quando o plano ficará pronto e se será preciso voltar para o tratamento.', 'Tanyakan kapan rencana siap dan apakah perlu kunjungan lain untuk pengobatan.', 'Tanya bila pelan akan siap dan sama ada rawatan memerlukan lawatan lain.'),
      outcome: tx('拿到可讨论的方案，分清哪些项目尚未实施。', 'Get a plan for discussion and identify what has yet to be done.', 'Obter um plano para discutir e identificar o que ainda falta fazer.', 'Memperoleh rencana dan mengetahui tindakan yang belum dilakukan.', 'Dapatkan pelan dan kenal pasti tindakan yang belum dilakukan.'),
    }
    case 'cell': return {
      rhythm: tx('采集、制备、回输与观察', 'Collection to monitoring', 'Da coleta à observação', 'Pengambilan hingga pemantauan', 'Pengumpulan hingga pemantauan'),
      decision: tx('分别问清采集和回输日期、制备期间能在哪里等待、回输后需在中心附近停留多久。', 'Ask when cells would be collected and infused, where to wait during manufacturing and how long to stay near the centre afterwards.', 'Pergunte sobre as datas de coleta e infusão, onde aguardar a produção e quanto tempo ficar perto do centro depois.', 'Tanyakan tanggal pengambilan dan infus, tempat menunggu selama pembuatan sel, serta lama tinggal di dekat pusat setelah infus.', 'Tanya tarikh pengumpulan dan infusi, tempat menunggu semasa penyediaan sel serta tempoh berada dekat dengan pusat selepas infusi.'),
      outcome: tx('了解适用条件、预期反应和回输后监测计划。', 'Discuss eligibility, expected response and monitoring after infusion.', 'Discutir indicação, resposta esperada e acompanhamento após a infusão.', 'Bahas kelayakan, respons yang diharapkan, dan pemantauan setelah infus.', 'Bincangkan kesesuaian, tindak balas dan pemantauan selepas infusi.'),
    }
    case 'radiation': return {
      rhythm: tx('定位、计划与分次治疗', 'Planning and sessions', 'Planejamento e sessões', 'Perencanaan dan sesi', 'Perancangan dan sesi'),
      decision: tx('问清定位和首次照射的日期、每周到院次数以及末次照射后何时复查。', 'Ask for the planning date, first session, visits per week and the first review after the last session.', 'Pergunte as datas do planejamento e da primeira sessão, quantas visitas haverá por semana e quando será a revisão final.', 'Tanyakan tanggal perencanaan dan sesi pertama, jumlah kunjungan per minggu, serta jadwal kontrol setelah sesi terakhir.', 'Tanya tarikh perancangan dan sesi pertama, bilangan lawatan seminggu serta tarikh semakan selepas sesi terakhir.'),
      outcome: tx('比较靶区覆盖、邻近器官保护和随访方式。', 'Compare target coverage, protection of nearby organs and follow-up.', 'Comparar a cobertura do alvo, a proteção dos órgãos próximos e o acompanhamento.', 'Bandingkan cakupan target, perlindungan organ sekitar, dan tindak lanjut.', 'Bandingkan liputan sasaran, perlindungan organ berhampiran dan susulan.'),
    }
    case 'implant': return {
      rhythm: tx('植入与最终修复', 'Placement to final fitting', 'Implante e prótese definitiva', 'Implan dan gigi permanen', 'Implan dan prostesis akhir'),
      decision: tx('问清第一次离院时能否戴临时牙、何时试戴最终牙，以及两次之间能否回国。', 'Ask if you can leave with temporary teeth, when the final fitting would be and whether you can go home in between.', 'Pergunte se pode sair com prótese provisória, quando será a prova da definitiva e se pode voltar ao seu país nesse intervalo.', 'Tanyakan apakah ada gigi sementara saat pulang, kapan pemasangan akhir, dan apakah boleh pulang ke negara asal di antaranya.', 'Tanya sama ada gigi sementara boleh dipakai, bila pemasangan akhir dibuat dan sama ada anda boleh pulang sementara itu.'),
      outcome: tx('分清临时牙和最终修复，比较咀嚼目标与维护要求。', 'Distinguish temporary and final teeth and compare function and maintenance.', 'Distinguir prótese provisória e definitiva e comparar função e manutenção.', 'Bedakan gigi sementara dan permanen, fungsi, dan perawatannya.', 'Bezakan gigi sementara dan kekal serta bandingkan fungsi dan penjagaan.'),
    }
    case 'surgery': return {
      rhythm: tx('术前评估至术后复查', 'Assessment to post-op review', 'Da avaliação à revisão pós-operatória', 'Evaluasi hingga kontrol pascaoperasi', 'Penilaian hingga susulan selepas pembedahan'),
      decision: tx('问清入院、出院和首次复查的时间，再请手术团队评估何时适合乘机。', 'Ask about admission, discharge and the first check-up. Have the surgical team assess when you can fly.', 'Pergunte sobre internação, alta e primeira revisão. Peça à equipe cirúrgica que avalie quando pode viajar de avião.', 'Tanyakan jadwal masuk, pulang, dan kontrol pertama. Minta tim bedah menilai kapan Anda boleh terbang.', 'Tanya jadual kemasukan, keluar hospital dan susulan pertama. Minta pasukan bedah menilai bila anda boleh terbang.'),
      outcome: tx('术后哪些活动会受限，何时适合回家继续康复？', 'Which activities may be limited after surgery, and when can recovery continue at home?', 'Comparar a melhora esperada, os principais riscos e o apoio na recuperação.', 'Bandingkan perbaikan yang diharapkan, risiko utama, dan bantuan saat pemulihan.', 'Bandingkan manfaat yang dijangka, risiko utama dan bantuan semasa pemulihan.'),
    }
    default: return {
      rhythm: tx('开始治疗至首次复查', 'Treatment to first review', 'Do tratamento à primeira revisão', 'Pengobatan hingga kontrol pertama', 'Rawatan hingga susulan pertama'),
      decision: tx('请医生标出必须在院的环节、两次到院的间隔和能在当地完成的复查。', 'Ask which steps need a hospital visit, how far apart they are and which checks can be done locally.', 'Pergunte quais etapas exigem presença no hospital, qual o intervalo e o que pode fazer na sua cidade.', 'Tanyakan tahap yang harus di rumah sakit, jedanya, dan kontrol yang bisa dilakukan di tempat tinggal Anda.', 'Tanya langkah yang memerlukan lawatan ke hospital, selangnya dan pemeriksaan yang boleh dibuat di tempat anda.'),
      outcome: tx('明确治疗目标、复查指标和调整方案的条件。', 'Clarify goals, how progress is measured and when the plan may change.', 'Definir os objetivos, como acompanhar o progresso e quando ajustar o plano.', 'Perjelas tujuan, cara menilai kemajuan, dan kapan rencana perlu diubah.', 'Tentukan matlamat, cara menilai kemajuan dan bila pelan perlu diubah.'),
    }
  }
}
