#!/usr/bin/env bun
/**
 * Answers the age rating declaration of the version being prepared: nothing to
 * declare, 4+. The release workflow runs it before every submission, so a
 * question Apple adds is answered rather than blocking the release.
 *
 * Usage: bun scripts/appstore-age-rating.ts
 */
import { declareAgeRating } from './appstore/age-rating'

const changed = await declareAgeRating()
console.log(
  changed.length === 0
    ? 'age rating already declared'
    : `age rating declared: ${changed.join(', ')}`,
)
