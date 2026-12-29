// The source describes peripheral venous care. A partial name match for
// varices at a different anatomical site must never establish that service.
export const peripheralVaricosities=/^(?![\s\S]*(?:胃底|胃静脉|食管|食道|门脉|门静脉|肝硬化|精索|阴囊|盆腔|外阴|直肠|舌下|上肢|[oó]?es[oô]f[aá]g|[oó]?esophag|kerongkongan|gastro|g[aá]str|stomach|lambung|perut|portal|hepatic|cirrho|cirros|sirosis|test[ií]c|varicoc[ée]l|scrot|pelvi|pélvi|vulva|rectal|retais|anorekt|oesofagus|esofagus|esofag|salur makanan|saluran makanan))[\s\S]*(?:静脉曲张|\b(?:varicose veins?|varizes|veias varicosas|vena varikos[ae]?|urat varikos|vena varikosa|varises)\b)/iu

// Do not present a general adult listing for an explicitly paediatric request.
export function paediatricRequest(birth: string|undefined|null, text:string, now = Date.now()) {
  if(birth) {
    const today = new Date(now+8*3600000).toISOString().slice(0,10)
    const cutoff = String(Number(today.slice(0,4))-18) + today.slice(4)
    const date = String(birth).slice(0,10)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0,10) !== date || date > cutoff) return true
  }
  return /儿童|小儿|未成年|青少年|儿科|未满|p[ae]+di[áa]tric|pediatria|infantil|child(?:ren)?\b|adolescent|under 18|criança|kanak-kanak|anak\b|(?:^|[^\d])(?:[0-9]|1[0-7])\s*(?:岁|[- ]?years?[- ]old|y\.?o\.?\b|anos|tahun)|(?:age[d]?|idade|usia|umur)\s*[: ]?\s*(?:[0-9]|1[0-7])\b/iu.test(text)
}
