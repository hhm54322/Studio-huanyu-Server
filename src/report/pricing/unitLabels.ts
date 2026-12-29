export type Languages = Record<'zh'|'en'|'id'|'ms'|'pt',string>
export const terms = (zh:string,en:string,id:string,ms:string,pt:string):Languages => ({zh,en,id,ms,pt})
