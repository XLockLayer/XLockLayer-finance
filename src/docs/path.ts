/** True for /docs, below any base path. */
export const isDocsPath = (path: string): boolean => /\/docs(?:\.html)?\/?$/.test(path)
