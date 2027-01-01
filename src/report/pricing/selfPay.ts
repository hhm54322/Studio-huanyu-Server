// A public issuer may publish a full service tariff, a payment standard,
// or the patient's share after insurance. Only the first can support a
// comparable self-pay service. Patient nationality alone does not select a clinic.
const paidShare = /(?:医疗保险|医保|社保|商保|保险|统筹基金)(?:已)?(?:支付标准|支付价|结算价|支付限额|支付部分|支付比例|基金支付|统筹支付|报销后|赔付后|支付后|减免后|抵扣后|报销金额)|(?:报销|理赔)后(?:个人|患者)?(?:自付|自费|负担|支付|费用)|\b(?:co[- ]?pay(?:ments?)?s?|coinsurance|post[- ](?:insurance|reimbursement)|after (?:the |your )?(?:(?:medical|health|private) )?(?:insurance|reimbursement|subsid(?:y|ies))|insurer(?:'s)? (?:rate|payment)|insurance reimbursement (?:rate|amount|limit)|net of (?:insurance|reimbursement)|(?:Medicare|Medicaid) (?:rate|allowance|reimbursement))\b|após (?:o )?reembolso|copagamento|setelah (?:penggantian|klaim asuransi)|selepas tuntutan insurans/iu
const noBenefit = /(?:未计入?|不计入?|不含|不涉及|不考虑|不扣除|不适用|无需|没有|非)(?:任何)?(?:医保|保险|社保|商保)(?:报销|赔付|支付|抵扣|结算|补贴)?(?:后|标准|价|金额)?|(?:不按|并非|不是)报销后(?:个人)?自付|(?:excluding|before|without|not based on|does not include|no)\s+(?:an? )?(?:(?:medical|health|private) )?(?:insurance (?:reimbursement|payment|benefits?)|co[- ]?pay(?:ment)?s?|reimbursement)\b/giu

export function insuredAmount(...values: (string | undefined)[]) {
  return values.some(value => typeof value === 'string' &&
    (paidShare.test(value.replace(noBenefit, '')) || dependentDiscount(value)))
}

// Free packs, insurer rebates and assistance programmes are conditional.
// An explicit gross price before assistance remains a self-pay charge.
export function dependentDiscount(value:string) {
  const gross=value.replace(/(?:未(?:计入|考虑|含|扣除)|不(?:包含|计入|考虑|含|扣除|涉及|享受|依赖|按)|无|除外)(?:任何|患者)?(?:赠药|慈善援助|药品援助|援助计划|折扣)(?:政策)?|(?:without|before|excluding|not including|no) (?:any )?(?:discounts?|(?:free|donated) (?:packs?|medication|doses?)|(?:patient |drug )?assistance(?: programs?)?)/gi,'')
  return /赠药(?:后|政策|影响|减免|方案)|援助后|慈善(?:赠药|援助)(?:减免|后|价)|折后价|优惠后|扣除(?:赠药|援助|折扣)|(?:after|net of|with|depends? on|includes?) (?:a |any )?(?:discounts?|(?:free|donated) (?:packs?|medication|doses?)|(?:patient |drug )?assistance(?: programs?)?)/i.test(gross)
}

// A price explanation must use the same gross, self-pay assumption as
// the ledger. Retain explicit exclusions and genuine insurance questions.
export function selfPayWording(value:string,locale:string) {
  if(locale==='zh'){
    if(!/赠药|医保|费用援助|慈善补贴|援助政策|购药补助/.test(value))return value
    return value
      .replace(/((?:药价|药品价格|药费|费用|价格)(?:会|可能)?(?:因|随|根据|取决于))([^。；，\n]{1,62})[、和与及](?:赠药|慈善补贴|费用援助|购药补助)(?:政策)?(?:和|及|与|、)?(?:医保|商保)?(?:报销|政策|情况)?(?=变化|而|浮动|[。，；]|$)/g,
        '$1$2和实际用量')
      .replace(/((?:实际|最终)(?:费用|金额)?以[^。；\n]{1,80}?)、医保(?:或商保|与商保)?(?:身份|政策|类型)(?=[、，]|为准)/g,'$1')
      .replace(/是否适合病情(?:及|与|和)医保范围/g,'是否适合你的病情、需要自己承担多少费用')
      .replace(/(?:，以及|、以及|、)医保(?:或|与)商保情况(?=。|$)/g,'')
      .replace(/^(慢病|既往病史)(?:与|及)医保资料$/,'$1与用药记录')
  }
  if(locale==='en'&&/\b(?:drug|medication|prescription|medicine|tablet|vial|doses?|packs?)s?\b/i.test(value)&&
     !/entry requirements|travel insurance|visa\b/i.test(value)&&
     /\b(?:free (?:doses?|packs?)|assistance program|insurance status|insurance coverage)\b/i.test(value)){
    return value.replace(/((?:costs?|prices?|drug fees?) (?:can |may )?(?:depend on|vary with) [^.;\n]{1,80}?)(?:,? and |, )(?:your )?(?:free (?:packs?|doses?)|insurance (?:status|coverage)|(?:patient )?assistance programs?)(?=[.,;]|$)/gi,
      '$1 and the quantity needed')
  }
  return value
}

const specialClinic = /国际(?:医疗|诊疗|门诊|医院|病房|专科|部|中心)|特需|私立|外宾(?:门诊|病房)|商保直付|医保报销|医保结算|\bVIP\b|\bprivate(?! insurance)\b|\binternational(?:[- ]+(?:medical|patient|healthcare|outpatient|inpatient|care|specialist|health)){0,3}[- ]+(?:clinic|department|service|ward|centre|center|unit|outpatient|inpatient|channel|wing|hospital|rate|fee)s?\b|clínica particular|serviço privado|(?:departamento|serviço|clínica|hospital|consulta) internacional|(?:klinik|saluran|jabatan|wad|hospital) antarabangsa|(?:klinik|jalur|layanan|rumah sakit) internasional/iu
const excludedClinic = /(?:不含|不走|不选|不包括|不涉及|不去|非)(?:医院)?(?:国际(?:医疗部|部|门诊)|特需(?:门诊)?|私立医院)|(?:not (?:at |in )?|excluding |without )(?:the |an? )?(?:international (?:clinic|department|wing|ward)|private (?:clinic|hospital))/giu

export function outsideGeneralClinic(...values: (string | undefined)[]) {
  return insuredAmount(...values) || values.some(value => typeof value === 'string' &&
    specialClinic.test(value.replace(noBenefit, '').replace(excludedClinic, '')))
}
