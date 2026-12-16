import { lazy, type ReactNode } from 'react'

export class PageLoadError extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause), { cause })
    if (cause instanceof Error && cause.stack) this.stack = cause.stack
  }
}

export function lazyPage<Props extends object>(
  load: () => Promise<{ default: (props: Props) => ReactNode }>,
) {
  return lazy(() => load().catch((error: unknown) => { throw new PageLoadError(error) }))
}
