// Business documents keep their original nested fields and IDs. Index and
// constrain the identifiers used for joins, access checks and reconciliation.
export const tables = {
  partner: 'channel_partners',
  patient: 'channel_patients',
  user: 'channel_accounts',
  order: 'channel_orders',
  payment: 'channel_payments',
  commission: 'channel_commissions',
  meeting: 'channel_meetings',
  coordination: 'channel_coordination',
  ticket: 'channel_tickets',
  refund: 'channel_refunds',
  document: 'channel_documents',
  content: 'channel_content',
  audit: 'channel_audit',
} as const
export type Kind = keyof typeof tables

const links: Partial<Record<Kind, Array<[string, Kind, boolean?]>>> = {
  patient: [['partner', 'partner']],
  user: [
    ['patient', 'patient'],
    ['partner', 'partner'],
  ],
  order: [['patient', 'patient', true]],
  payment: [['order', 'order', true]],
  commission: [
    ['order', 'order', true],
    ['partner', 'partner', true],
  ],
  meeting: [['patient', 'patient', true]],
  coordination: [['meeting', 'meeting', true]],
  ticket: [['patient', 'patient', true]],
  refund: [
    ['patient', 'patient', true],
    ['order', 'order', true],
  ],
  document: [['patient', 'patient', true]],
}
const definitions = (Object.keys(tables) as Kind[])
  .map((kind) => {
    const table = tables[kind]
    const refs = links[kind] || []
    return `
    CREATE TABLE IF NOT EXISTS ${table} (
      seq BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE,
      id UUID PRIMARY KEY,
      doc JSONB NOT NULL CHECK (doc ? 'id' AND doc->>'id' = id::text)
      ${refs
        .map(
          ([field, to, required]) => `,
      ${field}_id UUID GENERATED ALWAYS AS ((doc->>'${field}')::uuid) STORED ${required ? 'NOT NULL' : ''}
        REFERENCES ${tables[to]}(id) DEFERRABLE INITIALLY DEFERRED`,
        )
        .join('')}
    );
    ${refs.map(([field]) => `CREATE INDEX IF NOT EXISTS ${table}_${field}_idx ON ${table}(${field}_id);`).join('\n')}
  `
  })
  .join('\n')

export const channelMigrationSql = `
${definitions}
CREATE UNIQUE INDEX IF NOT EXISTS channel_login ON channel_accounts (lower(doc->>'email'));
CREATE UNIQUE INDEX IF NOT EXISTS channel_patient_account ON channel_accounts (patient_id) WHERE patient_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS channel_code ON channel_partners ((doc->>'code'));
CREATE UNIQUE INDEX IF NOT EXISTS channel_contact ON channel_patients ((doc->>'key'));
CREATE UNIQUE INDEX IF NOT EXISTS channel_payment_ref ON channel_payments ((doc->>'ref'));
CREATE UNIQUE INDEX IF NOT EXISTS channel_commission_order ON channel_commissions (order_id) WHERE doc->>'adjustment' IS NULL;
CREATE INDEX IF NOT EXISTS channel_patient_owners ON channel_patients USING gin ((doc->'owners'));
CREATE INDEX IF NOT EXISTS channel_document_parent ON channel_documents ((doc->>'parent'));
CREATE INDEX IF NOT EXISTS channel_document_file ON channel_documents ((doc->>'file'));
CREATE TABLE IF NOT EXISTS channel_sessions (
  token TEXT PRIMARY KEY,
  uid UUID NOT NULL REFERENCES channel_accounts(id) ON DELETE CASCADE,
  expires TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS channel_sessions_expiry ON channel_sessions (expires);
CREATE INDEX IF NOT EXISTS channel_sessions_uid ON channel_sessions (uid);
CREATE TABLE IF NOT EXISTS portal_sessions (
  token TEXT PRIMARY KEY,
  uid UUID NOT NULL REFERENCES channel_accounts(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  scope UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  verified BOOLEAN NOT NULL DEFAULT false,
  expires TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS portal_sessions_uid ON portal_sessions (uid);
CREATE INDEX IF NOT EXISTS portal_sessions_expiry ON portal_sessions (expires);
CREATE TABLE IF NOT EXISTS portal_email_codes (
  email TEXT PRIMARY KEY,
  challenge TEXT NOT NULL,
  digest TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
${['report_submissions', 'professional_report_submissions'].map((table) => `
ALTER TABLE ${table}
  ADD COLUMN IF NOT EXISTS portal_account_id UUID REFERENCES channel_accounts(id),
  ADD COLUMN IF NOT EXISTS channel_ticket_id UUID REFERENCES channel_tickets(id),
  ADD COLUMN IF NOT EXISTS portal_scope UUID;
CREATE INDEX IF NOT EXISTS ${table}_portal_history
  ON ${table} (portal_account_id, portal_scope, created_at DESC)
  WHERE portal_account_id IS NOT NULL;
`).join('')}
CREATE TABLE IF NOT EXISTS channel_files (
  id UUID PRIMARY KEY, mime TEXT NOT NULL, data BYTEA NOT NULL
);
CREATE TABLE IF NOT EXISTS channel_requests (
  uid TEXT NOT NULL, request TEXT NOT NULL, result JSONB NOT NULL, PRIMARY KEY (uid, request)
);
CREATE TABLE IF NOT EXISTS channel_imports (
  source TEXT PRIMARY KEY, counts JSONB NOT NULL, imported_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE consultation_submissions
  ADD COLUMN IF NOT EXISTS channel_patient_id UUID REFERENCES channel_patients(id),
  ADD COLUMN IF NOT EXISTS channel_ticket_id UUID REFERENCES channel_tickets(id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_channel_consultation_ticket ON consultation_submissions(channel_ticket_id);
CREATE INDEX IF NOT EXISTS idx_channel_consultation_patient ON consultation_submissions(channel_patient_id);
`
