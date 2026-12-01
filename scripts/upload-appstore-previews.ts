#!/usr/bin/env bun
/**
 * Uploads the App Previews of screenshots/preview/<lang>/preview-<n>.mp4 to the
 * editable version, one language at a time. Run from the Mac, before the release
 * tag: a version in review refuses new previews. The films are made by
 * scripts/film-app-preview.ts and are not in git (tens of megabytes each).
 *
 * Like the panels, it replaces rather than adds: the 6.9" preview set of each locale
 * is emptied first, the films go up in filename order, and the run ends by counting
 * what the store holds. Apple then processes each film for a few minutes.
 *
 *   bun scripts/upload-appstore-previews.ts           # upload
 *   bun scripts/upload-appstore-previews.ts --check   # count only
 */
import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { api, type Collection, editableVersion, patch, post, type Single } from './appstore/connect'

// 886x1920 films are filed under the 6.7" preview type, which covers every large iPhone.
const PREVIEW_TYPE = 'IPHONE_67'
const LOCALES: Record<string, string> = { fr: 'fr-FR', en: 'en-US' }
/** The frame the store shows before the film plays: three seconds in, past the opening. */
const POSTER_FRAME = '00:00:03:00'

type Preview = { fileName: string; assetDeliveryState?: { state: string } }
type UploadOperation = {
  method: string
  url: string
  offset: number
  length: number
  requestHeaders: { name: string; value: string }[]
}

const filmsOf = async (language: string) => {
  const directory = join(import.meta.dir, '..', 'screenshots', 'preview', language)
  const films = (await readdir(directory).catch(() => []))
    .filter((file) => /^preview-\d+\.mp4$/.test(file))
    .sort()
  if (films.length === 0)
    throw new Error(`No films in screenshots/preview/${language}: run scripts/film-app-preview.ts`)
  return films.map((film) => join(directory, film))
}

const previewSet = async (localizationId: string, create: boolean) => {
  const sets = await api<Collection<{ previewType: string }>>(
    `/v1/appStoreVersionLocalizations/${localizationId}/appPreviewSets`,
  )
  const existing = sets.data.find((s) => s.attributes.previewType === PREVIEW_TYPE)
  if (existing || !create) return existing?.id
  const created = await post<Single<unknown>>('/v1/appPreviewSets', {
    type: 'appPreviewSets',
    attributes: { previewType: PREVIEW_TYPE },
    relationships: {
      appStoreVersionLocalization: {
        data: { type: 'appStoreVersionLocalizations', id: localizationId },
      },
    },
  })
  return created.data.id
}

const previewsIn = async (setId: string) =>
  (await api<Collection<Preview>>(`/v1/appPreviewSets/${setId}/appPreviews?limit=10`)).data

const upload = async (setId: string, path: string) => {
  const bytes = await readFile(path)
  const reserved = await post<Single<{ uploadOperations: UploadOperation[] }>>('/v1/appPreviews', {
    type: 'appPreviews',
    attributes: { fileSize: bytes.length, fileName: basename(path), mimeType: 'video/mp4' },
    relationships: { appPreviewSet: { data: { type: 'appPreviewSets', id: setId } } },
  })
  for (const operation of reserved.data.attributes.uploadOperations) {
    const headers = Object.fromEntries(operation.requestHeaders.map((h) => [h.name, h.value]))
    const response = await fetch(operation.url, {
      method: operation.method,
      headers,
      body: bytes.subarray(operation.offset, operation.offset + operation.length),
    })
    if (!response.ok) throw new Error(`${operation.method} ${basename(path)} → ${response.status}`)
  }
  await patch(`/v1/appPreviews/${reserved.data.id}`, {
    type: 'appPreviews',
    id: reserved.data.id,
    attributes: {
      uploaded: true,
      sourceFileChecksum: createHash('md5').update(bytes).digest('hex'),
      previewFrameTimeCode: POSTER_FRAME,
    },
  })
  return reserved.data.id
}

const checkOnly = process.argv.includes('--check')
const version = await editableVersion()
console.log(`Version ${version.attributes.versionString} (${version.attributes.appStoreState})`)

const localizations = await api<Collection<{ locale: string }>>(
  `/v1/appStoreVersions/${version.id}/appStoreVersionLocalizations?limit=50`,
)

for (const [language, locale] of Object.entries(LOCALES)) {
  const films = await filmsOf(language)
  const localization = localizations.data.find((l) => l.attributes.locale === locale)
  if (!localization) throw new Error(`The version has no ${locale} localization`)
  const setId = await previewSet(localization.id, !checkOnly)

  if (checkOnly) {
    const held = setId ? await previewsIn(setId) : []
    const states = held.map((p) => p.attributes.assetDeliveryState?.state ?? '?').join(', ')
    console.log(`${locale}: ${held.length} on the store (${states}), ${films.length} on the Mac`)
    continue
  }
  if (!setId) throw new Error(`No preview set for ${locale}`)

  for (const preview of await previewsIn(setId))
    await api(`/v1/appPreviews/${preview.id}`, { method: 'DELETE' })

  const uploaded: string[] = []
  for (const film of films) uploaded.push(await upload(setId, film))

  await api(`/v1/appPreviewSets/${setId}/relationships/appPreviews`, {
    method: 'PATCH',
    body: JSON.stringify({ data: uploaded.map((id) => ({ type: 'appPreviews', id })) }),
  })

  const names = (await previewsIn(setId)).map((p) => p.attributes.fileName)
  if (names.length !== films.length)
    throw new Error(`${locale}: ${names.length} previews on the store for ${films.length} films`)
  console.log(`${locale}: ${names.join(' ')}`)
}
