import { make } from 'ts-brand'
import { z } from 'zod'
import type { SealedCredentials as SealedCredentialsType } from '~/domain/audible/types'

export const SealedCredentials = (value: unknown) => {
  const v = z.string().min(1).parse(value)
  return make<SealedCredentialsType>()(v)
}
