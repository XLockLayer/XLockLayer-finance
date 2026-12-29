import { encode } from 'uqr'

export interface Code {
  size: number
  /** one path of unit squares, runs joined */
  path: string
  dark: (x: number, y: number) => boolean
}
/** Medium error correction and no border: whoever draws it leaves four modules of quiet ground around it. */
export function qr(text: string): Code {
  const { data, size } = encode(text, { ecc: 'M', border: 0 })
  let path = ''
  data.forEach((row, y) => {
    for (let x = 0; x < size; x++) {
      if (!row[x]) continue
      let n = 1
      while (row[x + n]) n++
      path += `M${x} ${y}h${n}v1h-${n}z`
      x += n
    }
  })
  return { size, path, dark: (x, y) => !!data[y]?.[x] }
}
