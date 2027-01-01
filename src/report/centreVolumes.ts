import type { Evidence } from './pricing/catalog.js'
import { centreIds, volumes } from './pricing/centres.js'
import { patientCopy, triageOnly, type PatientLanguage, type ReportContent } from './patientContext.js'

type Institution = ReportContent['team']['hospitals'][number]
type Record = NonNullable<Evidence['volumes']>[number]
const key = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]+/gu, '')
const identities = {
  sysu: {
    cities: ['广州','广州市','广东 · 广州','广东省广州市','Guangzhou','Cantão'],
    names: [volumes.sysu.name,'中山大学附属肿瘤医院','Sun Yat-sen University Cancer Center',
      'Pusat Pencegahan dan Pengobatan Kanker Universitas Sun Yat-sen',
      'Pusat Pencegahan dan Rawatan Kanser Universiti Sun Yat-sen',
      'Centro de Prevenção e Tratamento do Câncer da Universidade Sun Yat-sen',
      'Centro de Prevenção e Tratamento do Cancro da Universidade Sun Yat-sen'],
    scope: /鼻咽(?:部)?(?:非角化(?:性|型)?|鳞状细胞|低分化)?(?:鳞癌|癌|恶性)|nasopharyn(?:x|geal)|nasofaring|nasofarínge/i,
  },
  cicams: {
    cities: ['北京','北京市','Beijing','Pequim'],
    names: [volumes.cicams.name,'National Cancer Center/Cancer Hospital of the Chinese Academy of Medical Sciences',
      'Cancer Hospital, Chinese Academy of Medical Sciences',
      'Rumah Sakit Kanker Akademi Ilmu Kedokteran Tiongkok',
      'Hospital Kanser Akademi Sains Perubatan China',
      'Hospital de Câncer da Academia Chinesa de Ciências Médicas'],
    scope: /放射治疗|放疗|调强照射|IMRT|VMAT|SBRT|radiotherapy|radioterapia|radioterapi|radiasi|pr[oó]ton|质子治疗|重离子治疗/i,
  },
}
export function sameCentre(h: Pick<Institution, 'name' | 'city'>, id: Record['id']) {
  const site=identities[id]
  return site && site.cities.some(city=>key(city)===key(h.city||'')) &&
    site.names.some(name=>key(name)===key(h.name||''))
}

function applies(h: Institution, subject: string, id: Record['id']) {
  return sameCentre(h,id) && identities[id].scope.test(subject)
}

export function needsCentreVolumes(raw: unknown) {
  const a=(raw as {aning?:ReportContent})?.aning
  if (!a?.budget?.standard || !Array.isArray(a.team?.hospitals) || triageOnly(a.budget)) return false
  const topic=[a.budget.disease,a.budget.standard].join(' ')
  return centreIds.some(id=>identities[id].scope.test(topic) &&
    a.team.hospitals.some(h=>applies(h,topic,id) || (!h.name || /待核实|待定|待确认/.test(h.name))))
}

function valid(record: Record) {
  const source=volumes[record.id]
  return source && source.url===record.url && /^[a-f0-9]{64}$/i.test(record.digest) &&
    Number.isFinite(Date.parse(record.checkedAt)) && Number.isSafeInteger(record.count) && record.count>=100 && record.count<=99999
}

// The record comes from the monitored page parser, never from prose or a
// number inside an older public report. Keep each population and qualifier.
export function setCentreVolume(h: Institution, subject: string, records: Record[], lang: PatientLanguage) {
  const tx=patientCopy(lang)
  h.volume=''
  delete h.volumeLabel
  const matches=records.filter(r=>valid(r) && applies(h,subject,r.id))
  const r=matches[0]
  if (!r || matches.some(v=>v.count!==r.count || v.id!==r.id)) return
  const n=new Intl.NumberFormat(lang,{useGrouping:true}).format(r.count)
  if (r.id==='sysu') {
    h.volumeLabel=tx(volumes.sysu.scope, 'Nasopharyngeal cancer cases per year (2025 source)', 'Casos anuais de câncer de nasofaringe (fonte de 2025)', 'Kasus kanker nasofaring per tahun (sumber 2025)', 'Kes kanser nasofarinks setahun (sumber 2025)')
    h.volume=tx(volumes.sysu.format(n),'Over '+n,'Mais de '+n,'Lebih dari '+n,'Lebih daripada '+n)
  } else {
    h.volumeLabel=tx(volumes.cicams.scope,'New radiotherapy patients per year, all diagnoses','Novos pacientes anuais de radioterapia, todos os diagnósticos','Pasien baru radioterapi per tahun, semua diagnosis','Pesakit baharu radioterapi setahun, semua diagnosis')
    h.volume=tx(volumes.cicams.format(n),'About '+n,'Cerca de '+n,'Sekitar '+n,'Kira-kira '+n)
  }
  return r
}
