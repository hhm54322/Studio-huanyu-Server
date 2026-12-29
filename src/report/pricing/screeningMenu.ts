import { createHash } from 'node:crypto'
import type { publicDocument } from './publicDocument.js'

// Printed package totals, never unit tariffs. Both pages must still link
// the reviewed editions. Filenames and image alt text alone are not evidence.
export const screeningMenu = {
  url:'https://www.btch.edu.cn/tjtcpdf/',
  match:(s:string)=>/体检|健康筛查|check[- ]?up|health screen|pemeriksaan (?:kesehatan|kesihatan|asas)|saringan kesihatan|exame de rotina/i.test(s),
  verify:['体检套餐'],
  zh:'北京清华长庚医院健康管理中心，2026-12-24 套餐目录。每个金额只对应指定整套体检，不能拆价，不含后续诊疗。',
  en:'Beijing Tsinghua Changgung Hospital health screening catalogue, 24 Dec 2026. Each listed price covers that package only, without subsequent clinical care.',
}
const simple='1ca865230f7e19819e57a2e5c3f4033ef76de31a6a597232bf1ae67f8d501e9c'
export const screenedPackages=[
  {
    page:'75386.htm',label:'女士套餐',
    simple:{file:'fbbc58cd907b4ee5a71174e91f07aac2',digest:simple,cny:266},
    basic:{file:'e9956a1d146640ff801e158d3db920df',digest:'41140f4f98cf2a0af732cc415dfbf7915b48947a6ba7348fe6aed03c1dd7510c',cny:1862.5},
    business:{file:'e357b7e7cbad4c40b0283d599f7743da',digest:'0ebf34eb3e7a37c23393094976803edb237aa033a1a60d8ea6b4ca673f30d896',cny:5817.8},
  },
  {
    page:'75611.htm',label:'男士套餐',
    simple:{file:'7d85d1cf076343f7933049f75d2a8155',digest:simple,cny:266},
    basic:{file:'1c485ef2a7884c408570bc1221c00bbd',digest:'17cd4702670a927f11045f3aad84a67a00d592653fe2b7f03ad0331755f4b87a',cny:947.5},
    business:{file:'f9f0e92a36014bdb98fae4b46f9c11b6',digest:'74d87f667ccebad6328363b83bb1ec58c1b8e888c6dbebf7b7c09e6731341858',cny:4864.8},
  },
] as const
export const menuDigest=createHash('sha256').update(JSON.stringify(screenedPackages)).digest('hex')

export async function readScreeningMenu(get:typeof publicDocument) {
  const base=screeningMenu.url
  const listing=await get(base)
  if(!listing.doc.includes('体检套餐') ||
    !screenedPackages.every(({page})=>listing.doc.includes(page)))return null
  const pages=await Promise.all(screenedPackages.map(async entry=>{
    const {doc}=await get(base+entry.page)
    if(!doc.includes(entry.label)|| !/发布日期：\s*2026-12-24/.test(doc))return false
    const files=[entry.simple,entry.basic,entry.business]
    const asset=(file:string)=>'/images/2026-12/'+file+'.jpg'
    if(!files.every(f=>doc.includes(asset(f.file))))return false
    const checks=await Promise.all(files.map(async f=>
      (await get(new URL(asset(f.file),base).href)).digest===f.digest))
    return checks.every(Boolean)
  }))
  if(!pages.every(Boolean))return null
  return {
    id:'btScreen', url:base, checkedAt:listing.checkedAt, digest:menuDigest,
    summary:screeningMenu.zh,summaryEn:screeningMenu.en,
  }
}
