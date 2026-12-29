import type {GeneratedReport} from './types.js'
import {visitOption} from './serviceScope.js'
import type {Episode, Language} from './pricing/episode.js'

type Data = GeneratedReport['aning']

// A specialist reviewing existing results and a repeat of the original
// investigation are different services. Require both an assessment option
// and an explicit exclusion before changing the scope of the explanation.
const existing = /已有|现有|既有|外院|带来|existing|outside (?:records|images)|previous (?:results|scans)|available (?:records|images)|(?:já |exames |laudos |resultados |documentos )existentes|anteriores|sedia ada|yang (?:sudah |telah )?ada|terdahulu/i
const excludes = /(?:不含|未含|不包括|不包含|另计).{0,32}(?:另开|新开|新做|化验|检查|重拍|重做)|(?:检查|复拍|复查).{0,8}另计|(?:exclud\w*|without|not includ\w*|does not cover|sem|não inclui|não cobre|tanpa|tidak (?:termasuk|meliputi|mencakup)).{0,40}(?:test|scan|imaging|investigation|exames?|pemeriksaan|ujian|tes\b|imejan|pencitraan)/i
export function recordsVisit(b: Pick<Episode,'standard'|'alternative'|'alternativeNote'>){
  const note=b.alternative+' '+b.alternativeNote
  return !visitOption(b.standard) && visitOption(b.alternative) && existing.test(note) && excludes.test(note)
}

const repeat = /复拍|重拍|重做|复查(?:影像|磁共振|检查)|repeat(?:ing|ed)? (?:the )?(?:scan|imag|test|MRI|CT)|(?:novo|repetir|repetição).{0,15}(?:exame|imagem)|(?:pemeriksaan|imbasan|ujian|tes|pencitraan) (?:yang )?(?:ulang|semula)/i
const priced = /(?:评估|门诊|复核|复阅).{0,30}(?:包括|含|是|费用|取决|主要|最大)|(?:review|visit|consultation|assessment|avaliação|consulta|penilaian|semakan|konsultasi|evaluasi).{0,48}(?:includes?|covers?|cost|fee|depends?|inclui|depende|custo|meliputi|termasuk|bergantung|biaya|kos)/i
const excluded = /(?:不含|不包括|另收|另计|如需|若需|另付|单独计|does not |not include|exclud|separately|additional charge|would be extra|não inclui|à parte|tidak termasuk|terpisah|berasingan)/i
const actions = {
  zh:{
    visit:'门诊先看已有资料，医生看过后再决定是否补查。新开的检查不计入这笔门诊费。',
    charges:'门诊复核与治疗是两种预算，不要相加。复核按已有资料估算，新开的检查另计。',
    help:'可以先向协调员说明需要哪种语言的口译或陪同，预约前确认人员、服务时间和费用。',
    daily:'帮忙记下症状的变化和想问的问题，和医生确认哪些日常活动需要调整。',
  },
  en:{
    visit:'The specialist can review your existing records first. The visit estimate excludes any new tests the doctor may request.',
    charges:'Use the visit and treatment estimates separately. The visit covers review of existing records. New tests cost extra.',
    help:'Tell the coordinator which language you need. Confirm interpreter availability, hours and fees before booking.',
    daily:'Help track changes in symptoms and questions to discuss. Ask the clinician about any adjustments to daily activities.',
  },
  pt:{
    visit:'O especialista pode avaliar os exames que você já tem. Novos exames ficam fora do orçamento da consulta.',
    charges:'Não some o tratamento e a consulta. A consulta inclui a revisão dos exames existentes. Novos exames são cobrados à parte.',
    help:'Informe ao coordenador o idioma de que precisa. Antes de agendar, confirme a disponibilidade, os horários e o custo do intérprete.',
    daily:'Ajude a anotar as mudanças nos sintomas e as dúvidas. Pergunte ao médico se é preciso adaptar as atividades do dia a dia.',
  },
  id:{
    visit:'Dokter spesialis dapat meninjau hasil yang sudah ada. Perkiraan biaya konsultasi tidak mencakup pemeriksaan baru.',
    charges:'Jangan jumlahkan biaya konsultasi dan pengobatan. Konsultasi mencakup peninjauan hasil yang sudah ada. Pemeriksaan baru ditagih terpisah.',
    help:'Beri tahu koordinator bahasa yang Anda perlukan. Pastikan ketersediaan, jadwal, dan biaya juru bahasa sebelum membuat janji.',
    daily:'Bantu catat perubahan gejala dan pertanyaan untuk dokter. Tanyakan apakah kegiatan sehari-hari perlu disesuaikan.',
  },
  ms:{
    visit:'Pakar boleh menyemak keputusan sedia ada dahulu. Anggaran kos rundingan tidak termasuk ujian baharu.',
    charges:'Jangan campurkan kos rundingan dan rawatan. Rundingan merangkumi semakan keputusan sedia ada. Ujian baharu dicaj berasingan.',
    help:'Beritahu penyelaras bahasa yang anda perlukan. Sahkan ketersediaan, waktu dan bayaran jurubahasa sebelum membuat janji temu.',
    daily:'Bantu catat perubahan gejala dan soalan untuk doktor. Tanyakan kepada doktor jika aktiviti harian perlu disesuaikan.',
  },
}
const guarantees = /(?:由医院|医院会|院方将|医院将)(?:负责)?(?:提供|安排).{0,13}(?:口译|翻译|陪同)|(?:hospital|clinic) will (?:arrange|provide|supply).{0,24}(?:interpreter|interpretation|translator)|hospital (?:fornecerá|providenciará|vai oferecer).{0,22}intérprete|(?:rumah sakit|hospital) akan (?:menyediakan|mengatur).{0,24}(?:juru bahasa|jurubahasa|penerjemah)/i
const assumedAftercare = /(?:保持|清洁|处理|清洗).{0,7}伤口|佩戴支具|(?:clean|dress|keep).{0,18}(?:the |your )?(?:wound|incision)|wear (?:the |your |a )?brace|(?:manter|limpar|limpe).{0,12}ferida|(?:bersihkan|membersihkan|jaga|menjaga).{0,15}\bluka\b/i
const directed = /遵医嘱|按医嘱|按照医生|医护指导|医生建议|若|如果|如有|if (?:needed|prescribed|instructed)|as (?:advised|prescribed|directed)|conforme (?:indicado|orientação)|sesuai (?:petunjuk|arahan)|mengikut arahan/i

// In the team section a clinical decision is the team's responsibility.
// Keep the patient as the subject of receiving care or bringing records.
function teamDuty(text:string,locale:Language) {
  switch(locale){
    case 'zh':return text.replace(/^(?:你|您)(?=负责|评估|复核|判断|核实|牵头|整合|汇总|制定|判读|处理|诊断|比较|按.{1,25}列出|根据.{1,18}(?:评估|判断|制定)|在.{0,25}(?:处理|评估|制定)|完成.{1,36}(?:判读|指征判断|病理会诊|靶区勾画))/,'团队')
    case 'en':return text.replace(/^You (?=(?:review|assess|evaluate|confirm|judge|decide|check|verify|match|arrange|diagnose|interpret|prescribe|plan|select|determine|coordinate)\b)/i,'The team will ')
    case 'pt':return text.replace(/^Voc[eê] (?=(?:avalia|revisa|analisa|decide|confirma|define|verifica|interpreta|prescreve|coordena|organiza|planeja)\b)/i,'A equipe ')
    case 'id':return text.replace(/^Anda (?=(?:menilai|meninjau|menentukan|memastikan|memeriksa|menafsirkan|meresepkan|mengoordinasikan|merencanakan)\b)/i,'Tim medis ')
    case 'ms':return text.replace(/^Anda (?=(?:menilai|menyemak|menentukan|mengesahkan|memeriksa|mentafsir|menetapkan|menyelaras|merancang)\b)/i,'Pasukan perubatan ')
  }
}

const directoryStatus = /^(?:(?:已核实|已列)?服务待院方(?:核实|确认)|国际接诊待确认|(?:Verified services|International service(?: channel)?) to be confirmed|(?:Layanan|Perkhidmatan)(?: yang tercantum| antarabangsa)?(?: masih)? (?:menunggu verifikasi(?: rumah sakit)?|perlu disahkan)|(?:Serviço verificado pendente de confirmação pelo hospital|Atendimento internacional a confirmar)|Belum disahkan)[。.]?$/i
const intakeOnly = /^(?:国际(?:医疗部|患者)?接诊(?:条件)?待(?:院方)?(?:确认|核实)|International (?:intake|services?) (?:to be confirmed|not confirmed(?: here)?)|Layanan internasional (?:masih )?menunggu verifikasi|Perkhidmatan antarabangsa perlu disahkan|Atendimento internacional a confirmar|To be confirmed with the hospital)[。.]?$/i
const receiving={
  zh:'预约前先询问能否接收境外病历，以及口译和自费结算如何安排。',
  en:'Before booking, ask about records from abroad, interpreter availability and self-pay billing.',
  pt:'Antes de agendar, pergunte se aceitam laudos do exterior e como funcionam a interpretação e o pagamento particular.',
  id:'Sebelum membuat janji, tanyakan penerimaan rekam medis dari luar negeri, layanan juru bahasa, dan pembayaran pribadi.',
  ms:'Sebelum membuat temu janji, tanyakan tentang rekod dari luar negara, jurubahasa dan bayaran sendiri.',
}

export function alignVisitGuidance(a:Data, locale: Language){
  const b=a.budget, t=actions[locale]
  if(locale==='en' && b.guide?.captions?.[3]){
    b.guide.captions[3]=b.guide.captions[3].replace(/\bproduct and rhythm\b/gi,'product and treatment schedule')
  }
  for(const h of a.team?.hospitals??[]){
    // Status-only badges add no verified capability. Put a specific intake
    // question in the existing international service field instead.
    if(h.serviceLabel && directoryStatus.test(h.serviceLabel))delete h.serviceLabel
    if(intakeOnly.test(h.international))h.international=receiving[locale]
  }
  if(locale==='zh'){
    if(b.stay==='停留安排待确认')b.stay='初诊后根据检查安排再定返程日期。'
    if(a.team?.duration==='停留安排待确认')a.team.duration=b.stay
    if(b.guide?.timingLabels?.[0]==='停留安排待确认')b.guide.timingLabels[0]='初诊后定返程'
    if(b.guide?.captions?.[1]==='停留安排待确认')b.guide.captions[1]='预留复诊时间'
  }
  for(const role of a.team?.roles??[]){
    if(role.description)role.description=teamDuty(role.description,locale)
  }
  for (const pair of b.guide?.faq ?? []) {
    if (guarantees.test(pair[1])) pair[1]=t.help
  }
  for (const pair of b.guide?.family ?? []) {
    if(assumedAftercare.test(pair[1]) && !directed.test(pair[1]) &&
        !/术后随访|术后复诊|postoperative (?:review|follow)|pós-operatório|pascaoperasi|selepas pembedahan/i.test(b.standard))
      pair[1]=t.daily
  }
  const selection = a.team?.selection
  if(selection && a.team.hospitals?.length>1 && locale==='zh' &&
     /先(?:到|去|咨询|联系).{2,80}[；。].{0,32}(?:，|可)再(?:咨询|联系|去|到)/.test(selection) &&
     !/急诊|转诊|转院|会诊|多学科/.test(selection)){
    // A choice between hospitals is not a requirement to travel to both.
    a.team.selection=selection.replace(/先(?=到|去|咨询|联系)/,'可').replace('可可','可')
      .replace(/，再(?=咨询|联系|去|到)/,'，也可以')
  }
  if(!recordsVisit(b) || !b.alternativeCny)return
  const conflict=(s:string)=>repeat.test(s) && priced.test(s) && !excluded.test(s)
  if (b.message && conflict(b.message)) {
    b.message=b.message.split(/([。!?！？；;\n]|\.\s)/).map(part=>conflict(part)?t.visit.replace(/[。.]$/,''):part).join('')
  }
  if (b.costAdvice && conflict(b.costAdvice)) {
    const top=b.medical.filter(r=>r.cny).sort((x,y)=>(y.cny![0]+y.cny![1])-(x.cny![0]+x.cny![1]))[0]
    b.costAdvice=t.charges
    if(top && b.medical.length>1 && b.medical.every(r=>r.cny)){
      const enquiry={
        zh:'核对治疗费用时，先问清「'+top.item+'」包含哪些项目，按什么单位收费。',
        en:'For the treatment budget, ask what “'+top.item+'” covers and how it is billed.',
        pt:'Para estimar o tratamento, confirme o que está incluído em “'+top.item+'” e como é cobrado.',
        id:'Untuk biaya pengobatan, tanyakan cakupan dan cara penagihan “'+top.item+'”.',
        ms:'Untuk kos rawatan, tanyakan skop dan cara caj bagi “'+top.item+'”.',
      }[locale]
      if(b.costAdvice.length+enquiry.length<1200)b.costAdvice+=(locale==='zh'?'':' ')+enquiry
    }
  }
  for (const pair of b.guide?.faq??[]) {
    if (conflict(pair[1])) pair[1]=t.visit
  }
  if(locale==='zh' && /门诊/.test(b.alternative) && b.next)
    b.next=b.next.replace(/住院评估(?=(?:和|与|及)(?:手术|治疗))/g,'门诊评估')
}
