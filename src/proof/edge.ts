import { readLocks } from '../chain/reads'
import { resolveContract } from '../config/register'
import { CONTRACT } from '../config/registry'
import { SITE_URL } from '../config/site'
import { composeCard } from './card'
import { certificateUrl, certify, headOf, parseId, versionOf, type Certificate, type Head } from './certificate'

/*
 * What runs on Cloudflare Pages: the social tags of /proof/{id} and the picture of /api/og/{id}.png.
 * No keys, no environment variables. The address, the network and the reads are the ones the page uses.
 */
export interface PagesContext {
  request: Request
  params: Record<string, string | string[] | undefined>
  env: { ASSETS: { fetch: (input: Request | URL | string) => Promise<Response> } }
  waitUntil: (p: Promise<unknown>) => void
}

type Answer = { state: 'found'; certificate: Certificate } | { state: 'missing' | 'invalid' | 'absent' | 'unreachable' }

const KEEP_SECONDS = 30
const PATIENCE_MS = 7_000
const entry = resolveContract(CONTRACT)
const edgeCache = () => (globalThis as { caches?: { default?: Cache } }).caches?.default

async function answer(raw: string, ctx: PagesContext): Promise<Answer> {
  const id = parseId(raw)
  if (id === null) return { state: 'invalid' }
  if (entry.kind !== 'stated') return { state: 'absent' }
  const cache = edgeCache()
  const key = `${SITE_URL}/__lock/${entry.address}/${id}`
  const hit = await cache?.match(key).catch(() => undefined)
  if (hit) return (await hit.json()) as Answer
  let late: ReturnType<typeof setTimeout> | undefined
  try {
    const [row] = await Promise.race([
      readLocks(entry.address, [id]),
      new Promise<never>((_, no) => {
        late = setTimeout(() => no(new Error('late')), PATIENCE_MS)
      }),
    ])
    if (!row || 'error' in row) return { state: 'unreachable' }
    const certificate = certify(row, entry.address)
    const result: Answer = certificate ? { state: 'found', certificate } : { state: 'missing' }
    // An answer with gaps is never kept, and a missing lock only briefly: it may be created a moment later.
    if (cache && !certificate?.partial)
      ctx.waitUntil(cache.put(key, Response.json(result, { headers: { 'Cache-Control': `public, max-age=${certificate ? KEEP_SECONDS : 5}` } })).catch(() => {}))
    return result
  } catch {
    return { state: 'unreachable' }
  } finally {
    clearTimeout(late)
  }
}

const STATUS = { found: 200, missing: 404, invalid: 404, absent: 404, unreachable: 503 } as const
const TROUBLE = {
  missing: ['There is no such lock', 'The XLock contract has no lock with this ID.'],
  invalid: ['This is not a lock ID', 'A certificate address ends in a lock ID, digits only.'],
  absent: ['Certificates are not available yet', 'Certificates are read from the XLock contract, which is not live yet.'],
  unreachable: ['The lock could not be read', 'X Layer did not answer. Try again in a moment.'],
} as const

export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/** Swaps the general social tags of index.html for those of one certificate. Every value is escaped here. */
export function rewriteHead(html: string, h: Head): string {
  const meta = (kind: 'name' | 'property', key: string, value: string) => `<meta ${kind}="${key}" content="${escapeHtml(value)}" />`
  const tags = [
    `<title>${escapeHtml(h.title)}</title>`,
    meta('name', 'description', h.description),
    ...(h.index ? [`<link rel="canonical" href="${escapeHtml(h.url)}" />`] : [meta('name', 'robots', 'noindex')]),
    meta('property', 'og:type', 'website'),
    meta('property', 'og:site_name', 'XLock'),
    meta('property', 'og:title', h.title),
    meta('property', 'og:description', h.description),
    meta('property', 'og:url', h.url),
    meta('property', 'og:image', h.image),
    meta('property', 'og:image:secure_url', h.image),
    meta('property', 'og:image:type', 'image/png'),
    meta('property', 'og:image:width', '1200'),
    meta('property', 'og:image:height', '630'),
    meta('property', 'og:image:alt', h.alt),
    meta('name', 'twitter:card', 'summary_large_image'),
    meta('name', 'twitter:title', h.title),
    meta('name', 'twitter:description', h.description),
    meta('name', 'twitter:image', h.image),
    meta('name', 'twitter:image:alt', h.alt),
  ]
  return html
    .replace(/[ \t]*<title>[\s\S]*?<\/title>\r?\n?|[ \t]*<meta\s+(?:name="(?:description|robots|twitter:[^"]*)"|property="og:[^"]*")[^>]*>\r?\n?|[ \t]*<link\s+rel="canonical"[^>]*>\r?\n?/gi, '')
    .replace(/<meta charset="utf-8"\s*\/?>/i, (m) => `${m}\n    <base href="/" />\n    ${tags.join('\n    ')}`)
    .replace(/(<div id="root">)[\s\S]*?(<\/div>)/i, (_, a: string, b: string) => `${a}<p style="padding: 24px">${escapeHtml(h.alt)} Independent project, not affiliated with OKX or X Layer.</p>${b}`)
}

const only = (ctx: PagesContext) => ctx.request.method === 'GET' || ctx.request.method === 'HEAD'
const refuse = () => new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' } })
const body = (ctx: PagesContext, b: BodyInit) => (ctx.request.method === 'HEAD' ? null : b)

export async function proofPage(ctx: PagesContext): Promise<Response> {
  if (!only(ctx)) return refuse()
  const parts = [ctx.params.path ?? []].flat().filter(Boolean)
  const raw = parts.length === 1 ? parts[0]! : ''
  const [shell, found] = await Promise.all([ctx.env.ASSETS.fetch(new URL('/', ctx.request.url)), answer(raw, ctx)])
  let head: Head
  if (found.state === 'found') head = headOf(found.certificate)
  else {
    const [title, description] = TROUBLE[found.state]
    const id = parseId(raw)
    head = { title: `${title} · XLock`, description, url: id === null ? `${SITE_URL}/` : certificateUrl(id.toString()), image: `${SITE_URL}/certificate/xlock.png`, alt: `${title}. ${description}`, index: false }
  }
  const headers = new Headers(shell.headers)
  for (const h of ['Content-Length', 'ETag', 'Last-Modified', 'Content-Encoding']) headers.delete(h)
  headers.set('Content-Type', 'text/html; charset=utf-8')
  headers.set('Cache-Control', found.state === 'found' ? `public, max-age=${KEEP_SECONDS}` : 'no-store')
  if (found.state === 'unreachable') headers.set('Retry-After', '30')
  return new Response(body(ctx, rewriteHead(await shell.text(), head)), { status: STATUS[found.state], headers })
}

export async function cardImage(ctx: PagesContext): Promise<Response> {
  if (!only(ctx)) return refuse()
  const url = new URL(ctx.request.url)
  const file = /^(\d+)\.png$/.exec([ctx.params.file ?? ''].flat().join('/'))
  const found = await answer(file?.[1] ?? '', ctx)
  const headers: Record<string, string> = { 'Content-Type': 'image/png', 'X-Content-Type-Options': 'nosniff', 'Access-Control-Allow-Origin': '*' }
  const asset = async (path: string) => {
    const r = await ctx.env.ASSETS.fetch(new URL(path, ctx.request.url))
    if (!r.ok) throw new Error(path)
    return new Uint8Array(await r.arrayBuffer())
  }
  if (found.state !== 'found') {
    if (found.state === 'unreachable') headers['Retry-After'] = '30'
    return new Response(body(ctx, await asset('/certificate/xlock.png')), { status: STATUS[found.state], headers: { ...headers, 'Cache-Control': 'no-store' } })
  }
  const c = found.certificate
  const version = versionOf(c)
  // The address asked for never decides what is drawn; a current version number only allows it to be kept longer.
  headers['Cache-Control'] = `public, max-age=${url.searchParams.get('v') === version ? 86_400 : KEEP_SECONDS}`
  headers['ETag'] = `"${version}"`
  const cache = edgeCache()
  const key = `${SITE_URL}/__card/${c.contract}/${c.id}/${version}`
  const kept = await cache?.match(key).catch(() => undefined)
  const png = kept ? new Uint8Array(await kept.arrayBuffer()) : await composeCard(c, asset)
  if (!kept) {
    if (cache) ctx.waitUntil(cache.put(key, new Response(png, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' } })).catch(() => {}))
  }
  return new Response(body(ctx, png), { headers })
}

/** Anything else under /api answers as an API does, never with the page. */
export const noSuchEndpoint = () => Response.json({ error: 'not found' }, { status: 404, headers: { 'Cache-Control': 'no-store' } })
