import {TAG_ALIASES} from '@/constants/tagAliases';
import {isValidPrimaryCategory, isValidSecondaryCategory, isValidItemType} from '@/constants/classificationTaxonomy';

export function normalizeClassificationResult(raw: Record<string, unknown>): {
  primaryCategory: string;
  secondaryCategory: string;
  itemType: string;
  classificationConfidence: number;
  attributes: {
    brand?: string;
    color?: string;
    material?: string;
    style?: string;
    gender?: string;
    size?: string;
  };
  suggestedTags: string[];
} {
  let primaryCategory = typeof raw.primaryCategory === 'string' ? raw.primaryCategory.trim() : 'Other';
  let secondaryCategory = typeof raw.secondaryCategory === 'string' ? raw.secondaryCategory.trim() : 'Other';
  let itemType = typeof raw.itemType === 'string' ? raw.itemType.trim() : 'Other';

  if (!isValidPrimaryCategory(primaryCategory)) {
    primaryCategory = 'Other';
    secondaryCategory = 'Other';
    itemType = 'Other';
  } else if (!isValidSecondaryCategory(primaryCategory as any, secondaryCategory)) {
    secondaryCategory = 'Other';
    itemType = 'Other';
  } else if (!isValidItemType(primaryCategory as any, secondaryCategory, itemType)) {
    itemType = 'Other';
  }

  let classificationConfidence = typeof raw.classificationConfidence === 'number' && Number.isFinite(raw.classificationConfidence) 
    ? raw.classificationConfidence 
    : 0.5;
  classificationConfidence = Math.max(0, Math.min(1, classificationConfidence));

  const rawTags = Array.isArray(raw.suggestedTags) ? raw.suggestedTags : [];
  const normalizedTags = new Set<string>();
  for (const tag of rawTags) {
    if (typeof tag !== 'string') continue;
    let t = tag.trim().toLowerCase();
    if (!t) continue;
    if (TAG_ALIASES[t]) t = TAG_ALIASES[t];
    normalizedTags.add(t);
    if (normalizedTags.size >= 12) break;
  }

  const rawAttr = typeof raw.attributes === 'object' && raw.attributes ? (raw.attributes as Record<string, unknown>) : {};
  const cleanAttr = (val: unknown, maxLen: number) => typeof val === 'string' ? val.trim().slice(0, maxLen) || undefined : undefined;

  return {
    primaryCategory,
    secondaryCategory,
    itemType,
    classificationConfidence,
    attributes: {
      brand: cleanAttr(rawAttr.brand, 100),
      color: cleanAttr(rawAttr.color, 100),
      material: cleanAttr(rawAttr.material, 100),
      style: cleanAttr(rawAttr.style, 100),
      gender: cleanAttr(rawAttr.gender, 50),
      size: cleanAttr(rawAttr.size, 50),
    },
    suggestedTags: Array.from(normalizedTags),
  };
}
