import AsyncStorage from '@react-native-async-storage/async-storage';
import {create} from 'zustand';
import {createJSONStorage, persist} from 'zustand/middleware';
import {PREBUILT_FOLDERS} from '@/constants/prebuiltFolders';
import type {AppSettings, Collection, Reminder, ScreenshotItem} from '@/types';
import {
  areCollectionNamesSimilar,
  ensurePrebuiltFolders,
  isCollectionArchived,
  normalizeCollectionName,
} from '@/utils/folders';
import {screenshotsAcceptedAtCommit} from '@/utils/screenshotCommit';
import {defaultAppSettings, mergeAppSettings} from '@/utils/settingsMigration';

export type CreateCollectionOptions = {
  description?: string;
  icon?: string;
  colorToken?: string;
  screenshotIds?: string[];
  allowSimilar?: boolean;
};

export type CreateCollectionResult = {
  collection?: Collection;
  similarCollection?: Collection;
  error?: 'empty' | 'too-long' | 'duplicate' | 'similar';
};

export type AppStore = {
  screenshots: ScreenshotItem[];
  collections: Collection[];
  reminders: Reminder[];
  settings: AppSettings;
  hydrated: boolean;
  addScreenshots: (items: ScreenshotItem[], options?: {allowDuplicates?: boolean}) => ScreenshotItem[];
  updateScreenshot: (id: string, patch: Partial<ScreenshotItem>) => void;
  updateScreenshots: (ids: string[], patch: Partial<ScreenshotItem>) => void;
  deleteScreenshot: (id: string) => void;
  createCollection: (name: string, options?: CreateCollectionOptions) => CreateCollectionResult;
  findSimilarCollection: (name: string, exceptId?: string) => Collection | undefined;
  renameCollection: (id: string, name: string, options?: {allowSimilar?: boolean}) => boolean;
  pinCollection: (id: string, pinned: boolean) => void;
  archiveCollection: (id: string) => void;
  restoreCollection: (id: string) => void;
  deleteCollection: (id: string) => void;
  assignScreenshotToCollection: (screenshotId: string, collectionId: string, options?: {organize?: boolean}) => boolean;
  assignScreenshotsToCollection: (screenshotIds: string[], collectionId: string, options?: {organize?: boolean}) => boolean;
  removeScreenshotFromCollection: (screenshotId: string) => void;
  addReminder: (screenshotId: string, at: string) => void;
  completeReminder: (id: string) => void;
  clearAllData: () => void;
  setSettings: (patch: Partial<AppSettings>) => void;
  importData: (data: Partial<AppStore> & Record<string, unknown>) => void;
};

const timestamp = () => new Date().toISOString();
const uniqueId = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
const cleanName = (name: string) => name.replace(/\s+/g, ' ').trim();
const activeCollection = (collection: Collection) => !isCollectionArchived(collection);

export const useAppStore = create<AppStore>()(
  persist<AppStore>(
    (set, get) => ({
      screenshots: [],
      collections: PREBUILT_FOLDERS,
      reminders: [],
      settings: defaultAppSettings,
      hydrated: false,

      addScreenshots: (items, options) => {
        let accepted: ScreenshotItem[] = [];
        set(state => {
          accepted = options?.allowDuplicates ? items : screenshotsAcceptedAtCommit(items, state.screenshots);
          return accepted.length ? {screenshots: [...accepted, ...state.screenshots]} : state;
        });
        return accepted;
      },

      updateScreenshot: (id, patch) => set(state => ({
        screenshots: state.screenshots.map(item => item.id === id ? {...item, ...patch, updatedAt: timestamp()} : item),
      })),

      updateScreenshots: (ids, patch) => {
        if (!ids.length) return;
        const idSet = new Set(ids);
        const now = timestamp();
        set(state => ({
          screenshots: state.screenshots.map(item => idSet.has(item.id) ? {...item, ...patch, updatedAt: now} : item),
        }));
      },

      deleteScreenshot: id => set(state => ({
        screenshots: state.screenshots.filter(item => item.id !== id),
        reminders: state.reminders.filter(reminder => reminder.screenshotId !== id),
      })),

      findSimilarCollection: (name, exceptId) => {
        const clean = cleanName(name);
        const normalized = normalizeCollectionName(clean);
        if (!normalized) return undefined;
        const collections = get().collections.filter(item => item.id !== exceptId);
        return collections.find(item => normalizeCollectionName(item.name) === normalized)
          || collections.find(item => areCollectionNamesSimilar(item.name, clean));
      },

      createCollection: (rawName, options = {}) => {
        const name = cleanName(rawName);
        if (!name) return {error: 'empty'};
        if (name.length > 60) return {error: 'too-long'};
        const normalizedName = normalizeCollectionName(name);
        if (!normalizedName) return {error: 'empty'};
        const collections = get().collections;
        const exact = collections.find(item => normalizeCollectionName(item.name) === normalizedName);
        if (exact) return {similarCollection: exact, error: 'duplicate'};
        const similar = collections.find(item => areCollectionNamesSimilar(item.name, name));
        if (similar && !options.allowSimilar) return {similarCollection: similar, error: 'similar'};
        const now = timestamp();
        const collection: Collection = {
          id: uniqueId('folder'),
          name,
          normalizedName,
          description: options.description?.trim() || undefined,
          icon: options.icon || 'folder',
          colorToken: options.colorToken || 'primary',
          isPrebuilt: false,
          isPinned: false,
          isArchived: false,
          createdAt: now,
          updatedAt: now,
        };
        const screenshotIds = new Set(options.screenshotIds ?? []);
        set(state => ({
          collections: [...state.collections, collection],
          screenshots: screenshotIds.size
            ? state.screenshots.map(item => screenshotIds.has(item.id) ? {
              ...item,
              collectionId: collection.id,
              status: item.reminderAt ? 'needs-action' : 'organized',
              isReviewed: true,
              updatedAt: now,
            } : item)
            : state.screenshots,
        }));
        return {collection};
      },

      renameCollection: (id, rawName, options = {}) => {
        const name = cleanName(rawName);
        if (!name || name.length > 60) return false;
        const normalizedName = normalizeCollectionName(name);
        if (!normalizedName) return false;
        const others = get().collections.filter(item => item.id !== id);
        if (others.some(item => normalizeCollectionName(item.name) === normalizedName)) return false;
        if (!options.allowSimilar && others.some(item => areCollectionNamesSimilar(item.name, name))) return false;
        const now = timestamp();
        set(state => ({
          collections: state.collections.map(item => item.id === id ? {...item, name, normalizedName, updatedAt: now} : item),
        }));
        return true;
      },

      pinCollection: (id, pinned) => set(state => ({
        collections: state.collections.map(item => item.id === id ? {...item, isPinned: pinned, updatedAt: timestamp()} : item),
      })),

      archiveCollection: id => {
        const now = timestamp();
        set(state => ({
          collections: state.collections.map(item => item.id === id ? {...item, isArchived: true, archivedAt: now, updatedAt: now} : item),
        }));
      },

      restoreCollection: id => set(state => ({
        collections: state.collections.map(item => item.id === id ? {...item, isArchived: false, archivedAt: undefined, updatedAt: timestamp()} : item),
      })),

      deleteCollection: id => {
        const now = timestamp();
        set(state => ({
          collections: state.collections.filter(item => item.id !== id),
          screenshots: state.screenshots.map(item => item.collectionId === id ? {...item, collectionId: undefined, updatedAt: now} : item),
        }));
      },

      assignScreenshotToCollection: (screenshotId, collectionId, options = {organize: true}) =>
        get().assignScreenshotsToCollection([screenshotId], collectionId, options),

      assignScreenshotsToCollection: (screenshotIds, collectionId, options = {organize: true}) => {
        const target = get().collections.find(item => item.id === collectionId);
        if (!target || !activeCollection(target)) return false;
        const ids = new Set(screenshotIds);
        if (!ids.size) return false;
        const now = timestamp();
        set(state => ({
          screenshots: state.screenshots.map(item => {
            if (!ids.has(item.id)) return item;
            const nextStatus = options.organize
              ? (item.reminderAt ? 'needs-action' as const : 'organized' as const)
              : item.status;
            return {
              ...item,
              collectionId,
              status: nextStatus,
              isReviewed: options.organize ? true : item.isReviewed,
              updatedAt: now,
            };
          }),
        }));
        return true;
      },

      removeScreenshotFromCollection: screenshotId => set(state => ({
        screenshots: state.screenshots.map(item => item.id === screenshotId ? {...item, collectionId: undefined, updatedAt: timestamp()} : item),
      })),

      addReminder: (screenshotId, at) => set(state => {
        const existing = state.reminders.find(reminder => reminder.screenshotId === screenshotId && !reminder.completed);
        const reminders = existing
          ? state.reminders.map(reminder => reminder.id === existing.id ? {...reminder, at} : reminder)
          : [...state.reminders, {id: uniqueId('reminder'), screenshotId, at, completed: false}];
        return {
          reminders,
          screenshots: state.screenshots.map(item => item.id === screenshotId ? {...item, reminderAt: at, status: 'needs-action', updatedAt: timestamp()} : item),
        };
      }),

      completeReminder: id => set(state => {
        const target = state.reminders.find(reminder => reminder.id === id);
        return {
          reminders: state.reminders.map(reminder => reminder.id === id ? {...reminder, completed: true} : reminder),
          screenshots: target
            ? state.screenshots.map(item => item.id === target.screenshotId ? {...item, reminderAt: undefined, status: item.collectionId ? 'organized' : item.status, updatedAt: timestamp()} : item)
            : state.screenshots,
        };
      }),

      clearAllData: () => set({
        screenshots: [],
        collections: PREBUILT_FOLDERS,
        reminders: [],
      }),

      setSettings: patch => set(state => ({
        settings: mergeAppSettings({...state.settings, ...patch}),
      })),

      importData: data => set(state => ({
        screenshots: Array.isArray(data.screenshots) ? data.screenshots : state.screenshots,
        collections: Array.isArray(data.collections) ? ensurePrebuiltFolders(data.collections) : state.collections,
        reminders: Array.isArray(data.reminders) ? data.reminders : state.reminders,
        settings: mergeAppSettings(data.settings || state.settings),
      })),
    }),
    {
      name: 'refind-v2',
      version: 3,
      storage: createJSONStorage(() => AsyncStorage),
      merge: (persisted, current) => {
        const saved = (persisted && typeof persisted === 'object' ? persisted : {}) as Partial<AppStore>;
        const existingCollections = Array.isArray(saved.collections) ? saved.collections : current.collections;
        return {
          ...current,
          screenshots: Array.isArray(saved.screenshots) ? saved.screenshots : current.screenshots,
          collections: ensurePrebuiltFolders(existingCollections),
          reminders: Array.isArray(saved.reminders) ? saved.reminders : current.reminders,
          settings: mergeAppSettings(saved.settings),
          hydrated: false,
        };
      },
      partialize: state => ({
        screenshots: state.screenshots,
        collections: state.collections,
        reminders: state.reminders,
        settings: state.settings,
        hydrated: false,
      }) as unknown as AppStore,
      onRehydrateStorage: () => () => {
        useAppStore.setState({hydrated: true});
      },
    },
  ),
);

if (useAppStore.persist.hasHydrated()) useAppStore.setState({hydrated: true});
