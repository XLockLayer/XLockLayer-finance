import { useEffect, useRef, useState } from 'preact/hooks'
import { useCopy } from '../ui/common'
import { fileName, postOnX, shareText, type Certificate } from './certificate'

const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()
const picture = async (src: string) => {
  const i = new Image()
  i.src = new URL(src, document.baseURI).href
  await i.decode()
  return i
}

/** Draws the certificate at 2400 x 1260 in the browser, from the record already on the page, and saves it. */
export async function renderPicture(c: Certificate): Promise<Blob> {
  const { drawCertificate, SIZE, TEXT, WIDE } = await import('./draw')
  const dark = c.kind === 'burn'
  const light = c.kind === 'completed'
  const text = c.amount + c.unit + c.id
  const [art, steel] = await Promise.all([
    picture(`certificate/${c.kind}.webp`),
    picture(`certificate/steel-${dark ? 'dark' : 'light'}.webp`),
    ...[`300 100px ${WIDE}`, `600 50px ${WIDE}`, `400 32px ${TEXT}`, `500 46px ${TEXT}`, `600 32px ${TEXT}`].map((f) => document.fonts.load(f, text + 'XLock')),
  ])
  const canvas = document.createElement('canvas')
  canvas.width = SIZE.width
  canvas.height = SIZE.height
  // Kept in ordinary memory: a canvas on the graphics card comes out empty if the graphics process restarts.
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('no canvas')
  drawCertificate(ctx, c, art, steel, {
    text: token(light ? '--brand-ink' : '--brand-white'),
    soft: token(light ? '--brand-slate' : '--brand-stone'),
    etch: token(dark ? '--brand-silver' : '--brand-ink'),
    edge: dark ? token('--brand-black') : token('--brand-white') + '8c',
    tile: dark ? token('--brand-silver') : null,
    code: token('--brand-ink'),
  })
  return new Promise((yes, no) => canvas.toBlob((b) => (b && !ctx.isContextLost?.() ? yes(b) : no(new Error('no picture'))), 'image/png'))
}

function Download({ c }: { c: Certificate }) {
  const [state, set] = useState<'idle' | 'busy' | 'failed'>('idle')
  const save = async () => {
    set('busy')
    try {
      const url = URL.createObjectURL(await renderPicture(c))
      const a = document.createElement('a')
      a.href = url
      a.download = fileName(c)
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
      set('idle')
    } catch {
      set('failed')
    }
  }
  return (
    <button type="button" class="btn" onClick={save} disabled={state === 'busy'}>
      {state === 'busy' ? 'Drawing the image' : state === 'failed' ? 'Try the image again' : 'Download image'}
    </button>
  )
}

/** Every action here is started by the person. Posting happens on X, by them. */
export function Share({ certificate: c, brief }: { certificate: Certificate; brief?: boolean }) {
  const { state, copy } = useCopy(c.url)
  const [native, setNative] = useState(false)
  const data = useRef<ShareData>({})
  data.current = { title: c.title, text: shareText(c).split('\n\nView the')[0], url: c.url }
  useEffect(() => setNative(typeof navigator.share === 'function' && (navigator.canShare?.(data.current) ?? true)), [])
  return (
    <div class="share" role="group" aria-label="Share this certificate">
      <a class="btn btn-solid" href={postOnX(c)} target="_blank" rel="noopener noreferrer">
        Share on X
      </a>
      <button type="button" class="btn" onClick={copy}>
        <span aria-live="polite">{state === 'done' ? 'Link copied' : state === 'failed' ? 'Copy failed' : 'Copy link'}</span>
      </button>
      {!brief && <Download c={c} />}
      {native && !brief && (
        <button type="button" class="btn" onClick={() => navigator.share(data.current).catch(() => {})}>
          More options
        </button>
      )}
      {brief && (
        <a class="btn" href={`proof/${c.id}`}>
          Open certificate
        </a>
      )}
    </div>
  )
}
