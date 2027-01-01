// The source describes peripheral venous care. A partial name match for
// varices at a different anatomical site must never establish that service.
export const peripheralVaricosities=/^(?![\s\S]*(?:胃底|胃静脉|食管|食道|门脉|门静脉|肝硬化|精索|阴囊|盆腔|外阴|直肠|舌下|上肢|[oó]?es[oô]f[aá]g|[oó]?esophag|kerongkongan|gastro|g[aá]str|stomach|lambung|perut|portal|hepatic|cirrho|cirros|sirosis|test[ií]c|varicoc[ée]l|scrot|pelvi|pélvi|vulva|rectal|retais|anorekt|oesofagus|esofagus|esofag|salur makanan|saluran makanan))[\s\S]*(?:静脉曲张|\b(?:varicose veins?|varizes|veias varicosas|vena varikos[ae]?|urat varikos|vena varikosa|varises)\b)/iu

// A tonsillar primary belongs to the oropharynx. Do not map a general
// mention of throat pain or a cervical lymph node to a confirmed site.
export const oropharyngealCancer=/口咽(?:部)?(?:鳞状细胞|鳞)?癌|扁桃体(?:鳞状细胞|鳞)?癌|\b(?:(?:oropharyngeal|tonsillar|tonsil) (?:squamous cell )?(?:cancer|carcinoma|SCC)|(?:carcinoma|cancer|SCC) of (?:the )?(?:(?:right|left) )?(?:tonsil|oropharynx))\b/i
// Oral cavity malignancy and dentistry are different referral and fee scopes.
// Keep the object next to "oral" so that oral medication is not a tumour site.
export const oralCancer =
  /(?:口腔(?:黏膜|粘膜)?|舌(?:体|部)?|牙龈|口底|颊黏膜|唇部?)(?:鳞状细胞|鳞|鳞状上皮细胞)?癌|口腔恶性肿瘤|\b(?:(?:oral(?: cavity)?|mouth|tongue|gingival|lip) (?:squamous[- ]cell )?(?:cancer|carcinoma)|(?:cancer|carcinoma) of the (?:oral cavity|mouth|tongue|gums?)|OSCC|kan[ks]er mulut|câncer (?:da boca|oral))\b/i

// Keep age interpretation shared by clinic eligibility and patient-facing
// studies. A cancer stage, a dosage, and a treatment interval are not ages.
export function statedAges(text:string) {
  const ages = new Set<number>()
  for (const hit of text.normalize('NFKC').matchAll(
    /(?<![\d.])(\d{1,3})\s*(?:周?岁(?!时|那年)|[- ]?years?[- ]?old\b|y[./]?o\b\.?|anos\b|tahun\b)|(?:年龄(?:为)?|\b(?:aged?|idade|usia|umur)\b)\s*[:=]?\s*(\d{1,3})\b(?!\.\d)|(?:\bI(?:\s+am|['’]m)|\bthe patient is|我今年)\s*(\d{1,3})(?=\s*(?:[;!?，。；,]|[.](?!\d)|$|and\b))|\b(\d{1,2})[- ]months?[- ]old\b/giu,
  )){
    const n=hit[4]? Math.floor(Number(hit[4])/12) : Number(hit[1]||hit[2]||hit[3])
    if(n<=125)ages.add(n)
  }
  return [...ages]
}

// Do not present a general adult listing for an explicitly paediatric request.
export function paediatricRequest(birth: string|undefined|null, text:string, now = Date.now()) {
  if(birth) {
    const today = new Date(now+8*3600000).toISOString().slice(0,10)
    const cutoff = String(Number(today.slice(0,4))-18) + today.slice(4)
    const date = String(birth).slice(0,10)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0,10) !== date || date > cutoff) return true
  }
  return /儿童|小儿|小孩|未成年|青少年|儿科|未满\s*(?:18|十八)|婴幼儿|婴儿|幼儿|p[ae]+di[áa]tric|pediatria|infantil|\b(?:child(?:ren)?|infant|toddler|adolescent)\b|under 18|criança|kanak-kanak|\banak\b/iu.test(text) ||
    statedAges(text).some(age=>age<18)
}

export function patientAge(intake: string, dob?: string | null) {
  if (paediatricRequest(dob, intake)) return 0
  if (dob && Number.isFinite(Date.parse(dob))) {
    const now = new Date(new Date().getTime() + 8 * 3600000).toISOString().slice(0, 10)
    return Number(now.slice(0, 4)) - Number(dob.slice(0, 4)) - Number(now.slice(5) < dob.slice(5))
  }
  const stated = statedAges(intake)
  return stated.length === 1 ? stated[0] : Number.NaN
}
