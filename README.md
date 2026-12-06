# ReFind

ReFind is a fast, 100% local-first Android screenshot organizer. New screenshots enter via opt-in automatic detection (with instant **Save / Choose Folder / Ignore** notification actions), Android share intents, or multi-image manual import, and are processed offline on-device so you can organize folders, copy text/links/codes in one tap, and set reminders.

## Features

- **4-tab minimalist navigation:** **Library** (`app/(tabs)/index.tsx`), **Inbox** (`app/(tabs)/inbox.tsx`), **Reminders** (`app/(tabs)/reminders.tsx`), and **Settings** (`app/(tabs)/settings.tsx`), plus a dedicated **Folders** manager (`app/collections/index.tsx`).
- **Capture-time notification triage (Android):** Opt-in `MediaStore` + `WorkManager` monitoring detects new screenshots and posts a notification with **Save**, **Choose Folder**, and **Ignore** actions.
- **On-device Korean & Latin OCR:** Uses Google ML Kit (`com.google.mlkit:text-recognition-korean:16.0.1`) completely offline to extract text with zero cloud uploads or API keys.
- **1-tap Copy / Open Links & Tracking Codes:** Automatically extracts URLs (`Copy link` + `Open`), tracking/order/booking/promo/OTP codes (`Copy`), and full OCR text (`Copy text`) directly on **Inbox** cards and inside the screenshot viewer.
- **Prebuilt & custom folders:** Starts with **Receipts**, **Places**, **Shopping**, **Links**, **Tickets**, and **Notes**, and supports creating, pinning, renaming, archiving, and restoring folders with similar-name duplicate checks.
- **Full-screen swipeable viewer:** View screenshots edge-to-edge, swipe left/right between screenshots in Inbox/Library/Archived, and scroll down to edit title/note, copy links/codes/text, switch folders, or set reminders.
- **Reminders:** Organized into **Active** (`Overdue`, `Today`, `Upcoming`) and **Done** views with **Snooze** (`3h`, `24h`, `7d`), **Done**, and local scheduled notifications.
- **Private, Gallery-safe storage:** Copies saved screenshots to `${FileSystem.documentDirectory}refind/screenshots/` with MD5/size deduplication; ignoring or deleting in ReFind never deletes your phone Gallery originals.
- **Themes & backup:** System / Light / Dark appearance (`#0F6FE0` light / `#5CAEFF` dark) and JSON metadata export (`refind-backup-YYYY-MM-DD.json`) via the system share sheet.

## Run and validate

```bash
npm install
npm run typecheck
npm test
npx expo run:android
```

If building Android directly with Gradle on a machine with a newer default JDK (such as JDK 25), point Gradle to JDK 17:

```bash
cd android
JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64 ./gradlew app:assembleDebug
# or for standalone APK:
JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64 ./gradlew app:assembleRelease
```

> **Note:** Automatic screenshot detection, ML Kit OCR, Share-to-ReFind, and notification actions require an Android development or release build (`com.anonymous.refind`). Expo Go does not include the custom native `RefindScreenshotMonitor` module.

## Structure

```text
app/                                  Expo Router screens, 4-tab shell, full-screen viewer, folders
components/                           Reusable UI cards, chips, search bar, sheets, Lottie splash
constants/                            Theme tokens (#0F6FE0 / #5CAEFF) and prebuilt folders
docs/                                 Project overview PDF (`REFIND.pdf`)
hooks/                                Theme hook and photo-library screenshot importer
modules/refind-screenshot-monitor/    Native Android Expo module (MediaStore, WorkManager, notifications, ML Kit OCR, clipboard)
plugins/                              Expo config plugins (Share target intents, debug overlay removal)
services/                             Local OCR wrapper, screenshot importer, auto-import coordinator, notifications, JSON export
stores/                               Zustand store persisted to AsyncStorage (`refind-v2`)
types/                                Shared TypeScript data models
utils/                                URL/code extraction, search, folder rules, clipboard, view models
tests/                                Jest suites for OCR, links/codes, folders, search, notifications, theme, and migration
```

## Documentation

- See [docs/REFIND.pdf](docs/REFIND.pdf) for the full project overview, user flow, screenshots, architecture, and APA references.

## Notes & limitations

- Everything runs locally on-device; there is no cloud sync or account login.
- JSON export saves metadata (folders, extracted text, tags, reminders, settings), not screenshot image files.
- Automatic background screenshot detection is Android-only and requires full photo library permission (`READ_MEDIA_IMAGES` / `READ_EXTERNAL_STORAGE`).
