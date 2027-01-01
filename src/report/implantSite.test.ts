import test from 'node:test'
import assert from 'node:assert/strict'
import { alignImplantOptions, compatibleOptions, lowerArchOnly, edentulousSite, compareRestorations } from './implantSite.js'
import { implantSiteInstruction, sectionConflict } from './serviceScope.js'
import { answerTravelWindow } from './travelAvailability.js'
import type { GeneratedReport } from './types.js'

test('existing complete tooth loss differs from planned extractions and an implant technique alone',()=>{
  for(const intake of ['下排牙都掉光了，想种牙','上颌无牙颌，想做种植修复','下颌牙列全部缺失，咨询全弓种植',
    'I lost all my bottom teeth. What would implants cost?', 'My lower arch is edentulous. Considering dental implants.',
    'All of her top teeth are missing. Would implants be an option?']){
    assert(edentulousSite(intake),intake)
    const b={extras:[{item:'Extractions and gum treatment if indicated',cny:null},{item:'骨增量'},{item:'拔牙及植骨',cny:[2000,3000]}],
      guide:{faq:[['prior','Mention prior extractions.'],['what is included','Excludes grafting, extractions, and follow-up.']]},
      reminders:['The plan excludes imaging, extractions, and bone grafting.','不含植骨、拔牙和复诊。','Travel is separate.']}
    alignImplantOptions(b,intake)
    assert.deepEqual(b.extras.map(x=>x.item),['骨增量','拔牙及植骨'])
    assert(!b.reminders.join('').includes('拔牙'))
    assert.match(b.reminders[1],/植骨.*复诊/)
    assert.match(b.reminders[0],/imaging.*bone grafting/i)
    assert.doesNotMatch(b.reminders[0],/extraction| {2}/)
    assert.match(b.guide.faq[0][1],/extractions/)
    assert.doesNotMatch(b.guide.faq[1][1],/extractions| {2}/)
  }
  for(const intake of ['想做全口种植','如果下颌牙全部缺失了要怎么种植','半口无牙颌但有残根，要种牙','下颌牙缺失，想要种植',
      'Missing some teeth. Considering a full arch of implants.','I still have remaining roots. My jaw is edentulous. Implants?',
      'I may lose all of my lower teeth. Can I get implants?', 'I have no lower teeth. I want implants for my upper jaw.'])
    assert(!edentulousSite(intake),intake)
})

test('overlapping implant counts are not an inherent advantage of one design',()=>{
  for(const [lang,fixed,removable,claim] of [
    ['zh','下颌固定桥','种植覆盖义齿','活动方案用的植体较少。'],
    ['en','Fixed full-arch bridge','Implant-retained overdenture','The removable option needs fewer implants.']
  ]){
    for(const [standard,alternative] of [[fixed,removable],[removable,fixed]]){
      const b={standard,alternative,planComparison:claim,alternativeCny:[10,20]}
      compareRestorations(b,lang)
      assert.notEqual(b.planComparison,claim)
      assert.match(b.planComparison,/清洁|clean/i)
      assert.deepEqual(b.alternativeCny,[10,20])
    }
  }
})

test('tooth position can describe an arch independently of wording, laterality and tooth type',()=>{
  for(const request of [
    '右下第六颗牙拔了。还可以种牙吗？','缺了左下的一颗大牙，想种植','下排靠右的牙要种植','左下六缺失，考虑植牙',
    'I need an implant for a bottom right back tooth.', 'Replace my lower-right second premolar with an implant.',
    'Upper teeth are intact. Missing left lower canine and molar. How much for implants?',
    '上颌尚有天然牙，下颌单颌种植','An implant for the lower central incisor',
  ]){
    assert(lowerArchOnly(request),request)
    assert.match(implantSiteInstruction(request),/下颌/)
    assert(sectionConflict('pathway',{step:'sinus floor elevation'},request))
  }
  for(const request of [
    'Need an implant in the upper left molar region','Upper right molar and lower incisors missing. Need implants.',
    'Need upper and lower implants','右上后牙和左下前牙都要种植','全口缺牙想种植','种牙，左边',
    'Implant in tooth 14','I have lower back pain after a hip implant.','下面的种植费用清单',
  ])assert.equal(lowerArchOnly(request),false,request)
})

test('only an irrelevant optional service is removed, never a price or a required operation',()=>{
  const b={
    standardNote:'It does not include a sinus lift, grafting, or imaging.',
    costAdvice:'If grafting, sinus floor elevation, imaging or a temporary crown is needed, fees change.',
    reminders:['不含植骨、上颌窦提升术或临时修复。'],
    medical:[{item:'Implant with sinus lift and crown',cny:[5000,9000]}],
    extras:[{item:'CBCT'},{item:'Sinus lift'}],
  }
  const before=structuredClone(b)
  alignImplantOptions(b,'upper arch implant')
  assert.deepEqual(b,before)
  alignImplantOptions(b,'implant for my lower second molar')
  assert.equal(b.standardNote,'It does not include grafting, or imaging.')
  assert.equal(b.costAdvice,'If grafting, imaging or a temporary crown is needed, fees change.')
  assert.deepEqual(b.reminders,['不含植骨、临时修复。'])
  assert.deepEqual(b.extras,[{item:'CBCT'}])
  assert.deepEqual(b.medical,before.medical)
  assert(sectionConflict('budget',b,'lower molar implant'))
  assert.equal(compatibleOptions('The plan includes a sinus lift and grafting.'),'The plan includes a sinus lift and grafting.')
})

test('a healing reference may inform a staged return but cannot set stay length or an immediate-loading date',()=>{
  for(const zh of [true,false]){
    const lang=zh?'zh':'en'
    const prompt=zh?'可以请假五天。':'I can stay five days in China.'
    const refs=[{id:'dentalTime',digest:'x',summaryEn:'Conventional healing may take 3–6 months.'}] as Parameters<typeof answerTravelWindow>[3]
    for(const general of [true,false]){
      const standard=(general?'':zh?'即刻负重':'Immediate loading ')+(zh?'种植牙':'dental implant')
      const report={aning:{budget:{standard,message:'Info',schedule:{trips:[],treatmentDays:null},medical:[]},team:{}}} as unknown as GeneratedReport
      const b=report.aning.budget,schedule=structuredClone(b.schedule)
      answerTravelWindow(report,lang,prompt,refs)
      assert.equal(/3–6/.test(b.message),general)
      assert.deepEqual(b.schedule,schedule)
      if(general)assert.match(b.message,zh?/再来/:/another trip/)
    }
  }
})
