import { pathways } from './pathways.js'
import { createHash } from 'node:crypto'
import { request } from 'node:https'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

// Only permanent migrations inside the same reviewed HTTPS origin are eligible.
export function movedSource(from: string, status: number, location?: string, hops = 0) {
  if (!location || ![301, 308].includes(status) || hops >= 2 || location.length > 2048) return
  try {
    const next = new URL(location, from)
    next.hash = ''
    if (
      next.protocol === 'https:' &&
      next.origin === new URL(from).origin &&
      !next.username &&
      !next.password &&
      next.href !== from
    )
      return next.href
  } catch {
    return
  }
}
export class PublicSourceError extends Error {
  constructor(readonly reason: string) {
    super(reason)
  }
}
// Only curl's transport failures are retryable. A PDF decoder or other
// subprocess can use the same numeric exit status for invalid content.
export function curlFailure(error: unknown) {
  const code = error instanceof Error && 'code' in error ? error.code : undefined
  // curl 35 also covers certificate and protocol errors. Only a connection
  // closed by the peer is a safe reason to try the other published copy.
  if(code===35 && error instanceof Error && 'stderr' in error &&
     /(?:Connection reset by peer|unexpected eof while reading)/iu.test(String(error.stderr)))
    return new PublicSourceError('ECONNRESET')
  const reason = typeof code === 'number' && ({
    6: 'ENOTFOUND', 7: 'ECONNREFUSED', 18: 'truncated', 28: 'timeout', 56: 'ECONNRESET',
  } as Record<number, string>)[code]
  return reason ? new PublicSourceError(reason) : error
}
// All initial URLs come from the catalog. No patient input or forwarded headers.
export async function publicDocument(
  url: string,
  pages?: number[],
  charset = 'utf8',
  form?: string,
  hops = 0,
  requestTimeoutMs = 18000,
): Promise<{ doc: string; digest: string; checkedAt: string }> {
  if (form && url !== 'https://qd3y.cn/API/Handler.ashx') throw Error('Invalid public catalogue')
  const feeAnnex = url === 'https://www.beijing.gov.cn/zhengce/zhengcefagui/202611/W020261106609020409996.doc'
  const limit = feeAnnex ? 16_000_000 : url === pathways.hangzhou.url ? 9_000_000 :
    url === pathways.gastric.url ? 36_000_000 :
    new URL(url).hostname === 'www.nkjx.gov.cn' ? 12_000_000 : 7_000_000
  const seconds = pages && Object.values(pathways).some(s=>s.url===url) ? 90 :
    requestTimeoutMs<18000 ? Math.max(1,Math.ceil(requestTimeoutMs/1000)) : 35
  // Use compression for large tables and a compatible TLS client. The client never follows redirects automatically.
  let body: Buffer
  if (
    feeAnnex || url.endsWith('/fullTextXML') || Object.values(pathways).some(s => s.url === url) || [
      'www.nhsa.gov.cn','www.wuhan.gov.cn','ybj.hubei.gov.cn','www.suzhou.gov.cn','www.zs-hospital.sh.cn',
      'www.jining.gov.cn',
      'ybj.huaibei.gov.cn',
      'ybj.fujian.gov.cn',
      'www.nkjx.gov.cn',
      'www.linshu.gov.cn',
      'sfj.changde.gov.cn',
      'ybj.luan.gov.cn',
      'toothi.co.uk',
      'www.yiyang.gov.cn',
      'www.newvictoria.co.uk',
      'www.nice.org.uk',
      'www.spirehealthcare.com',
      'www.england.nhs.uk',
      'www.cms.gov',
      'www.shca.org.cn',
      'www.sgh.com.sg',
      'www.shanghai.gov.cn', 'www.cicams.ac.cn', 'www.btch.edu.cn', 'www.bjcancer.org', 'ft.shdingzhidental.com',
      'jtd.amegroups.org', 'zhlcyszz.cma-cmc.com.cn', 'www.ellhospital.cn',
      'www.bjhxzlyy.com', 'www.yantai.gov.cn',
      'en.z2hospital.com', 'jiahui.com', 'www.jiahui.com',
      'rjvpn2.rjh.com.cn',
      'summitks.com',
      'scottishmedicines.org.uk',
      'www.londonspine.com',
      'www.cicams-sz.org.cn', 'www.qqhryxyfsdryy.org.cn', 'm.thepaper.cn',
      'chinamedservices.com',
    ].includes(new URL(url).hostname)
  ) {
    const download = () => promisify(execFile)(
      'curl',
      [
        '-qsS',
        '--compressed',
        ...(url.endsWith('/fullTextXML') ? ['-H', 'Accept: application/xml'] : []),
        '--proto',
        '=https',
        '--max-time',
        String(seconds),
        '--max-filesize',
        String(limit),
        '-A',
        'Huanyu-Public-Tariff-Check/1.0',
        '-w',
        '\n%{http_code} %{redirect_url}',
        url,
      ],
      { encoding: 'buffer', maxBuffer: limit + 4096, timeout: (seconds + 2) * 1000 },
    )
    // A truncated transfer must be discarded. curl retries to a pipe can
    // concatenate the first partial PDF with the second response.
    const { stdout } = await download().catch((error:unknown) => {
      if (error instanceof Error && 'code' in error &&
          (error.code===18 || requestTimeoutMs>=18000&&[28,56].includes(Number(error.code))))return download()
      throw error
    }).catch((error:unknown) => { throw curlFailure(error) })
    const boundary = stdout.lastIndexOf(10)
    const [code, location] = stdout
      .subarray(boundary + 1)
      .toString()
      .split(' ')
    const moved = movedSource(url, Number(code), location, hops)
    if (moved) return publicDocument(moved, pages, charset, undefined, hops + 1, requestTimeoutMs)
    if (code !== '200' || boundary < 0) throw new PublicSourceError('http_' + code.slice(0, 3))
    if (boundary > limit) throw new PublicSourceError('size_limit')
    body = stdout.subarray(0, boundary)
  } else {
    const signal = AbortSignal.timeout(requestTimeoutMs)
    const headers = {
      'User-Agent': 'Huanyu-Public-Tariff-Check/1.0',
      ...(form
        ? {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Content-Length': Buffer.byteLength(form),
          }
        : {}),
      Accept: form || new URL(url).hostname === 'www.ebi.ac.uk' ? 'application/json' : pages ? 'application/pdf' : 'text/html',
    }
    const response = await new Promise<import('node:http').IncomingMessage>((resolve, reject) => {
      const req = request(
        url,
        {
          method: form ? 'POST' : 'GET',
          headers,
          signal,
          ...(new URL(url).hostname === 'www.sz.gov.cn' ? { ecdhCurve: 'X25519:prime256v1' } : {}),
        },
        resolve,
      )
      req.on('error', reject)
      req.end(form)
    })
    if (response.statusCode !== 200) {
      response.destroy()
      const status = response.statusCode ?? 0
      const moved = !form && movedSource(url, status, response.headers.location, hops)
      if (moved) return publicDocument(moved, pages, charset, undefined, hops + 1, requestTimeoutMs)
      throw new PublicSourceError(
        response.headers['x-amzn-waf-action'] === 'challenge' ? 'challenge' : 'http_' + status,
      )
    }
    const chunks: Buffer[] = []
    let size = 0
    for await (const bytes of response) {
      size += bytes.byteLength
      if (size > limit) throw Error('Document too large')
      chunks.push(bytes)
    }
    body = Buffer.concat(chunks)
  }
  const digest = createHash('sha256').update(body).digest('hex')
  let doc: string
  if (feeAnnex) {
    // This public .doc is never executed. Only accept the specific audited
    // binary and parse its contiguous, uncompressed tariff rows.
    if (body.subarray(0,8).toString('hex') !== 'd0cf11e0a1b11ae1') throw Error('Expected Word tariff')
    doc = body.toString('utf16le')
  } else if (/^https:\/\/www\.btch\.edu\.cn\/images\/2026-12\/[0-9a-f]{32}\.jpg$/.test(url)) {
    // Match the reviewed attachment by digest. Do not interpret it as HTML.
    if (body.subarray(0,3).toString('hex') !== 'ffd8ff') throw Error('Expected screening package sheet')
    doc=''
  } else if (pages) {
    if (!body.subarray(0, 5).equals(Buffer.from('%PDF-'))) throw Error('Expected PDF')
    const { PDFParse } = await import('pdf-parse')
    const pdf = new PDFParse({ data: new Uint8Array(body) })
    try {
      doc = (await pdf.getText({ partial: pages })).text
    } finally {
      await pdf.destroy()
    }
  } else doc = new TextDecoder(charset).decode(body)
  return { doc, digest, checkedAt: new Date().toISOString() }
}
