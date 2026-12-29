import { useId, useState } from 'preact/hooks'
import { addressKind } from '../chain/reads'
import { checkAddress } from '../lib/validate'
import type { ContractInfo } from '../ui/hooks'
import { SearchIcon } from '../ui/icons'
import { navigate } from './route'

/** A number opens the proof page of that lock. An address opens Look up, for the token or the wallet it belongs to. */
export function Find({ contract, className }: { contract: ContractInfo; className: string }) {
  const id = useId()
  const [input, setInput] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: Event) => {
    e.preventDefault()
    if (busy) return
    const v = input.trim().replace(/^#\s*/, '')
    if (/^\d{1,30}$/.test(v)) return location.assign(new URL('proof/' + BigInt(v), document.baseURI))
    if (!/^0x/i.test(v)) return setError('Enter a lock ID, digits only, or an address that starts with 0x.')
    const a = checkAddress(v)
    if (!a.ok) return setError(a.error)
    setBusy(true)
    // When this cannot be read now, Look up says so itself and tries again.
    const by = contract.live ? await addressKind(contract.live, a.value).catch(() => 'wallet') : 'wallet'
    setBusy(false)
    setInput('')
    navigate(`app/lookup?${by}=${a.value}`)
  }

  return (
    <form class={`find ${className}`} role="search" onSubmit={submit} noValidate aria-busy={busy}>
      <label class="sr" for={id}>
        Verify lock ID or address
      </label>
      <input
        id={id}
        type="search"
        value={input}
        onInput={(e) => {
          setInput(e.currentTarget.value)
          setError('')
        }}
        placeholder="Verify lock ID or address"
        autocomplete="off"
        autocapitalize="off"
        spellcheck={false}
        enterkeyhint="search"
        aria-invalid={!!error}
        aria-describedby={id + '-m'}
      />
      <button type="submit" class="icon-btn" aria-label="Search">
        <SearchIcon />
      </button>
      <p class="find-error" id={id + '-m'} role="alert">
        {error}
      </p>
    </form>
  )
}
