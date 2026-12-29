import type { ComponentChildren } from 'preact'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { NETWORK } from '../config/network'
import { explorerAddressUrl } from '../config/registry'
import type { LockStatus } from '../contract/constants'
import { shortAddress } from '../lib/format'
import { CheckIcon, CloseIcon, CopyIcon, ExternalIcon } from './icons'

export function useCopy(text: string) {
  const [state, set] = useState<'idle' | 'done' | 'failed'>('idle')
  const timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      set('done')
    } catch {
      set('failed')
    }
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => set('idle'), 2000)
  }
  return { state, copy }
}

export function CopyButton({ text, what }: { text: string; what: string }) {
  const { state, copy } = useCopy(text)
  return (
    <button type="button" class="icon-btn" onClick={copy} aria-label={`Copy ${what}`}>
      {state === 'done' ? <CheckIcon /> : <CopyIcon />}
      <span class={state === 'idle' ? 'sr' : 'toast'} role="status">
        {state === 'done' ? 'Copied' : state === 'failed' ? 'Copy failed, select the text' : ''}
      </span>
    </button>
  )
}

export function Address({ value, full, what = 'address', link = true }: { value: string; full?: boolean; what?: string; link?: boolean }) {
  return (
    <span class={full ? 'address address-full' : 'address'}>
      <span class="mono" title={value}>
        {full ? value : shortAddress(value)}
      </span>
      <span class="address-tools">
        <CopyButton text={value} what={what} />
        {link && (
          <a class="icon-btn" href={explorerAddressUrl(value)} target="_blank" rel="noopener noreferrer" aria-label={`View ${what} on ${NETWORK.explorer.name}`}>
            <ExternalIcon />
          </a>
        )}
      </span>
    </span>
  )
}

const STATUS_TEXT: Record<LockStatus, string> = { LOCKED: 'Locked', CLAIMABLE: 'Claimable', UNLOCKED: 'Withdrawn', BURNED: 'Burned', NOT_FOUND: 'Not found' }
/** Shape and word, never colour alone. */
export const StatusMark = ({ status }: { status: LockStatus }) => (
  <span class={`status status-${status.toLowerCase()}`}>
    <span class="status-shape" aria-hidden="true" />
    {STATUS_TEXT[status]}
  </span>
)

export function Dialog({ title, onClose, locked, children }: { title: string; onClose: () => void; locked?: boolean; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  const lockedRef = useRef(locked)
  lockedRef.current = locked
  // Layout effect: the opener is read before the dialog takes focus, and restored before it is removed.
  useLayoutEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    const d = ref.current!
    d.showModal()
    return () => {
      d.close()
      opener?.isConnected && opener.focus()
    }
  }, [])
  return (
    <dialog
      ref={ref}
      class="dialog"
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault()
        if (!lockedRef.current) onClose()
      }}
    >
      <div class="dialog-head">
        <h2 id={id}>{title}</h2>
        <button type="button" class="icon-btn" onClick={onClose} disabled={locked} aria-label="Close">
          <CloseIcon />
        </button>
      </div>
      {children}
    </dialog>
  )
}

export const Row = ({ label, children }: { label: string; children: ComponentChildren }) => (
  <div class="row">
    <dt>{label}</dt>
    <dd>{children}</dd>
  </div>
)

export const Note = ({ children, tone }: { children: ComponentChildren; tone?: 'error' | 'done' }) => (
  <div class={`note${tone ? ' note-' + tone : ''}`} role={tone === 'error' ? 'alert' : 'status'}>
    {children}
  </div>
)

export function Field({ label, hint, error, extra, className = '', children }: { label: string; className?: string; hint?: ComponentChildren; error?: string; extra?: ComponentChildren; children: (ids: { id: string; 'aria-describedby': string; 'aria-invalid': boolean }) => ComponentChildren }) {
  const id = useId()
  return (
    <div class={`field ${className}${error ? ' has-error' : ''}`}>
      <div class="field-head">
        <label for={id}>{label}</label>
        {extra}
      </div>
      {children({ id, 'aria-describedby': id + '-m', 'aria-invalid': !!error })}
      <p class="field-msg" id={id + '-m'} aria-live="polite">
        {error ? <strong>{error}</strong> : hint}
      </p>
    </div>
  )
}
