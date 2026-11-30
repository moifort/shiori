import { make } from 'ts-brand'
import { z } from 'zod'
import type { RecommendationId as RecommendationIdType } from '~/domain/recommendation/types'

export const RecommendationId = (value: unknown) => {
  const v = z.string().min(1).max(600).parse(value)
  return make<RecommendationIdType>()(v)
}
