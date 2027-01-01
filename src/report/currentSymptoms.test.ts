import { test } from 'node:test'
import assert from 'node:assert/strict'
import { currentSymptoms } from './currentSymptoms.js'

test('Questions about risks, past symptoms and negative findings do not imply an ongoing emergency',()=>{
  for(const s of [
    '牙痛，无发热，不伴有脸肿', '没有发热，想了解拔牙', '牙痛伴随的发热已经消失', '以前曾有胸痛，现无不适',
    '无突然口齿不清、无单侧无力','否认突发胸痛和呼吸困难','如果化疗后发热怎么办？',
    '想知道拔牙后会不会出现发热或肿胀', '是否会引发胸痛？','去年化疗后发热，已退烧',
    '牙齿缺失，想了解种植牙费用', '去年有牙痛伴发热，已经治愈', '没有突然胸痛',
    'No fever or chest pain. How much for an appointment?', 'History of chest pain last year.',
    'No sudden weakness on one side', 'If I have a fever during chemo what should I do?',
    'What if my tooth hurts and I get a fever?', 'No shortness of breath, fever or chest pain',
    'Se eu tiver febre durante a quimioterapia, o que devo fazer?', 'Dor de dente sem febre',
    'Não tenho dor no peito nem falta de ar.', 'Não estou com febre, apenas dor de dente',
    'Sakit gigi tanpa demam', 'Tidak demam dan tidak sakit dada', 'Tiada sakit dada atau sesak nafas',
    'Sakit gigi tetapi tidak demam', 'Jika ada demam saat kemoterapi, apa yang perlu dilakukan?',
    'Sakit gigi, tak ada demam', 'Kalau sakit dada, apakah rawatannya?',
  ])assert.equal(currentSymptoms(s),undefined,s)
})

test('Read present symptoms together and retain new positive findings after a negative or historical clause',()=>{
  for(const s of ['牙痛伴发热','牙疼。发高烧','没有胸痛，但是牙痛伴发烧','牙痛，无胸痛，但现在发热',
    'Toothache with fever','My tooth hurts. I have a fever.','No chest pain, but I have a toothache and fever.',
    'Dor de dente com febre','Dor no dente e febre','Sakit gigi disertai demam','Sakit gigi dan demam',
  ])assert.equal(currentSymptoms(s),'oralFever',s)
  for(const s of ['没有发热，但有胸痛','曾有胃痛，目前胸口持续痛','No fever, I have chest pain','No fever but sudden chest pressure',
    'Sem febre, mas agora tenho dor no peito', 'Tiada demam tetapi sakit dada','Saya tidak demam, tapi nyeri dada',
  ])assert.equal(currentSymptoms(s),'chest',s)
  for(const s of ['突发口齿不清，现已缓解','突然一侧肢体无力','Sudden slurred speech has resolved.',
    'Fraqueza súbita de um lado','Wajah mencong','Muka senget',
  ])assert.equal(currentSymptoms(s),'stroke',s)
  for(const s of ['牙痛伴发热，吞咽困难','严重呼吸困难','Toothache and fever, trouble swallowing',
    'Não consigo respirar','Tidak bisa bernapas','Tak boleh bernafas',
  ])assert.equal(currentSymptoms(s),'airway',s)
  assert.equal(currentSymptoms('牙痛，不伴发烧，但难以呼吸'),'breathing')
  assert.equal(currentSymptoms('化疗期间牙痛发烧'),'chemotherapy')
  assert.equal(currentSymptoms('I am on chemotherapy and have a fever.'),'chemotherapy')
  assert.equal(currentSymptoms('突然剧烈头痛'),'headache')
  assert.equal(currentSymptoms('sudden severe headache'),'headache')
  assert.equal(currentSymptoms('腰痛，突然大小便失禁'),'spine')
  assert.equal(currentSymptoms('toothache, swollen face'),'oralInfection')
})

import {mentionsVisitScore, withoutVisitScore} from './visitScore.js'
import {auditGuide} from './auditGuide.js'

test('feasibility assessments and medical scales survive narrative review without a second request', async () => {
  for(const [locale,items] of [
    ['zh',['先约专科初诊和可行性评估。','医生结合影像评估手术可行性，给出就诊建议。','KPS 评分帮助医生了解体力状况。','先评估放疗可行性再考虑分期。']],
    ['en',['Ask for a surgical feasibility assessment.','Discuss your performance rating with your specialist.']],
  ] as const) {
    const draft={interpretation:[...items]}
    let requests=0
    await auditGuide({draft},{},locale,()=>[],async ({messages})=>{
      requests++
      assert.deepEqual(JSON.parse(messages[1].content).errors,[])
      return '{"edits":[]}'
    })
    assert.equal(requests,1)
    assert.deepEqual(draft.interpretation,items)
  }
  for(const s of ['可行性评估约需30分钟。','来华就医可行性评估','KPS 评分80分。','ECOG 评分0分。','五星级酒店','一星期']) {
    assert.equal(mentionsVisitScore(s),false,s)
    assert.equal(withoutVisitScore(s),s,s)
  }
  for(const s of ['我们给四星。','来华就医可行性评级','可行性评估为85分。','评分55分','Your feasibility score is 77/100','Four stars.'])
    assert.equal(mentionsVisitScore(s),true,s)
})

test('the safety banner replaces the visit score only, including inline multilingual ratings',()=>{
  for(const [source,keep]of [
    ['可先评估保牙。来华就医可行性评分85分。\n补牙和根管治疗的收费不同。','可先评估保牙。\n补牙和根管治疗的收费不同。'],
    ['You can ask about treatment. Your score for arranging care in China is 88/100. Ask about the product.','You can ask about treatment. Ask about the product.'],
    ['Skor kelayakan berobat di Tiongkok adalah 67/100. Biaya dapat berbeda.','Biaya dapat berbeda.'],
    ['Skor kebolehlaksanaan mendapatkan rawatan di China ialah 54/100. Kos bergantung pada rawatan.','Kos bergantung pada rawatan.'],
    ['A pontuação de viabilidade de atendimento na China é 70/100. Consulte os valores.','Consulte os valores.'],
    ['Karnofsky score 80/100. Pain 8/10.','Karnofsky score 80/100. Pain 8/10.'],
    ['医生会核对临床评分和查体结果。KPS 评分80分。','医生会核对临床评分和查体结果。KPS 评分80分。'],
  ]){
    assert.equal(withoutVisitScore(source),keep)
    assert.equal(withoutVisitScore(keep),keep)
  }
})
