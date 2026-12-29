import { useEffect, useRef } from 'preact/hooks'
import { Mark } from '../ui/icons'
import { direct } from './director'

/**
 * The one picture behind the page. It never takes input and carries no information the text does not.
 * Until a frame is drawn, or when WebGL is missing, the flat mark and the still pictures stand in.
 */
export function Stage() {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => direct(root.current!), [])
  return (
    <>
      <div class="stage mechanism" ref={root} aria-hidden="true">
        <Mark height={420} />
        <img class="stage-still" alt="" hidden />
        <canvas />
      </div>
      <svg class="leaders" aria-hidden="true">
        <path />
      </svg>
    </>
  )
}
