# ReFind

ReFind is a local-first Android screenshot organizer. Screenshots enter an Inbox through manual import, Android sharing, or optional automatic MediaStore monitoring. Users keep control of workflow status, tags, reminders, and personalized Smart Collections.

## Features

- Expo Router navigation: Home, Inbox, Library, Reminders, Settings, collection management, and suggested-collection review.
- Multi-image manual import, Android Share-to-ReFind, and opt-in automatic Android screenshot detection.
- Private local file copies, MD5 duplicate prevention, and safe Undo that never deletes the Gallery original.
- Zustand state persisted to AsyncStorage with a versioned, idempotent legacy-category migration.
- User-created and learned collections; proposals remain separate until accepted.
- Deterministic offline collection suggestions using repeated English, Korean, and mixed-language metadata.
- Local keyword search across titles, OCR text, tags, collection names/keywords, notes, sources, and detected entities.
- Workflow views for Inbox, Needs Action, Organized, and Archived.
- Local reminders, favorites, bulk organization, metadata export, and light/dark/system themes.
- Optional Supabase-authenticated OpenRouter OCR/vision and metadata-only cloud collection enhancement.

## Run and validate

```bash
npm install
npm run typecheck
npm test
npx expo-doctor
npx expo run:android
```

Automatic screenshot monitoring, Android sharing, and native notifications require a development or production build; Expo Go does not contain the local native module.

## Structure

```text
app/                          Expo Router routes and screens
components/                   reusable cards, chips, search, sheets, and import controls
modules/refind-screenshot-monitor/ Android MediaStore/WorkManager Expo module
services/analysis/            local fallback and optional cloud screenshot analysis
services/collections/         migration, extraction, similarity, suggestions, and feedback logic
services/automaticScreenshots/ automatic-import coordinator and runtime
stores/                       persisted Zustand state and collection actions
supabase/functions/           authenticated screenshot and collection analysis functions
types/                        shared data model
utils/                        search, workflow scoring, and view models
tests/                        migration, engine, store, import, search, and Android logic tests
```

## Smart Collections

New users start with no empty subject collections. ReFind proposes at most a few collections only after enough screenshots contain strong repeated evidence. A proposal can be created, renamed, dismissed, or postponed. Accepted wording and dismissed evidence are stored locally to improve later suggestions. Screenshots keep a single optional primary `collectionId` and any number of tags.

Existing ReFind v2 category assignments migrate to collections only when they were actually used. The migration preserves screenshot files, tags, notes, reminders, favorites, sources, timestamps, and workflow state, and writes a best-effort backup of legacy persisted metadata.

## Optional cloud services

Enable Anonymous Sign-Ins in Supabase, configure the application with `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, apply the database migrations with `npx supabase db push`, and deploy the functions in `supabase/functions/`. Set `OPENROUTER_API_KEY` and optionally `OPENROUTER_MODEL` as Supabase secrets. The functions use explicit JWT validation, so their checked-in configuration uses `verify_jwt = false`; do not remove the in-handler `auth.getUser()` checks.

Screenshot OCR/vision sends one opted-in JPEG, PNG, or WebP image (maximum 10 MB). Cloud collection enhancement sends only compact titles, OCR snippets, tags, entities, and existing collection names—never screenshot image bytes solely for grouping. Both functions explicitly validate the supplied Supabase user JWT and consume a durable per-user hourly quota before calling OpenRouter.

## Current limitations

- There is no real on-device OCR; the local fallback uses filenames only and never claims to read image contents.
- There is no cloud library sync, account recovery, or semantic/vector search.
- JSON export contains organization metadata, not screenshot image files; backup import remains disabled.
- Automatic screenshot monitoring is Android-only and full photo access is required.
- The `backend/` server is legacy and intentionally disabled; the app uses authenticated Supabase functions.
# Refind
