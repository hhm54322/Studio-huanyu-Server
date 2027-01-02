// Remove only the retired comparison notice from archived text before
// deriving quantities, payment channel or patient-facing wording.
export const processPrefix=/^(?:与公示单项口径或金额有差异，须核对加收与接诊渠道。|Differs from public service rates\. Confirm inclusions and payer\.|Berbeda (?:dengan|dari) tarif (?:layanan )?publik\. (?:Konfirmasi|Konfirmasikan) [^.]{1,80}\.|Berbeza (?:daripada|dengan) kadar (?:perkhidmatan )?awam\. Sahkan [^.]{1,80}\.|Difere das (?:taxas|tarifas) (?:(?:do|dos|de) )?(?:serviços? públicos?|públicas)\. Confirme [^.]{1,96}\.)\s*/i
