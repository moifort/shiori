/**
 * Shiori's age rating: nothing to declare, 4+.
 *
 * Apple adds questions from time to time (Shared Location and Dating and
 * Relationships on 2026-11-19), and a declaration with an unanswered question
 * blocks the next submission. The declaration is editable only on the app info
 * of a version being prepared, so the release workflow answers it before every
 * submission, and `appstore-setup.ts` once.
 */
import { api, appId, type Collection, patch, type Single } from './connect'

// Every yes/no at no, every descriptor at its "none". A fresh declaration holds
// nulls, so the fields are named rather than read back.
const NO = [
  'advertising',
  'ageAssurance',
  'datingAndRelationships',
  'gambling',
  'healthOrWellnessTopics',
  'lootBox',
  'messagingAndChat',
  'parentalControls',
  'sharedLocation',
  'socialMedia',
  'socialMediaAgeRestricted',
  'unrestrictedWebAccess',
  'userGeneratedContent',
]
const NONE = [
  'alcoholTobaccoOrDrugUseOrReferences',
  'contests',
  'gamblingSimulated',
  'gunsOrOtherWeapons',
  'horrorOrFearThemes',
  'matureOrSuggestiveThemes',
  'medicalOrTreatmentInformation',
  'profanityOrCrudeHumor',
  'sexualContentGraphicAndNudity',
  'sexualContentOrNudity',
  'violenceCartoonOrFantasy',
  'violenceRealistic',
  'violenceRealisticProlongedGraphicOrSadistic',
]

export const declaration: Record<string, boolean | string> = Object.fromEntries([
  ...NO.map((key) => [key, false]),
  ...NONE.map((key) => [key, 'NONE']),
])

/** The app info a release is preparing; the one on sale is frozen. */
export const editableAppInfo = async () => {
  const infos = await api<Collection<{ state: string }>>(`/v1/apps/${await appId()}/appInfos`)
  const frozen = [
    'READY_FOR_DISTRIBUTION',
    'REPLACED_WITH_NEW_INFO',
    'WAITING_FOR_REVIEW',
    'IN_REVIEW',
  ]
  const info = infos.data.find((i) => !frozen.includes(i.attributes.state))
  if (!info)
    throw new Error(`No editable app info: ${infos.data.map((i) => i.attributes.state).join(', ')}`)
  return info
}

/** Answers every question of the declaration; returns the ones that were not answered yet. */
export const declareAgeRating = async () => {
  const info = await editableAppInfo()
  const current = await api<Single<Record<string, unknown>>>(
    `/v1/appInfos/${info.id}/ageRatingDeclaration`,
  )
  const changed = Object.keys(declaration).filter(
    (key) => current.data.attributes[key] !== declaration[key],
  )
  if (changed.length > 0)
    await patch(`/v1/ageRatingDeclarations/${current.data.id}`, {
      type: 'ageRatingDeclarations',
      id: current.data.id,
      attributes: declaration,
    })
  return changed
}
