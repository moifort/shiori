#!/usr/bin/env bun
/**
 * Sets up the retention message App Store shows a Premium subscriber who is about to
 * cancel: its header and body in every language of the listing, on both subscriptions.
 * Idempotent: a second run changes nothing and says so. It never submits the message for
 * review; that is done in App Store Connect, once its preview has been checked.
 *
 * The text cannot name a price, a discount or a free period (App Review rejects it: every
 * subscriber reads it, eligible to an offer or not). It says what Premium keeps doing. No
 * retention offer: decided 2026-12-01, a pricing decision left for later.
 *
 * The image (infra/appstore/retention-message.jpg, drawn by scripts/retention-image.swift)
 * is shown beside the text. It goes into the app's asset library, then is placed on the
 * message's version; an image already placed under the same file name is left alone.
 *
 * Usage: bun scripts/appstore-retention.ts
 */
import { readFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { api, appId, type Collection, patch, post } from './appstore/connect'

const IMAGE = join(import.meta.dir, '../infra/appstore/retention-message.jpg')

const REFERENCE_NAME = 'Premium — rester abonné'

const SUBSCRIPTIONS = {
  yearly: '6812012349',
  monthly: '6818600494',
}

// The body holds 144 characters at most, the API says; the header is the short promise.
const TEXT: Record<string, { header: string; body: string }> = {
  'fr-FR': {
    header: 'Vos séries continuent',
    body:
      'Kindle et Audible à jour chaque nuit, une alerte à chaque nouveau tome de vos séries, ' +
      'les découvertes du mois et vos statistiques.',
  },
  'en-US': {
    header: 'Your series keep going',
    body:
      'Kindle and Audible synced every night, an alert for each new volume of your series, ' +
      "the month's discoveries and your reading stats.",
  },
}

const log = (line: string) => console.log(line)
const app = await appId()

type Message = { referenceName: string }
const messages = await api<Collection<Message>>(`/v1/apps/${app}/retentionMessages`)
const message =
  messages.data.find((each) => each.attributes.referenceName === REFERENCE_NAME) ??
  (
    await post<{ data: Collection<Message>['data'][number] }>('/v1/retentionMessages', {
      type: 'retentionMessages',
      attributes: { referenceName: REFERENCE_NAME },
      relationships: { app: { data: { type: 'apps', id: app } } },
    })
  ).data
log(`message ${message.id}`)

// The version being edited: a draft, or a new one when the last is published or in review.
const EDITABLE = ['PREPARE_FOR_SUBMISSION', 'REJECTED', 'DEVELOPER_REJECTED']
type Version = { state: string }
const versions = await api<Collection<Version>>(`/v1/retentionMessages/${message.id}/versions`)
const version =
  versions.data.find((each) => EDITABLE.includes(each.attributes.state)) ??
  (
    await post<{ data: Collection<Version>['data'][number] }>('/v1/retentionMessageVersions', {
      type: 'retentionMessageVersions',
      relationships: { retentionMessage: { data: { type: 'retentionMessages', id: message.id } } },
    })
  ).data
log(`version ${version.id} (${version.attributes.state})`)

type Localization = { locale: string; header: string | null; body: string | null }
const localizations = await api<Collection<Localization>>(
  `/v1/retentionMessageVersions/${version.id}/localizations`,
)
for (const [locale, { header, body }] of Object.entries(TEXT)) {
  const existing = localizations.data.find((each) => each.attributes.locale === locale)
  if (existing?.attributes.header === header && existing.attributes.body === body) {
    log(`${locale}: unchanged`)
    continue
  }
  if (existing) {
    await patch(`/v1/retentionMessageLocalizations/${existing.id}`, {
      type: 'retentionMessageLocalizations',
      id: existing.id,
      attributes: { header, body },
    })
  } else {
    await post('/v1/retentionMessageLocalizations', {
      type: 'retentionMessageLocalizations',
      attributes: { locale, header, body },
      relationships: {
        retentionMessageVersion: { data: { type: 'retentionMessageVersions', id: version.id } },
      },
    })
  }
  log(`${locale}: header and body set`)
}

const linked = await api<Collection<unknown>>(`/v1/retentionMessages/${message.id}/subscriptions`)
const missing = Object.values(SUBSCRIPTIONS).filter(
  (id) => !linked.data.some((each) => each.id === id),
)
if (missing.length === 0) log('subscriptions: unchanged')
else {
  // The message's own relationship is read-only: each subscription points at its message,
  // and one that pointed at another message leaves it.
  for (const id of missing)
    await api(`/v1/subscriptions/${id}/relationships/retentionMessage`, {
      method: 'PATCH',
      body: JSON.stringify({ data: { type: 'retentionMessages', id: message.id } }),
    })
  log(`subscriptions: ${missing.join(', ')} added`)
}

// MARK: - The image

type UploadOperation = {
  method: string
  url: string
  offset: number
  length: number
  requestHeaders: { name: string; value: string }[]
}
type Image = { fileName: string; state: string; uploadOperations?: UploadOperation[] }

const uploadImage = async () => {
  const bytes = await readFile(IMAGE)
  const reserved = await post<{ data: { id: string; attributes: Image } }>(
    '/v1/appAssetLibraryImages',
    {
      type: 'appAssetLibraryImages',
      attributes: {
        category: 'CREATIVE_ASSETS',
        fileName: basename(IMAGE),
        fileSize: bytes.length,
      },
      relationships: { assetLibrary: { data: { type: 'appAssetLibraries', id: app } } },
    },
  )
  for (const operation of reserved.data.attributes.uploadOperations ?? []) {
    const response = await fetch(operation.url, {
      method: operation.method,
      headers: Object.fromEntries(operation.requestHeaders.map((h) => [h.name, h.value])),
      body: bytes.subarray(operation.offset, operation.offset + operation.length),
    })
    if (!response.ok) throw new Error(`image upload → ${response.status}`)
  }
  // Unlike screenshots, a library image takes no checksum.
  await patch(`/v1/appAssetLibraryImages/${reserved.data.id}`, {
    type: 'appAssetLibraryImages',
    id: reserved.data.id,
    attributes: { uploaded: true },
  })
  return reserved.data.id
}

const placed = await api<{ data: { id: string } | null }>(
  `/v1/retentionMessageVersions/${version.id}/placement`,
)
const placedImage = placed.data
  ? await api<{ included?: { attributes: Image }[] }>(
      `/v1/appAssetLibraryPlacements/${placed.data.id}?include=image`,
    )
  : {}
if (placedImage.included?.[0]?.attributes.fileName === basename(IMAGE)) log('image: unchanged')
else {
  // Reuse the library's copy when an earlier run uploaded it already.
  const library = await api<Collection<Image>>(`/v1/appAssetLibraries/${app}/images?limit=200`)
  const imageId =
    library.data.find((each) => each.attributes.fileName === basename(IMAGE))?.id ??
    (await uploadImage())
  if (placed.data)
    await api(`/v1/appAssetLibraryPlacements/${placed.data.id}`, { method: 'DELETE' })
  await post('/v1/appAssetLibraryPlacements', {
    type: 'appAssetLibraryPlacements',
    attributes: { placementType: 'RETENTION_MESSAGE_ASSET' },
    relationships: {
      image: { data: { type: 'appAssetLibraryImages', id: imageId } },
      retentionMessageVersion: { data: { type: 'retentionMessageVersions', id: version.id } },
    },
  })
  log(`image: ${basename(IMAGE)} uploaded and placed`)
}
