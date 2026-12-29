import { describe, expect, it } from 'vitest'
import { isDocsPath } from '../docs/path'
import { proofPath } from '../proof/path'

describe('the address of the docs page', () => {
  it('is /docs, also below a base path', () => {
    for (const p of ['/docs', '/docs/', '/docs.html', '/sub/path/docs']) expect(isDocsPath(p), p).toBe(true)
  })
  it('is nothing else', () => {
    for (const p of ['/', '/docs/x', '/mydocs', '/docs2', '/docsXhtml', '/proof/1']) expect(isDocsPath(p), p).toBe(false)
  })
  it('never takes a certificate address', () => {
    expect(proofPath('/docs')).toBeNull()
    expect(proofPath('/proof/docs')).toBe('docs')
  })
})
