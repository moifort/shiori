# Subscription economics

What a reader costs and what a subscriber pays, so the allowances in
`server/domain/quota/business-rules.ts` can be sized against real figures. Measured on
2026-11-25 from production, read-only: the billing export (`vinarium-prod.billing_export`), the
`ai-usage` and `admin-metrics` documents, and App Store Connect. Recalibrate the constants and
this page together whenever the bill moves.

Every figure below is either **measured** (read from a bill or a counter) or **estimated**
(derived, with its assumption stated).

## Where the app stands

| | Value | Source |
|---|---|---|
| Accounts | 7 (3 created in November) | `admin-metrics/current`, measured |
| Active Premium | 0 | `admin-metrics/current`, measured |
| Version on sale | 1.1, subscriptions approved | App Store Connect, measured |
| Products | yearly 34.99 € with a one-month free trial; monthly 4.99 €, no trial (17.99 € and 1.99 € until 2026-11-25) | `scripts/appstore/prices.ts` |
| Free plan | none since 2026-11-25: the trial is the way in, and an account without Premium waits behind the offer | owner's decision |

## What a scan costs

A scan is the app's only variable cost. It runs a vision call and grounded lookups: the book's
enrichment, plus its series and its author when they are new to the shared catalogue. A
grounded Gemini call bills about four Google searches; the first 5,000 a month are free, then
≈ 0.012 € each. Past the free searches, the grounded steps switch to Claude Haiku (since
2026-10-21), billed by Anthropic rather than on the GCP export.

| | Value | How |
|---|---|---|
| October 2026 Gemini bill | 53.12 € | billing export, measured |
| October scans | 787 | `ai-usage/2026-10`, measured |
| Scans' share of October searches | ~50% (enrichment 950 + catalogue 657 of 3,229; the rest is Découvrir's watch) | `ai-usage/2026-10`, measured |
| **Cost per scan, free searches not yet spent** | **≈ 0.03 €** (53.12 € × 50% ÷ 787) | estimated |
| **Cost per book added, every search paid** | **≈ 0.15 €** (2026-10-17, two shelf scans of ~21 books) | measured, `gemini-spend-investigation` |
| Claude Haiku past the free searches | ≈ 0.05 $ a call, 1 to 3 calls a new book | estimated, logged token counts; the Anthropic invoice was not read |

`SCAN_COST_EUR` carries the two ends: `withFreeSearches` 0.03, `allSearchesPaid` 0.15. The code
used to assume 0.01.

## What a subscriber pays

Prices since 2026-11-26 (`scripts/appstore/prices.ts`), decided by the owner on 2026-11-25; they
were 17.99 € a year and 1.99 € a month before, with no subscriber at the time of the change.
French prices, VAT 20%. Apple keeps 15% under the Small Business Program, 30% without it: the
enrolment form was sent on 2026-11-25 and awaits Apple's answer. Google Play keeps 15% on
subscriptions.

| Plan | Price | Before VAT | Net at 15% | Net at 30% |
|---|---|---|---|---|
| Yearly, one free month first | 34.99 € / year | 29.16 € | **24.78 € / year (2.07 € / month)** | 20.41 € / year |
| Monthly | 4.99 € / month | 4.16 € | **3.53 € / month** | 2.91 € / month |

Apple's equivalents elsewhere: 29.99 $ a year and 3.99 $ a month in the United States.

The quota code used to size the Premium ceiling on 1.48 € of monthly net for the yearly plan
at 17.99 €; the real figure was 1.06 €, and is 2.07 € at the current price.

## What the allowances cost per reader

Estimated at 0.03 € (low) and 0.15 € (high) a scan, if the allowance is used in full. There is
no free plan since 2026-11-25: an account without Premium scans nothing, its granted scans
waiting for a subscription (`exhausted`), and makes no paid model call at all — the GraphQL
route refuses grounded searches and Claude calls for it (`requireSubscriber`), and the
scheduled passes (nightly Kindle and Audible syncs, release watches, alerts, the month's
discoveries) serve subscribers only (`EntitlementQuery.subscribers`).

| Allowance | Scans | Cost if used |
|---|---|---|
| Welcome credit at the end of onboarding | none since 2026-11-28 (50 until then) | nothing |
| Without Premium (`FREE_MONTHLY_SCANS`) | 0 (5 a month until 2026-11-25) | nothing |
| Premium welcome credit, once, first paid period (`PREMIUM_WELCOME_SCANS`) | 200 (500 until 2026-11-25) | 6 to 30 € |
| Premium monthly ceiling (`PREMIUM_MONTHLY_SCANS`) | 30 a month (100 until 2026-11-25) | 0.90 to 4.50 € a month |

A trial costs at most its 30 monthly scans, 0.90 to 4.50 €, plus the page lookups it opens; it
earns nothing if cancelled, which the conversion rate has to pay for.

**Decided by the owner on 2026-11-28:** the 50 welcome scans handed at the end of onboarding
are gone. They were spent during the trial, before any payment, and took a trial's cost to
2.40 to 12 €. The 200 handed at the first paid period are now the only one-off grant. Balances
already handed out were left alone: they are spent like any granted scans.

The Premium welcome credit was handed at the start of a free trial until 2026-11-25, and a
credit outlives the subscription: a trial started and cancelled could keep 500 scans worth 15
to 75 €, more than a year of the yearly plan netted. It is now handed at the first **paid**
period only (`earnsPremiumWelcome`). Credits already handed to trials were left alone: with no
subscriber yet there were none worth a migration.

**Decided by the owner on 2026-11-25:** the Premium ceiling went from 100 to 30 scans a month
and the Premium welcome from 500 to 200. At the old figures a month at the ceiling (3 to 15 €)
cost more than the yearly plan nets a month (2.07 €), and the welcome alone (15 to 75 €) could
exceed a first year's net (24.78 €). At the new ones a subscriber who uses everything costs at
most 6 to 30 € once, then 0.90 to 4.50 € a month: still above the net at the paid rate, which
is why the ceiling exists, and within it while the free searches last. The app, the site and
the store copy now state the ceiling ("30 scans par mois"); "Scans illimités" is gone.

## Fixed costs and break-even

| | October 2026 | November 2026, to the 25th |
|---|---|---|
| Gemini API | 53.12 € | 0.19 € |
| App Engine, Scheduler, Secret Manager, Artifact Registry, Storage | ≈ 5.1 € | ≈ 1.5 € |
| Line labelled "Invoice" on the export | 11.65 € | — |
| Claude (Anthropic) | not on the export | not on the export |

Without the scans, a month costs roughly the infrastructure (≈ 2 to 5 €) plus Découvrir's
weekly watch, which ran about half of October's searches (≈ 26 €) once the free searches were
spent. Call it **≈ 30 € a month** at October's activity, an estimate.

Break-even on that fixed cost, before each subscriber's own scans: **≈ 15 yearly subscribers**
at 24.78 € net (30 € × 12 ÷ 24.78).

## A scan step by step (measured 2026-12-06)

Read-only, 2026-11-06 → 2026-12-06: the billing export, the `[scan] gemini usage` and
`[graphql] operation served` log lines, `ai-usage/2026-11|12` and `grounding-months/2026-11|12`.
Volumes are small (11 accounts, 0 subscribers): the per-call figures hold, the shares do not.

| Step | When | Model | Calls (30 d) | Per call | Cost per call |
|---|---|---|---|---|---|
| `vision` (cover photo) | every cover scan | Gemini flash-lite, ungrounded | 60 | 1.6k in / 80 out tokens | ≈ 0.0005 € |
| `shelf` (DetectBooks) | one per shelf photo | flash-lite, ungrounded | 0 | — | ≈ 0.001 € (estimated) |
| `addDetectedBook` | each shelf book kept | **none**: spine + Open Library cover | 0 | — | ≈ 0 € |
| `enrichment-library` | French print book the BnF lists | flash-lite, ungrounded | 11 | 1.0k in / 120 out | ≈ 0.0005 € |
| `enrichment` | cover scan, typed title, first opening of a shelf book the BnF missed, refresh | **grounded** | 154 | 1.5k in / 225 out, **5.0 searches** | free, else 0.062 € (Gemini) / ≈ 0.045 € (Haiku) |
| `catalogue` | first opening of a series new in that language — shared | grounded | 35 | 5 searches | same |
| `author` | first opening of a new author — shared | grounded | 8 | 5 searches | same |
| cover lookups (Open Library, Amazon, BnF) | every book | none | — | — | 0 € |

- **Searches per grounded call: 5.0** (November: 1,767 billed for 350 calls; December so far
  4.3). The code's switch uses 6.3, so it hands over to Claude at ≈ 714 calls where ≈ 900
  would still be free.
- **No search was paid since November**: 1,767 then 1,211 free, Gemini bill 0.25 € in
  November. The whole app ran on ≈ 1 € of tokens; November's total bill was 3.14 €.
- **Free pool left for scans ≈ 400 grounded calls a month**, app-wide: the release watch
  (`discovery-*` 214, `awaited-edition` 108) takes the rest. Two readers importing a library
  spend it, so any sizing must assume the paid regime.
- **Per book, paid regime:** one grounded call, **≈ 0.05 €**; a book whose series *and* author
  are also new, and whose pages the reader opens, ≈ 0.15 € (the old `allSearchesPaid`). Those
  two pages are shared and unmetered: they fall towards zero as the catalogue fills.
- **A shelf book already costs nothing when it is added** (since 2026-10-18, 095aacbf): the
  grounded call moves to its first opening, and is skipped when the BnF describes it. The
  0.15 € a shelf book measured on 2026-10-17 predates that. Yet the shelf spends one scan per
  book, "so the allowance means what it meant", and the first-opening description is free and
  unmetered: the quota counts what costs nothing and misses what costs.
- Claude Haiku: not called once in the window, so its 0.045 € is still the October estimate
  from logged tokens; the Anthropic invoice was not read.

## What the free catalogues describe alone (measured 2026-12-06)

One reader's library, 201 books, looked up through `confirmedEditionOf` and `bnfEditionsOf`
only: no model call, nothing billed. A proxy: 185 are recordings, looked up as the printed
edition of the same title, which is pessimistic (Audible-only titles have no printed edition); the
16 printed ones alone confirm at 81%.

| | All (201) | French (180) | English (21) |
|---|---|---|---|
| Edition confirmed: ISBN, pages, publisher | 69% | 73% | 33% |
| Blurb on the confirmed edition | 31% | 35% | 0% |
| Blurb on any edition the BnF lists for the title | 59% | 66% | 0% |

No catalogue gives a genre. So a book is complete without a web search for a third of a library
as the code stands, up to six in ten if another edition's blurb is accepted, and the genre
always needs a model call, ungrounded or not. Median lookup: 0.5 s a book.

**Covers from the free sources alone (same 201 books, 2026-12-06):** 75% get one (`coverOfBook`:
Amazon 124, ePagine 19, Open Library 7). With the edition confirmed, 99% (137 of 139); without,
21% (13 of 62). The cover follows the ISBN: a book the catalogues do not identify is a book
without a cover until a web search names its edition.

**A summary written from memory was tried and rejected (2026-12-06).** Thirty of those books
with no catalogue blurb, described by Claude Haiku without search and told to say when it does
not know the book (Gemini's local key was out of credit), read against the stored synopses: 13
honestly unknown, 6 right (famous standalones and first volumes), 6 hollow (the series
paraphrased, nothing of the volume), 5 wrong (another volume's plot, invented settings). A
series volume is where it fails, and that is most of a genre library. The genre alone was sound
whenever the book or its series was known (17 of 30). About 0.10 EUR, estimated.

## Unlimited adds, an invisible web budget (decided 2026-12-06)

The reader is never refused a book any more; what is capped is what one reader can cost.

- **A shelf book spends nothing** when it is added (`addDetectedBook`), and nothing is refused
  for a spent allowance: a new reader brings a whole library in on the first evening.
- **A web lookup is free while the month's free Google searches last**, and spends nothing then
  (`webLookupFor`: `free`). Past them it spends one scan of the allowance (`metered`), the same
  30 a month, plus 100 at the first **yearly** payment only (200 for any first payment until
  then; a monthly subscription nets 3.53 EUR and earns none).
- **With nothing left the book is never refused**: a cover is read and described from the free
  catalogues (`catalogue-only`), and a shelf book the catalogues do not describe stays « Fiche IA
  à venir » until searches are free again.
- **The worst a reader costs** is therefore 30 paid lookups a month at ≈ 0.05 EUR, 1.50 EUR,
  under the 2.07 EUR the yearly plan nets a month; the welcome adds 5 EUR once.
- The app, the paywall, the site and the store say « Import IA illimité » instead of « 30 scans
  par mois ».
- `SEARCHES_PER_GROUNDED_CALL` went from 6.3 to the measured 5.
- Not built yet: one grounded search for every book of a shelf photo, which needs Gemini credit
  on the local key to measure.

## Measuring it

- `admin-metrics` counts active Premium and, since 2026-11-25, those still in a free trial
  (`premiumTrial`), so paying subscribers are `premiumTotal − premiumTrial`.
- App Store proceeds reach the admin screen only once the repository variable
  `ASC_VENDOR_NUMBER` is set (App Store Connect → Payments and Financial Reports, the number
  at the top left); the Deploy workflow carries it into `NITRO_ASC_VENDOR_NUMBER`.
