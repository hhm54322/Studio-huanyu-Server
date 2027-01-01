import type { Budget } from '../patientContext.js'

// Reviewed de-identified self-pay illustrations in the existing archive.
// A range is an atomic estimate for these services at a single site. Do
// not use a component to fill another bill, call it a tariff or return
// it for a patient who requested a binding quote or named a provider.
// Digest covers the site, capture time and the original itemised charges.
const archive=[{
  provider:'深圳鼎植口腔（鼎植医生集团）',source:'periodontal-examination-panorama',
  checkedAt:'2026-12-21T14:58:23.803Z',
  digest:'03283801f908837d3d684f0a3b4317a63c62ea33de49988a63921fbd6a797a4d',
  lines:[
    {id:'periodontal',quantity:1,cny:[300,900],
      zh:['全口牙周检查','一次初诊，含全口牙周探诊、牙齿松动度和咬合评估。'],
      en:['Full-mouth periodontal examination','One visit for periodontal probing, tooth mobility and bite assessment.']},
    {id:'panorama',quantity:1,cny:[150,400],
      zh:['口腔全景片','一次全景拍片和读片。'],
      en:['Panoramic dental X-ray','One panoramic image and interpretation.']},
  ],
}] as const
export function archivedExam(site:string,wanted:string[],zh:boolean){
  const offering=archive.find(record=>record.provider===site && wanted.length===record.lines.length &&
    record.lines.every(line=>line.quantity===1&&wanted.includes(line.id)))
  if(!offering)return
  const medical:Budget['medical']=offering.lines.map(line=>{
    const [item,note]=zh?line.zh:line.en
    return {item,note,cny:[...line.cny],billing:'separate'}
  })
  const {checkedAt,source,digest}=offering
  return {medical,basis:{kind:'self-pay' as const,source,checkedAt,digest,basis:'estimate' as const}}
}
