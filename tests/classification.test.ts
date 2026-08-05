import {normalizeClassificationResult} from '../utils/classificationNormalization';
import {CLASSIFICATION_TAXONOMY, isValidPrimaryCategory, isValidSecondaryCategory, isValidItemType} from '../constants/classificationTaxonomy';

describe('Classification Taxonomy & Normalization', () => {
  it('validates correct taxonomy hierarchy', () => {
    expect(isValidPrimaryCategory('Fashion')).toBe(true);
    expect(isValidSecondaryCategory('Fashion', 'Footwear')).toBe(true);
    expect(isValidItemType('Fashion', 'Footwear', 'Sneakers')).toBe(true);
  });

  it('rejects invalid taxonomy nodes', () => {
    expect(isValidPrimaryCategory('FakeCategory')).toBe(false);
    expect(isValidSecondaryCategory('Fashion', 'FakeSub')).toBe(false);
    expect(isValidItemType('Fashion', 'Footwear', 'Spaceships')).toBe(false);
  });

  it('normalizes valid classification result correctly', () => {
    const raw = {
      primaryCategory: 'Fashion',
      secondaryCategory: 'Footwear',
      itemType: 'Sneakers',
      classificationConfidence: 0.95,
      suggestedTags: ['Sneaker', ' RUNNING SHOES ', 'nike'],
      attributes: {brand: 'Nike', style: 'Running'},
    };
    
    const result = normalizeClassificationResult(raw);
    expect(result.primaryCategory).toBe('Fashion');
    expect(result.secondaryCategory).toBe('Footwear');
    expect(result.itemType).toBe('Sneakers');
    expect(result.classificationConfidence).toBe(0.95);
    expect(result.suggestedTags).toContain('sneakers');
    expect(result.suggestedTags).toContain('nike');
    expect(result.suggestedTags.length).toBe(2); // deduped running shoes and sneaker to 'sneakers'
    expect(result.attributes.brand).toBe('Nike');
  });

  it('falls back invalid fields to Other', () => {
    const raw = {
      primaryCategory: 'Fashion',
      secondaryCategory: 'Footwear',
      itemType: 'Spaceships',
      classificationConfidence: 1.5,
      suggestedTags: [],
    };
    
    const result = normalizeClassificationResult(raw);
    expect(result.primaryCategory).toBe('Fashion');
    expect(result.secondaryCategory).toBe('Footwear');
    expect(result.itemType).toBe('Other');
    expect(result.classificationConfidence).toBe(1.0); // clamped
  });

  it('handles completely invalid data safely', () => {
    const raw = {
      primaryCategory: null,
      suggestedTags: 'not an array',
      attributes: 'not an object',
    };
    const result = normalizeClassificationResult(raw as any);
    expect(result.primaryCategory).toBe('Other');
    expect(result.itemType).toBe('Other');
    expect(result.suggestedTags).toEqual([]);
    expect(result.attributes).toEqual({});
  });
});
