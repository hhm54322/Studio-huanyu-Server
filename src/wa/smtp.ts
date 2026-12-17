import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { resolve4 } from 'node:dns/promises'
import nodemailer from 'nodemailer'
import { z } from 'zod'
export const senderSchema = z
  .object({
    host: z
      .string()
      .trim()
      .toLowerCase()
      .max(253)
      .regex(/^(?:[a-z0-9][a-z0-9-]{0,62}\.)+[a-z]{2,63}$/),
    port: z.union([z.literal(465), z.literal(587)]),
    user: z
      .string()
      .trim()
      .min(1)
      .max(254)
      .regex(/^[^\s\x00-\x1f]+$/),
    from: z.string().email().max(254),
    password: z.string().min(1).max(512),
  })
  .strict()
type Input = z.infer<typeof senderSchema>
export type Sender = Omit<Input, 'password'>
function key() {
  const k = process.env.WA_MAIL_KEY
  if (!k || !/^[0-9a-f]{64}$/.test(k)) throw Error('Missing WA_MAIL_KEY')
  return Buffer.from(k, 'hex')
}
function aad(s: Sender) {
  return Buffer.from(JSON.stringify([s.host, s.port, s.user, s.from]))
}
export function seal(input: Input) {
  const { password, ...config } = input
  const iv = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', key(), iv)
  cipher.setAAD(aad(config))
  const body = Buffer.concat([cipher.update(password, 'utf8'), cipher.final()])
  return { config, secret: Buffer.concat([iv, cipher.getAuthTag(), body]) }
}
export function unseal(config: Sender, secret: Buffer) {
  const cipher = createDecipheriv('aes-256-gcm', key(), secret.subarray(0, 12))
  cipher.setAAD(aad(config))
  cipher.setAuthTag(secret.subarray(12, 28))
  return Buffer.concat([cipher.update(secret.subarray(28)), cipher.final()]).toString()
}
export async function transport(s: Sender, password: string) {
  // Pin the public DNS result for this connection and retain TLS hostname checks.
  const ip = (await resolve4(s.host)).find((address) => {
    const [a, b, c] = address.split('.').map(Number)
    return !(
      [0, 10, 127].includes(a) ||
      a >= 224 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99))) ||
      (a === 198 && [18, 19, 51].includes(b)) ||
      (a === 203 && b === 0 && c === 113)
    )
  })
  if (!ip) throw Error('SMTP requires a public address')
  return nodemailer.createTransport({
    host: ip,
    port: s.port,
    secure: s.port === 465,
    requireTLS: true,
    tls: { servername: s.host, rejectUnauthorized: true, minVersion: 'TLSv1.2' },
    auth: { user: s.user, pass: password },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 15000,
    disableFileAccess: true,
    disableUrlAccess: true,
  })
}
