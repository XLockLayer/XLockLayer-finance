/** What stands after /proof/ in the address, or null on any other page. */
export function proofPath(path: string): string | null {
  const m = /^(?:.*)?\/proof(?:\/(.*?))?\/?$/.exec(path)
  return m ? (m[1] ?? '') : null
}
