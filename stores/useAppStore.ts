import AsyncStorage from '@react-native-async-storage/async-storage';
import {create} from 'zustand';
import {createJSONStorage, persist} from 'zustand/middleware';
import {
  AppSettings,
  Collection,
  CollectionFeedback,
  CollectionFeedbackDecision,
  CollectionSource,
  OrganizationEvent,
  Reminder,
  ScreenshotItem,
  SuggestedCollection,
} from '@/types';
import {defaultAppSettings, mergeAppSettings} from '@/utils/settingsMigration';
import {screenshotsAcceptedAtCommit} from '@/utils/screenshotCommit';
import {areCollectionNamesSimilar, isCollectionArchived, normalizeCollectionName} from '@/services/collections/collectionSimilarity';
import {
  REFIND_PERSIST_SCHEMA_VERSION,
  backupLegacyPersistedState,
  migrateLegacyCategoriesToCollections,
} from '@/services/collections/collectionMigration';
import {resolveSmartCollectionConfig, SMART_COLLECTION_CONFIG} from '@/services/collections/config';
import {generateSmartCollectionSuggestions, reconcileCollectionSuggestions} from '@/services/collections';
import {requestCloudCollectionSuggestions} from '@/services/collections/cloudCollectionSuggestions';
import {recommendExistingCollections} from '@/services/collections/collectionAssignment';
import {isCollectionSuggestionInDismissalCooldown} from '@/services/collections/collectionFeedback';
import {clearScreenshotFeatureCache, evictScreenshotFeatureCache} from '@/services/collections/featureExtractor';

export type CreateCollectionOptions = {
  description?: string;
  icon?: string;
  colorToken?: string;
  source?: CollectionSource;
  screenshotIds?: string[];
  allowSimilar?: boolean;
};

export type CreateCollectionResult = {
  collection?: Collection;
  similarCollection?: Collection;
  error?: 'empty' | 'too-long' | 'duplicate' | 'similar';
};

export type AppStore = {
  schemaVersion: number;
  screenshots: ScreenshotItem[];
  collections: Collection[];
  suggestedCollections: SuggestedCollection[];
  collectionFeedback: CollectionFeedback[];
  organizationEvents: OrganizationEvent[];
  reminders: Reminder[];
  settings: AppSettings;
  hydrated: boolean;
  collectionSuggestionsDirty: boolean;
  collectionSuggestionGenerating: boolean;
  collectionSuggestionError?: string;
  lastCollectionEvaluationAt?: string;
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
  confirmClassification: (screenshotId: string) => void;
  updateClassification: (screenshotId: string, classification: {primaryCategory?: string; secondaryCategory?: string; itemType?: string; attributes?: any}) => void;
  generateCollectionSuggestions: (options?: {force?: boolean}) => Promise<SuggestedCollection[]>;
  acceptCollectionSuggestion: (suggestionId: string) => Collection | undefined;
  renameAndAcceptCollectionSuggestion: (suggestionId: string, name: string) => Collection | undefined;
  dismissCollectionSuggestion: (suggestionId: string) => void;
  snoozeCollectionSuggestion: (suggestionId: string, days?: number) => void;
  recordCollectionFeedback: (input: Omit<CollectionFeedback, 'id' | 'createdAt' | 'algorithmVersion'> & {decision: CollectionFeedbackDecision}) => void;
  resetCollectionLearning: () => void;
  addReminder: (screenshotId: string, at: string) => void;
  completeReminder: (id: string) => void;
  clearAllData: () => void;
  setSettings: (patch: Partial<AppSettings>) => void;
  importData: (data: Partial<AppStore> & Record<string, unknown>) => void;
};

const initialSettings: AppSettings = defaultAppSettings;
const timestamp = () => new Date().toISOString();
const uniqueId = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
const cleanName = (name: string) => name.replace(/\s+/g, ' ').trim();
const activeCollection = (collection: Collection) => !isCollectionArchived(collection);

function preservedSchemaVersion(value: unknown, current = REFIND_PERSIST_SCHEMA_VERSION): number {
  return typeof value === 'number' && Number.isInteger(value) && value > current
    ? value
    : current;
}

function detachScreenshotsFromPendingSuggestions(
  suggestions: SuggestedCollection[],
  screenshotIds: ReadonlySet<string>,
  updatedAt: string,
) {
  return suggestions.map(suggestion => {
    if (!['pending', 'snoozed'].includes(suggestion.status)) return suggestion;
    const remainingIds = suggestion.screenshotIds.filter(id => !screenshotIds.has(id));
    if (remainingIds.length === suggestion.screenshotIds.length) return suggestion;
    return {
      ...suggestion,
      screenshotIds: remainingIds,
      evidenceCount: remainingIds.length,
      status: remainingIds.length < SMART_COLLECTION_CONFIG.minimumEvidenceCount
        ? 'expired' as const
        : suggestion.status,
      updatedAt,
    };
  });
}

function feedbackRecord(
  decision: CollectionFeedbackDecision,
  input: Omit<CollectionFeedback, 'id' | 'createdAt' | 'algorithmVersion' | 'decision'>,
): CollectionFeedback {
  return {
    ...input,
    id: uniqueId('feedback'),
    decision,
    createdAt: timestamp(),
    algorithmVersion: SMART_COLLECTION_CONFIG.algorithmVersion,
  };
}

function organizationEvent(
  type: OrganizationEvent['type'],
  screenshotIds: string[],
  collectionId?: string,
): OrganizationEvent {
  return {id: uniqueId('event'), type, screenshotIds, collectionId, createdAt: timestamp()};
}

let suggestionRefreshTimer: ReturnType<typeof setTimeout> | undefined;
function scheduleSmartCollectionRefresh() {
  if (suggestionRefreshTimer) clearTimeout(suggestionRefreshTimer);
  suggestionRefreshTimer = setTimeout(() => {
    const state = useAppStore.getState();
    if (state.hydrated && state.settings.smartCollectionsEnabled && state.collectionSuggestionsDirty) {
      state.generateCollectionSuggestions().catch(() => undefined);
    }
  }, 650);
  (suggestionRefreshTimer as unknown as {unref?: () => void}).unref?.();
}

function acceptSuggestionState(state: AppStore, suggestionId: string, requestedName?: string) {
  const suggestion = state.suggestedCollections.find(item => item.id === suggestionId && (item.status === 'pending' || item.status === 'snoozed'));
  if (!suggestion) return {};
  const eligibleScreenshotIds = suggestion.screenshotIds.filter(id => {
    const screenshot = state.screenshots.find(item => item.id === id);
    return screenshot && !screenshot.collectionId && screenshot.status !== 'archived';
  });
  if (eligibleScreenshotIds.length < SMART_COLLECTION_CONFIG.minimumEvidenceCount) return {};
  const name = cleanName(requestedName || suggestion.proposedName);
  if (!name || name.length > 60) return {};
  const normalizedName = normalizeCollectionName(name);
  if (!normalizedName) return {};
  const exactNameMatch = state.collections.find(collection => normalizeCollectionName(collection.name) === normalizedName);
  if (exactNameMatch?.isArchived || exactNameMatch?.archivedAt) return {};
  const existing = exactNameMatch;
  const nearDuplicate = state.collections.find(collection => !existing && areCollectionNamesSimilar(collection.name, name));
  if (nearDuplicate) return {};
  const now = timestamp();
  const collection: Collection = existing || {
    id: uniqueId('collection'),
    name,
    normalizedName,
    source: 'learned',
    description: suggestion.description,
    icon: 'collections-bookmark',
    colorToken: 'primary',
    createdAt: now,
    updatedAt: now,
    acceptedAt: now,
    evidenceCount: suggestion.evidenceCount,
    confidence: suggestion.confidence,
    keywords: suggestion.keywords,
    isPinned: false,
    isArchived: false,
  };
  const screenshotSet = new Set(eligibleScreenshotIds);
  const renamed = name !== suggestion.proposedName;
  return {
    suggestion,
    collection,
    patch: {
      collections: existing ? state.collections : [...state.collections, collection],
      screenshots: state.screenshots.map(item => screenshotSet.has(item.id) ? {
        ...item,
        collectionId: collection.id,
        suggestedCollectionId: undefined,
        suggestedCollectionName: undefined,
        collectionSuggestionReason: undefined,
        status: item.suggestedAction || item.reminderAt ? 'needs-action' as const : 'organized' as const,
        isReviewed: true,
        updatedAt: now,
      } : item),
      suggestedCollections: detachScreenshotsFromPendingSuggestions(state.suggestedCollections, screenshotSet, now).map(item => item.id === suggestionId ? {
        ...item,
        proposedName: name,
        normalizedName,
        screenshotIds: eligibleScreenshotIds,
        evidenceCount: eligibleScreenshotIds.length,
        status: renamed ? 'renamed' as const : 'accepted' as const,
        acceptedCollectionId: collection.id,
        updatedAt: now,
      } : item),
      collectionFeedback: [...state.collectionFeedback, feedbackRecord(renamed ? 'renamed' : 'accepted', {
        screenshotIds: eligibleScreenshotIds,
        suggestionId,
        proposedName: suggestion.proposedName,
        selectedCollectionId: collection.id,
        finalCollectionName: name,
        evidenceKeywords: suggestion.keywords,
      })],
      organizationEvents: [...state.organizationEvents,
        organizationEvent(renamed ? 'suggestion_renamed' : 'suggestion_accepted', eligibleScreenshotIds, collection.id)],
      collectionSuggestionsDirty: true,
    } satisfies Partial<AppStore>,
  };
}

export const useAppStore = create<AppStore>()(
  persist<AppStore>(
    (set, get) => ({
      schemaVersion: REFIND_PERSIST_SCHEMA_VERSION,
      screenshots: [],
      collections: [],
      suggestedCollections: [],
      collectionFeedback: [],
      organizationEvents: [],
      reminders: [],
      settings: initialSettings,
      hydrated: false,
      collectionSuggestionsDirty: true,
      collectionSuggestionGenerating: false,
      addScreenshots: (items, options) => {
        let accepted: ScreenshotItem[] = [];
        set(state => {
          accepted = options?.allowDuplicates ? items : screenshotsAcceptedAtCommit(items, state.screenshots);
          return {screenshots: [...accepted, ...state.screenshots], collectionSuggestionsDirty: accepted.length ? true : state.collectionSuggestionsDirty};
        });
        if (accepted.length) scheduleSmartCollectionRefresh();
        return accepted;
      },
      updateScreenshot: (id, patch) => {
        set(state => ({
          screenshots: state.screenshots.map(item => item.id === id ? {...item, ...patch, updatedAt: timestamp()} : item),
          collectionSuggestionsDirty: true,
        }));
        scheduleSmartCollectionRefresh();
      },
      updateScreenshots: (ids, patch) => {
        const selected = new Set(ids);
        const updatedAt = timestamp();
        set(state => ({
          screenshots: state.screenshots.map(item => selected.has(item.id) ? {...item, ...patch, updatedAt} : item),
          collectionSuggestionsDirty: true,
        }));
        scheduleSmartCollectionRefresh();
      },
      deleteScreenshot: id => {
        const now = timestamp();
        evictScreenshotFeatureCache(id);
        set(state => ({
          screenshots: state.screenshots.filter(item => item.id !== id),
          reminders: state.reminders.filter(reminder => reminder.screenshotId !== id),
          suggestedCollections: state.suggestedCollections.map(suggestion => {
            const screenshotIds = suggestion.screenshotIds.filter(screenshotId => screenshotId !== id);
            const active = suggestion.status === 'pending' || suggestion.status === 'snoozed';
            return {
              ...suggestion,
              screenshotIds,
              evidenceCount: screenshotIds.length,
              status: active && screenshotIds.length < SMART_COLLECTION_CONFIG.minimumEvidenceCount
                ? 'expired' as const
                : suggestion.status,
              updatedAt: screenshotIds.length === suggestion.screenshotIds.length ? suggestion.updatedAt : now,
            };
          }),
          collectionSuggestionsDirty: true,
        }));
        scheduleSmartCollectionRefresh();
      },
      createCollection: (rawName, options = {}) => {
        const name = cleanName(rawName);
        if (!name) return {error: 'empty'};
        if (name.length > 60) return {error: 'too-long'};
        const normalizedName = normalizeCollectionName(name);
        if (!normalizedName) return {error: 'empty'};
        const exact = get().collections.find(collection => collection.normalizedName === normalizedName || normalizeCollectionName(collection.name) === normalizedName);
        if (exact) return {error: 'duplicate', similarCollection: exact};
        const similar = get().collections.find(collection => areCollectionNamesSimilar(collection.name, name));
        if (similar && !options.allowSimilar) return {error: 'similar', similarCollection: similar};
        const now = timestamp();
        const collection: Collection = {
          id: uniqueId('collection'),
          name,
          normalizedName,
          source: options.source || 'user',
          description: options.description,
          icon: options.icon || 'collections-bookmark',
          colorToken: options.colorToken || 'primary',
          createdAt: now,
          updatedAt: now,
          isPinned: false,
          isArchived: false,
        };
        const requestedScreenshotIds = options.screenshotIds || [];
        const requested = new Set(requestedScreenshotIds);
        const screenshotIds = get().screenshots.filter(item => requested.has(item.id)).map(item => item.id);
        const selected = new Set(screenshotIds);
        const proposalCorrections = get().suggestedCollections.filter(suggestion => ['pending', 'snoozed'].includes(suggestion.status) && suggestion.screenshotIds.some(id => selected.has(id)));
        set(state => ({
          collections: [...state.collections, collection],
          screenshots: screenshotIds.length ? state.screenshots.map(item => selected.has(item.id) ? {
            ...item,
            collectionId: collection.id,
            suggestedCollectionId: undefined,
            suggestedCollectionName: undefined,
            collectionSuggestionReason: undefined,
            updatedAt: now,
          } : item) : state.screenshots,
          suggestedCollections: detachScreenshotsFromPendingSuggestions(state.suggestedCollections, selected, now),
          collectionFeedback: [
            ...state.collectionFeedback,
            ...proposalCorrections.map(suggestion => feedbackRecord('changed', {
              screenshotIds: suggestion.screenshotIds.filter(id => selected.has(id)),
              suggestionId: suggestion.id,
              proposedName: suggestion.proposedName,
              selectedCollectionId: collection.id,
              finalCollectionName: collection.name,
              evidenceKeywords: suggestion.keywords,
            })),
          ],
          organizationEvents: [...state.organizationEvents, organizationEvent('collection_created', screenshotIds, collection.id)],
          collectionSuggestionsDirty: true,
        }));
        scheduleSmartCollectionRefresh();
        return {collection};
      },
      findSimilarCollection: (name, exceptId) => get().collections.find(collection => collection.id !== exceptId && areCollectionNamesSimilar(collection.name, name)),
      renameCollection: (id, rawName, options = {}) => {
        const name = cleanName(rawName);
        if (!name || name.length > 60) return false;
        const previous = get().collections.find(collection => collection.id === id);
        if (!previous) return false;
        const normalizedName = normalizeCollectionName(name);
        if (!normalizedName) return false;
        const exact = get().collections.find(collection => collection.id !== id && normalizeCollectionName(collection.name) === normalizedName);
        if (exact) return false;
        const similar = get().collections.find(collection => collection.id !== id && areCollectionNamesSimilar(collection.name, name));
        if (similar && !options.allowSimilar) return false;
        let changed = false;
        set(state => ({
          collections: state.collections.map(collection => {
            if (collection.id !== id) return collection;
            changed = true;
            return {...collection, name, normalizedName, aliases: Array.from(new Set([...(collection.aliases || []), collection.name])), updatedAt: timestamp()};
          }),
          collectionFeedback: previous.source === 'learned' ? [...state.collectionFeedback, feedbackRecord('renamed', {screenshotIds: state.screenshots.filter(item => item.collectionId === id).map(item => item.id), proposedName: previous.name, selectedCollectionId: id, finalCollectionName: name, evidenceKeywords: previous.keywords})] : state.collectionFeedback,
          collectionSuggestionsDirty: changed || state.collectionSuggestionsDirty,
        }));
        if (changed) scheduleSmartCollectionRefresh();
        return changed;
      },
      pinCollection: (id, pinned) => set(state => ({collections: state.collections.map(collection => collection.id === id ? {...collection, isPinned: pinned, updatedAt: timestamp()} : collection)})),
      archiveCollection: id => {
        set(state => ({
          collections: state.collections.map(collection => collection.id === id ? {...collection, isArchived: true, archivedAt: timestamp(), updatedAt: timestamp()} : collection),
          collectionSuggestionsDirty: true,
        }));
        scheduleSmartCollectionRefresh();
      },
      restoreCollection: id => {
        set(state => ({
          collections: state.collections.map(collection => collection.id === id ? {...collection, isArchived: false, archivedAt: undefined, updatedAt: timestamp()} : collection),
          collectionSuggestionsDirty: true,
        }));
        scheduleSmartCollectionRefresh();
      },
      deleteCollection: id => {
        const affected = get().screenshots.filter(item => item.collectionId === id).map(item => item.id);
        set(state => ({
          collections: state.collections.filter(collection => collection.id !== id),
          screenshots: state.screenshots.map(item => item.collectionId === id ? {...item, collectionId: undefined, updatedAt: timestamp()} : item),
          collectionFeedback: [...state.collectionFeedback, feedbackRecord('removed', {screenshotIds: affected, selectedCollectionId: id})],
          organizationEvents: [...state.organizationEvents, organizationEvent('screenshot_removed', affected, id)],
          collectionSuggestionsDirty: true,
        }));
        scheduleSmartCollectionRefresh();
      },
      assignScreenshotToCollection: (screenshotId, collectionId, options) => get().assignScreenshotsToCollection([screenshotId], collectionId, options),
      assignScreenshotsToCollection: (screenshotIds, collectionId, options = {}) => {
        const collection = get().collections.find(item => item.id === collectionId && activeCollection(item));
        if (!collection) return false;
        const selected = new Set(screenshotIds);
        const selectedScreenshots = get().screenshots.filter(item => selected.has(item.id));
        const validIds = selectedScreenshots.map(item => item.id);
        if (!validIds.length) return false;
        const now = timestamp();
        const proposalCorrections = get().suggestedCollections.filter(suggestion => ['pending', 'snoozed'].includes(suggestion.status) && suggestion.screenshotIds.some(id => selected.has(id)));
        const acceptedIds = selectedScreenshots.filter(item => item.suggestedCollectionId === collectionId).map(item => item.id);
        const changedScreenshots = selectedScreenshots.filter(item => (item.suggestedCollectionId && item.suggestedCollectionId !== collectionId) || (item.collectionId && item.collectionId !== collectionId));
        const changedIds = changedScreenshots.map(item => item.id);
        const rejectedCollectionId = changedScreenshots[0]?.suggestedCollectionId || changedScreenshots[0]?.collectionId;
        const rejectedCollectionName = get().collections.find(item => item.id === rejectedCollectionId)?.name;
        set(state => ({
          screenshots: state.screenshots.map(item => selected.has(item.id) ? {
            ...item,
            collectionId,
            suggestedCollectionId: undefined,
            suggestedCollectionName: undefined,
            collectionSuggestionReason: undefined,
            status: options.organize && item.status !== 'archived' ? (item.suggestedAction || item.reminderAt ? 'needs-action' : 'organized') : item.status,
            isReviewed: options.organize ? true : item.isReviewed,
            updatedAt: now,
          } : item),
          suggestedCollections: detachScreenshotsFromPendingSuggestions(state.suggestedCollections, selected, now),
          organizationEvents: [...state.organizationEvents, organizationEvent(validIds.length > 1 ? 'bulk_assigned' : 'screenshot_assigned', validIds, collectionId)],
          collectionFeedback: [
            ...state.collectionFeedback,
            ...(acceptedIds.length ? [feedbackRecord('accepted', {screenshotIds: acceptedIds, selectedCollectionId: collectionId})] : []),
            ...(changedIds.length ? [feedbackRecord('changed', {screenshotIds: changedIds, proposedName: rejectedCollectionName, selectedCollectionId: collectionId})] : []),
            ...proposalCorrections.map(suggestion => feedbackRecord('changed', {
              screenshotIds: suggestion.screenshotIds.filter(id => selected.has(id)),
              suggestionId: suggestion.id,
              proposedName: suggestion.proposedName,
              selectedCollectionId: collectionId,
              finalCollectionName: collection.name,
              evidenceKeywords: suggestion.keywords,
            })),
          ],
          collectionSuggestionsDirty: true,
        }));
        scheduleSmartCollectionRefresh();
        return true;
      },
      removeScreenshotFromCollection: screenshotId => {
        const item = get().screenshots.find(screenshot => screenshot.id === screenshotId);
        if (!item?.collectionId) return;
        const removedCollectionId = item.collectionId;
        set(state => ({
          screenshots: state.screenshots.map(screenshot => screenshot.id === screenshotId ? {...screenshot, collectionId: undefined, updatedAt: timestamp()} : screenshot),
          collectionFeedback: [...state.collectionFeedback, feedbackRecord('removed', {screenshotIds: [screenshotId], selectedCollectionId: removedCollectionId})],
          organizationEvents: [...state.organizationEvents, organizationEvent('screenshot_removed', [screenshotId], removedCollectionId)],
          collectionSuggestionsDirty: true,
        }));
        scheduleSmartCollectionRefresh();
      },
      confirmClassification: screenshotId => {
        set(state => ({
          screenshots: state.screenshots.map(screenshot => screenshot.id === screenshotId ? {...screenshot, classificationSource: 'ai-confirmed', updatedAt: timestamp()} : screenshot),
          collectionSuggestionsDirty: true,
        }));
        scheduleSmartCollectionRefresh();
      },
      updateClassification: (screenshotId, classification) => {
        set(state => ({
          screenshots: state.screenshots.map(screenshot => screenshot.id === screenshotId ? {
            ...screenshot,
            primaryCategory: classification.primaryCategory,
            secondaryCategory: classification.secondaryCategory,
            itemType: classification.itemType,
            attributes: classification.attributes,
            classificationSource: 'user-corrected',
            updatedAt: timestamp(),
          } : screenshot),
          collectionSuggestionsDirty: true,
        }));
        scheduleSmartCollectionRefresh();
      },
      generateCollectionSuggestions: async options => {
        const before = get();
        if (!before.settings.smartCollectionsEnabled) return [];
        if (!options?.force && !before.collectionSuggestionsDirty) {
          return before.suggestedCollections.filter(item => item.status === 'pending');
        }
        set({collectionSuggestionGenerating: true, collectionSuggestionError: undefined});
        try {
          const validScreenshotIds = new Set(before.screenshots.map(item => item.id));
          const evaluationNow = new Date();
          const evaluationTime = evaluationNow.getTime();
          const evaluationTimestamp = evaluationNow.toISOString();
          const history = before.suggestedCollections.map(item => {
            const availableIds = item.screenshotIds.filter(id => validScreenshotIds.has(id));
            if ((item.status === 'pending' || item.status === 'snoozed') && availableIds.length < SMART_COLLECTION_CONFIG.minimumEvidenceCount) {
              return {...item, screenshotIds: availableIds, evidenceCount: availableIds.length, status: 'expired' as const, updatedAt: evaluationTimestamp};
            }
            if (item.status === 'snoozed' && item.snoozedUntil && Date.parse(item.snoozedUntil) <= evaluationTime) {
              return {...item, status: 'pending' as const, snoozedUntil: undefined, updatedAt: evaluationTimestamp};
            }
            return availableIds.length === item.screenshotIds.length
              ? item
              : {...item, screenshotIds: availableIds, evidenceCount: availableIds.length, updatedAt: evaluationTimestamp};
          });
          const resolvedConfig = resolveSmartCollectionConfig(before.settings.collectionSuggestionSensitivity);
          const featureScreenshots = before.screenshots.map(item => ({...item, filename: item.fileName}));
          const localGenerated = await generateSmartCollectionSuggestions(
            featureScreenshots,
            before.collections,
            before.collectionFeedback,
            {
              sensitivity: before.settings.collectionSuggestionSensitivity,
              // Pending proposals need a fresh engine candidate so the
              // reconciliation pass can update or expire their evidence.
              // A still-snoozed proposal remains a temporary blocker.
              pendingSuggestions: history.filter(item => item.status === 'snoozed'),
            },
          );
          let cloudGenerated: SuggestedCollection[] = [];
          if (before.settings.cloudAnalysisEnabled
            && before.settings.cloudCollectionSuggestionsEnabled
            && before.screenshots.length >= SMART_COLLECTION_CONFIG.minimumScreenshotsForSuggestions) {
            try {
              const response = await requestCloudCollectionSuggestions(before.screenshots, before.collections, {enabled: true, minimumEvidenceCount: SMART_COLLECTION_CONFIG.minimumEvidenceCount});
              cloudGenerated = response.filter(item => !isCollectionSuggestionInDismissalCooldown(
                item,
                before.collectionFeedback,
                history,
                evaluationNow,
                {
                  cooldownDays: resolvedConfig.dismissalCooldownDays,
                  nameSimilarityThreshold: resolvedConfig.nearDuplicateNameSimilarity,
                },
              ));
            } catch {
              // Cloud failure is fully recoverable — local suggestions are unaffected.
              // Don't surface a warning banner; the user's library works fine.
            }
          }
          const suggestions = reconcileCollectionSuggestions({
            history,
            localSuggestions: localGenerated,
            cloudSuggestions: cloudGenerated,
          }, {
            now: evaluationNow,
            maxPendingSuggestions: resolvedConfig.maxPendingSuggestions,
            nameSimilarityThreshold: resolvedConfig.nearDuplicateNameSimilarity,
            screenshotSetSimilarityThreshold: resolvedConfig.candidateMergeSimilarity,
          });
          const pending = suggestions.filter(item => item.status === 'pending');
          const suggestionByScreenshot = new Map<string, SuggestedCollection>();
          for (const suggestion of pending) {
            for (const screenshotId of suggestion.screenshotIds) {
              if (!suggestionByScreenshot.has(screenshotId)) suggestionByScreenshot.set(screenshotId, suggestion);
            }
          }
          const existingRecommendationByScreenshot = await recommendExistingCollections(
            featureScreenshots,
            before.collections,
            before.collectionFeedback,
          );
          let changedDuringGeneration = false;
          set(state => {
            changedDuringGeneration = state.screenshots !== before.screenshots
              || state.collections !== before.collections
              || state.collectionFeedback !== before.collectionFeedback
              || state.suggestedCollections !== before.suggestedCollections
              || state.settings.smartCollectionsEnabled !== before.settings.smartCollectionsEnabled
              || state.settings.cloudAnalysisEnabled !== before.settings.cloudAnalysisEnabled
              || state.settings.cloudCollectionSuggestionsEnabled !== before.settings.cloudCollectionSuggestionsEnabled
              || state.settings.collectionSuggestionSensitivity !== before.settings.collectionSuggestionSensitivity;
            const proposalsChanged = state.suggestedCollections !== before.suggestedCollections;
            const currentSuggestionById = new Map(state.suggestedCollections.map(item => [item.id, item]));
            const mergedSuggestions = proposalsChanged
              ? suggestions.map(item => currentSuggestionById.get(item.id) || item)
              : suggestions;
            if (proposalsChanged) {
              const mergedIds = new Set(mergedSuggestions.map(item => item.id));
              for (const current of state.suggestedCollections) {
                if (!mergedIds.has(current.id)) mergedSuggestions.push(current);
              }
            }
            return {
              suggestedCollections: mergedSuggestions,
              screenshots: changedDuringGeneration ? state.screenshots : state.screenshots.map(item => {
                if (item.collectionId) return item;
                const recommendation = existingRecommendationByScreenshot.get(item.id);
                if (recommendation) {
                  const recommendedCollection = state.collections.find(collection => collection.id === recommendation.collectionId);
                  return {
                    ...item,
                    suggestedCollectionId: recommendation.collectionId,
                    suggestedCollectionName: recommendedCollection?.name,
                    collectionSuggestionReason: recommendation.reason,
                  };
                }
                const suggestion = suggestionByScreenshot.get(item.id);
                if (!suggestion) return {
                  ...item,
                  suggestedCollectionId: undefined,
                  suggestedCollectionName: undefined,
                  collectionSuggestionReason: undefined,
                };
                return {
                  ...item,
                  suggestedCollectionId: undefined,
                  suggestedCollectionName: suggestion.proposedName,
                  collectionSuggestionReason: suggestion.reasons[0],
                };
              }),
              collectionSuggestionsDirty: changedDuringGeneration,
              collectionSuggestionGenerating: false,
              collectionSuggestionError: undefined,
              lastCollectionEvaluationAt: timestamp(),
            };
          });
          if (changedDuringGeneration) scheduleSmartCollectionRefresh();
          return get().suggestedCollections.filter(item => item.status === 'pending');
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Collection suggestions are temporarily unavailable.';
          set({collectionSuggestionGenerating: false, collectionSuggestionError: message, lastCollectionEvaluationAt: timestamp()});
          return get().suggestedCollections.filter(item => item.status === 'pending');
        }
      },
      acceptCollectionSuggestion: suggestionId => {
        const result = acceptSuggestionState(get(), suggestionId);
        if (!result.patch || !result.collection) return undefined;
        set(result.patch);
        scheduleSmartCollectionRefresh();
        return result.collection;
      },
      renameAndAcceptCollectionSuggestion: (suggestionId, name) => {
        const result = acceptSuggestionState(get(), suggestionId, name);
        if (!result.patch || !result.collection) return undefined;
        set(result.patch);
        scheduleSmartCollectionRefresh();
        return result.collection;
      },
      dismissCollectionSuggestion: suggestionId => {
        const suggestion = get().suggestedCollections.find(item => item.id === suggestionId);
        if (!suggestion) return;
        const now = timestamp();
        set(state => ({
          suggestedCollections: state.suggestedCollections.map(item => item.id === suggestionId ? {...item, status: 'dismissed', dismissedAt: now, updatedAt: now} : item),
          screenshots: state.screenshots.map(item => suggestion.screenshotIds.includes(item.id) && !item.suggestedCollectionId ? {...item, suggestedCollectionName: undefined, collectionSuggestionReason: undefined} : item),
          collectionFeedback: [...state.collectionFeedback, feedbackRecord('dismissed', {screenshotIds: suggestion.screenshotIds, suggestionId, proposedName: suggestion.proposedName, evidenceKeywords: suggestion.keywords})],
          organizationEvents: [...state.organizationEvents, organizationEvent('suggestion_dismissed', suggestion.screenshotIds)],
          collectionSuggestionsDirty: true,
        }));
        scheduleSmartCollectionRefresh();
      },
      snoozeCollectionSuggestion: (suggestionId, days = 7) => {
        const suggestion = get().suggestedCollections.find(item => item.id === suggestionId);
        if (!suggestion) return;
        set(state => ({
          suggestedCollections: state.suggestedCollections.map(item => item.id === suggestionId ? {...item, status: 'snoozed', snoozedUntil: new Date(Date.now() + days * 864e5).toISOString(), updatedAt: timestamp()} : item),
          screenshots: state.screenshots.map(item => suggestion.screenshotIds.includes(item.id) && !item.suggestedCollectionId ? {...item, suggestedCollectionName: undefined, collectionSuggestionReason: undefined} : item),
          collectionSuggestionsDirty: true,
        }));
        scheduleSmartCollectionRefresh();
      },
      recordCollectionFeedback: input => {
        set(state => ({
          collectionFeedback: [...state.collectionFeedback, feedbackRecord(input.decision, input)],
          collectionSuggestionsDirty: true,
        }));
        scheduleSmartCollectionRefresh();
      },
      resetCollectionLearning: () => {
        set({collectionFeedback: [], organizationEvents: [], suggestedCollections: [], collectionSuggestionsDirty: true});
        scheduleSmartCollectionRefresh();
      },
      addReminder: (screenshotId, at) => set(state => {
        const existing = state.reminders.find(reminder => reminder.screenshotId === screenshotId && !reminder.completed);
        const reminders = existing
          ? state.reminders.map(reminder => reminder.id === existing.id ? {...reminder, at} : reminder)
          : [...state.reminders, {id: uniqueId('reminder'), screenshotId, at, completed: false}];
        return {reminders, screenshots: state.screenshots.map(item => item.id === screenshotId ? {...item, reminderAt: at, updatedAt: timestamp()} : item)};
      }),
      completeReminder: id => set(state => {
        const target = state.reminders.find(reminder => reminder.id === id);
        return {
          reminders: state.reminders.map(reminder => reminder.id === id ? {...reminder, completed: true} : reminder),
          screenshots: target ? state.screenshots.map(item => item.id === target.screenshotId ? {...item, reminderAt: undefined, updatedAt: timestamp()} : item) : state.screenshots,
        };
      }),
      clearAllData: () => {
        clearScreenshotFeatureCache();
        set({
          screenshots: [],
          collections: [],
          suggestedCollections: [],
          collectionFeedback: [],
          organizationEvents: [],
          reminders: [],
          collectionSuggestionsDirty: true,
        });
      },
      setSettings: patch => {
        const suggestionBehaviorChanged = patch.smartCollectionsEnabled !== undefined
          || patch.collectionSuggestionSensitivity !== undefined
          || patch.cloudCollectionSuggestionsEnabled !== undefined
          || patch.cloudAnalysisEnabled !== undefined;
        set(state => ({
          settings: mergeAppSettings({...state.settings, ...patch}),
          collectionSuggestionsDirty: suggestionBehaviorChanged ? true : state.collectionSuggestionsDirty,
        }));
        if (suggestionBehaviorChanged && get().settings.smartCollectionsEnabled) scheduleSmartCollectionRefresh();
      },
      importData: data => {
        clearScreenshotFeatureCache();
        const migrated = migrateLegacyCategoriesToCollections(data) as unknown as Partial<AppStore>;
        set(state => ({
          schemaVersion: preservedSchemaVersion(migrated.schemaVersion, state.schemaVersion),
          screenshots: Array.isArray(migrated.screenshots) ? migrated.screenshots : state.screenshots,
          collections: Array.isArray(migrated.collections) ? migrated.collections : state.collections,
          suggestedCollections: Array.isArray(migrated.suggestedCollections) ? migrated.suggestedCollections : state.suggestedCollections,
          collectionFeedback: Array.isArray(migrated.collectionFeedback) ? migrated.collectionFeedback : state.collectionFeedback,
          organizationEvents: Array.isArray(migrated.organizationEvents) ? migrated.organizationEvents : state.organizationEvents,
          reminders: Array.isArray(migrated.reminders) ? migrated.reminders : state.reminders,
          settings: mergeAppSettings(migrated.settings || state.settings),
          collectionSuggestionsDirty: true,
        }));
        scheduleSmartCollectionRefresh();
      },
    }),
    {
      name: 'refind-v2',
      version: REFIND_PERSIST_SCHEMA_VERSION,
      storage: createJSONStorage(() => AsyncStorage),
      migrate: async persisted => {
        await backupLegacyPersistedState(AsyncStorage, persisted);
        return migrateLegacyCategoriesToCollections(persisted) as unknown as AppStore;
      },
      merge: (persisted, current) => {
        const saved = migrateLegacyCategoriesToCollections(persisted) as unknown as Partial<AppStore>;
        return {
          ...current,
          ...saved,
          schemaVersion: preservedSchemaVersion(saved.schemaVersion, current.schemaVersion),
          screenshots: Array.isArray(saved.screenshots) ? saved.screenshots : current.screenshots,
          collections: Array.isArray(saved.collections) ? saved.collections : current.collections,
          suggestedCollections: Array.isArray(saved.suggestedCollections) ? saved.suggestedCollections : current.suggestedCollections,
          collectionFeedback: Array.isArray(saved.collectionFeedback) ? saved.collectionFeedback : current.collectionFeedback,
          organizationEvents: Array.isArray(saved.organizationEvents) ? saved.organizationEvents : current.organizationEvents,
          reminders: Array.isArray(saved.reminders) ? saved.reminders : current.reminders,
          settings: mergeAppSettings(saved.settings),
          hydrated: false,
          collectionSuggestionGenerating: false,
        };
      },
      partialize: state => ({...state, hydrated: false, collectionSuggestionGenerating: false, collectionSuggestionError: undefined}),
      onRehydrateStorage: () => () => {
        // Reconcile persisted proposals and elapsed snoozes after every app
        // restart, including a restart that interrupted the previous pass.
        useAppStore.setState({hydrated: true, collectionSuggestionsDirty: true});
        scheduleSmartCollectionRefresh();
      },
    },
  ),
);

if (useAppStore.persist.hasHydrated()) useAppStore.setState({hydrated: true});
