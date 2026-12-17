// Phase 1 deliberately has no live adapters. A click cannot be supplied as an inquiry.
export interface WhatsAppInbound {
  countConfirmedSenders(filter: { phone: string; from: Date; until: Date }): Promise<number>
}
export interface MetaAdControl {
  pauseCampaign(campaignId: string): Promise<void>
}
export const integrations: {
  whatsapp?: WhatsAppInbound
  meta?: MetaAdControl
} = {}
