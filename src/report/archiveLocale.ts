import type { GeneratedReport } from './types.js'
import { clinicalSubject } from './clinicalIntent.js'
import { careDirection } from './careDirection.js'
import { localizedTopic } from './consultationTopics.js'
import { clinicalSite } from './clinicalNames.js'
import { departments } from './pricing/consultationPair.js'
import type { PatientLanguage } from './patientContext.js'

// The first format saved a short, sometimes clipped, case caption in
// Chinese even for English reports. Use only the reported subject. A
// hospital's specialty and the presence of a priced procedure are not
// evidence of a diagnosis, stage or treatment history.
const topics: [RegExp,string][] = [
  [/胰头癌|胰腺头部癌|pancreatic head/i,'Pancreatic head cancer'],
  [/胰腺癌/,'Pancreatic cancer'],
  [/胃腺癌|gastric adenoca/i,'Gastric adenocarcinoma'],
  [/胃恶性肿瘤|胃癌/,'Gastric cancer'],
  [/乙状结肠癌/,'Sigmoid colon cancer'],
  [/结直肠癌/,'Colorectal cancer'],
  [/前列腺癌/,'Prostate cancer'],
  [/弥漫大B细胞淋巴瘤|diffuse large b-cell lym/i,'Diffuse large B-cell lymphoma'],
  [/急性髓系白血病|newly diagnosed (?:AML\b|acute myeloid leu)/i,'Acute myeloid leukemia'],
  [/乳腺癌/,'Breast cancer'], [/肺腺癌/,'Lung adenocarcinoma'], [/肺癌/,'Lung cancer'],
  [/鼻咽癌/,'Nasopharyngeal cancer'], [/肝癌/,'Liver cancer'],
]

export function archiveCaption(label:string,lang:PatientLanguage,request='') {
  const value=(label||'').trim()
  // A generic legacy label carries no diagnosis. Recover a single explicit
  // subject of the request, never a stage or an asserted diagnosis.
  if(lang==='en' && /^(?:待医生确认的就医方向|待预审|综合医学评估|其他|specialist assessment)$/i.test(value)){
    const reported=clinicalSubject(request).replace(/\b(?:rule out|exclude|suspected|possible|not)\s+[^.,;!?]{1,55}/gi,' ')
    const subjects=[
      [/\b(?:colon|colorectal|rectal)\s+(?:cancer|carcinoma|adenocarcinoma)\b/i,'Colorectal cancer'],
      [/\bprostate\s+(?:cancer|carcinoma|adenocarcinoma)\b/i,'Prostate cancer'],
      [/\bpancreatic\s+(?:cancer|carcinoma|adenocarcinoma)\b/i,'Pancreatic cancer'],
      [/\bbreast\s+(?:cancer|carcinoma)\b/i,'Breast cancer'],
      [/\blung\s+(?:cancer|carcinoma|adenocarcinoma)\b/i,'Lung cancer'],
    ] as const
    const matches=subjects.filter(([pattern])=>pattern.test(reported))
    if(matches.length===1)return matches[0][1]+' consultation'
  }
  if(lang==='zh'){
    // The old form saved the specialty as "disease" even when the
    // complaint was only a symptom. Keep it explicitly as a question.
    if (/^(?:肺|乳腺|肝|胃|食管|鼻咽|结直肠|胰腺)癌$/.test(value) && request &&
        !/癌|恶性|病理|确诊|活检|分期|复发|转移|治疗后|术后|术前|恶性肿瘤|[ⅠⅡⅢⅣ一二三四]期|diagnos|biopsy|carcinoma|cancer|malignan|stage|metasta/i.test(request))
      return '症状评估（'+value+'咨询）'
    return value.replace(/[（(](?:基于表单|[a-z]+[ -][a-z]+)[\s\S]*$/i,'')
      .replace(/（([^）]+?)[，,]价格关注）?$/,'（$1）').replace(/[，,](?:需先|需明确).*$/,'').replace(/(?:评估与治疗方向|综合评估方向|初步评估方向|方向|预审)$/,'')
      .replace(/^主诉为/,'').replace(/^牙科[：:]/,'').replace(/[（(][^（）()]*$/,'').trim()
  }
  const local=localizedTopic(value,lang)
  if(lang!=='en')return local
  const clipped=/\b(?:Pancreatic Head|adenoca|lym|pancreatic head adenocar|acute myeloid leu|AML asse|acute my)$/i.test(local)
  if(!clipped && !/\p{Script=Han}/u.test(local))return local
  if(/newly diagnosed acute my$/i.test(local))
    return /\b(?:AML|acute myeloid leuk[a]?emia)\b/i.test(request) &&
      !/\b(?:relative|family history|rule out|possible|no|not|suspected)\b/i.test(request) ?
      'Acute myeloid leukemia' : 'Assessment of a newly diagnosed blood disorder'
  const subject=topics.find(([match])=>match.test(value))?.[1]
  if(!subject || /家族史|排除|否认|并非|未见|无证据/.test(value))return 'Specialist assessment'
  const possible=/未确诊|疑似|待确诊|待排|可能|suspected|possible/i.test(value)
  const stage=value.normalize('NFKC').match(/(?:(?:stage\s*)?([0-4]|IV|III|II|I)([ABC])?期|\bstage\s+(IV|III|II|I|[0-4])([ABC])?\b)/i)
  const qualifier=possible?'Possible ':stage?'Stage '+(stage[1]||stage[3])+(stage[2]||stage[4]||'')+' ':''
  const question=/移植咨询/.test(value)?' and transplant consultation':''
  return qualifier+(qualifier?subject[0].toLowerCase()+subject.slice(1):subject)+question
}

// Do not translate an unknown institution by guessing its city or merging
// it with a similarly named centre. These are aliases of the same site.
type LegacySite=GeneratedReport['hospitals'][number]
export function archiveSites(hospitals:LegacySite[],disease:string,lang:PatientLanguage) {
  const fallback=careDirection({standard:'',disease},lang)
  return hospitals.flatMap(h=>{
    if(!h?.name || /暂不推荐具体医院|不推荐具体医院|待预审|待确认|待核实|尚未确定|^[-—]|^(?:to confirm|pending|TBD)\b/i.test(h.name))return []
    const key=h.name.replace(/（血液病?学?研究所）$/,'')
    const pair=clinicalSite(key,lang)
    const name=pair?.name||(lang==='en' && /\p{Script=Han}/u.test(h.name)?h.englishName||h.name:h.name)
    const city=pair?.city||h.city
    if(lang==='en'&&/\p{Script=Han}/u.test(name+city))return []
    const field=h.department?.split(/[，、；/（(]/)[0].trim()||''
    const localized=lang==='en'&&Object.hasOwn(departments,field)?departments[field][0]:field
    const department=localized && localized.length<=50 && !/预审|确认|待定|医生|建议|根据|\.\.\./.test(localized) &&
      (lang!=='en'||!/\p{Script=Han}/u.test(localized)) ? localized : fallback
    return [{name,city,level:'',volume:'',wait:'',fee:'',profile:department||'',tech:'',mdt:'',international:'',
      fit:'',reason:'',doctors:department?[{role:'',department,duty:'',why:''}]:[]}]
  })
}
