export const CLASSIFICATION_TAXONOMY = {
  Fashion: {
    Clothing: ['T-shirt', 'Shirt', 'Blouse', 'Sweater', 'Hoodie', 'Jacket', 'Coat', 'Dress', 'Skirt', 'Pants', 'Jeans', 'Shorts', 'Activewear', 'Underwear', 'Other'],
    Footwear: ['Sneakers', 'Boots', 'Sandals', 'Loafers', 'Heels', 'Flats', 'Slippers', 'Other'],
    Bags: ['Backpack', 'Handbag', 'Tote bag', 'Crossbody bag', 'Wallet', 'Other'],
    Accessories: ['Hat', 'Belt', 'Scarf', 'Sunglasses', 'Watch', 'Jewelry', 'Other'],
    Other: ['Other'],
  },
  Food: {
    Recipe: ['Pasta', 'Soup', 'Salad', 'Dessert', 'Breakfast', 'Main dish', 'Drink', 'Other'],
    Restaurant: ['Cafe', 'Korean', 'Japanese', 'Chinese', 'Italian', 'Fast food', 'Bakery', 'Other'],
    Product: ['Snack', 'Beverage', 'Ingredient', 'Supplement', 'Other'],
    Other: ['Other'],
  },
  Technology: {
    Electronics: ['Phone', 'Laptop', 'Tablet', 'Headphones', 'Monitor', 'Keyboard', 'Camera', 'Smartwatch', 'Charger', 'Other'],
    Software: ['Mobile app', 'Website', 'Developer tool', 'Productivity app', 'Design tool', 'Other'],
    Other: ['Other'],
  },
  Travel: {
    Place: ['Cafe', 'Restaurant', 'Hotel', 'Attraction', 'Beach', 'Museum', 'Park', 'Other'],
    Transportation: ['Flight', 'Train', 'Bus', 'Taxi', 'Rental car', 'Other'],
    Other: ['Other'],
  },
  Shopping: {
    Product: ['Furniture', 'Decor', 'Appliance', 'Book', 'Toy', 'Gift', 'Other'],
    Store: ['Online', 'Physical', 'Other'],
    Other: ['Other'],
  },
  Education: {
    Course: ['Online course', 'Degree', 'Certificate', 'Other'],
    Material: ['Book', 'Article', 'Video', 'Podcast', 'Other'],
    Other: ['Other'],
  },
  Fitness: {
    Workout: ['Gym', 'Yoga', 'Running', 'Cycling', 'Swimming', 'Home workout', 'Other'],
    Gear: ['Equipment', 'Clothing', 'Accessory', 'Other'],
    Other: ['Other'],
  },
  Beauty: {
    Skincare: ['Cleanser', 'Moisturizer', 'Serum', 'Mask', 'Sunscreen', 'Other'],
    Makeup: ['Face', 'Eyes', 'Lips', 'Other'],
    Haircare: ['Shampoo', 'Conditioner', 'Styling', 'Tool', 'Other'],
    Other: ['Other'],
  },
  Health: {
    Medical: ['Doctor', 'Pharmacy', 'Test', 'Other'],
    Wellness: ['Meditation', 'Therapy', 'Spa', 'Other'],
    Other: ['Other'],
  },
  Home: {
    Decor: ['Living room', 'Bedroom', 'Kitchen', 'Bathroom', 'Outdoor', 'Other'],
    Improvement: ['DIY', 'Tool', 'Material', 'Service', 'Other'],
    Other: ['Other'],
  },
  Work: {
    Tool: ['Software', 'Hardware', 'Service', 'Other'],
    Resource: ['Template', 'Guide', 'Reference', 'Other'],
    Other: ['Other'],
  },
  Finance: {
    Banking: ['Account', 'Card', 'Transfer', 'Other'],
    Investment: ['Stock', 'Crypto', 'Real estate', 'Other'],
    Expense: ['Bill', 'Subscription', 'Receipt', 'Other'],
    Other: ['Other'],
  },
  Entertainment: {
    Media: ['Movie', 'TV show', 'Music', 'Game', 'Book', 'Podcast', 'Other'],
    Event: ['Concert', 'Theater', 'Sports', 'Other'],
    Other: ['Other'],
  },
  Events: {
    Personal: ['Birthday', 'Wedding', 'Party', 'Other'],
    Professional: ['Conference', 'Meetup', 'Networking', 'Other'],
    Other: ['Other'],
  },
  Other: {
    Other: ['Other'],
  },
};

export type PrimaryCategory = keyof typeof CLASSIFICATION_TAXONOMY;

export function isValidPrimaryCategory(category: string | undefined | null): category is PrimaryCategory {
  if (!category) return false;
  return Object.prototype.hasOwnProperty.call(CLASSIFICATION_TAXONOMY, category);
}

export function isValidSecondaryCategory(primary: PrimaryCategory, secondary: string | undefined | null): boolean {
  if (!secondary) return false;
  if (!isValidPrimaryCategory(primary)) return false;
  return Object.prototype.hasOwnProperty.call(CLASSIFICATION_TAXONOMY[primary], secondary);
}

export function isValidItemType(primary: PrimaryCategory, secondary: string, itemType: string | undefined | null): boolean {
  if (!itemType) return false;
  if (!isValidSecondaryCategory(primary, secondary)) return false;
  const items = (CLASSIFICATION_TAXONOMY[primary] as Record<string, string[]>)[secondary];
  return Array.isArray(items) && items.includes(itemType);
}

export function getSecondaryCategories(primary: string): string[] {
  if (!isValidPrimaryCategory(primary)) return ['Other'];
  return Object.keys(CLASSIFICATION_TAXONOMY[primary]);
}

export function getItemTypes(primary: string, secondary: string): string[] {
  if (!isValidPrimaryCategory(primary) || !isValidSecondaryCategory(primary, secondary)) return ['Other'];
  return (CLASSIFICATION_TAXONOMY[primary] as Record<string, string[]>)[secondary] || ['Other'];
}

export const PRIMARY_CATEGORIES = Object.keys(CLASSIFICATION_TAXONOMY) as PrimaryCategory[];
