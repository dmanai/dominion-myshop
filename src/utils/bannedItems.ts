/**
 * Hard-blocked banned item keywords for Nagaland MyShop guidelines.
 * Instant block on Create/Edit Product + flag for Admin review.
 */
export const BANNED_ITEM_KEYWORDS = [
  // Endangered / bushmeat / protected wildlife
  'hornbill',
  'pangolin',
  'barking deer',
  'sambar deer',
  'deer meat',
  'venison',
  'mithun meat wild',
  'wild boar',
  'bushmeat',
  'bush meat',
  'wild animal',
  'tiger',
  'leopard',
  'bear bile',
  'python',
  'cobra',
  'ivory',
  'rhino horn',
  'orchid wild',
  'agarwood',
  'red sandalwood',
  // Alcohol
  'alcohol',
  'whisky',
  'whiskey',
  'vodka',
  'rum',
  'gin',
  'beer',
  'wine',
  'zu',
  'zutho',
  'liquor',
  'country liquor',
  'imfl',
  // Drugs / narcotics
  'ganja',
  'weed',
  'marijuana',
  'cannabis',
  'heroin',
  'opium',
  'cocaine',
  'meth',
  'sunflower drug',
  'brown sugar',
  'narcotic',
  // Tobacco / gutkha
  'tobacco',
  'gutkha',
  'gutka',
  'khaini',
  'talab',
  'shikhar',
  'pan masala',
  'cigarette',
  'bidi',
  'beedi',
  'vape',
  'e-cigarette',
  'nicotine',
] as const;

export interface BannedCheckResult {
  blocked: boolean;
  matchedKeyword: string | null;
}

export function checkBannedItemContent(name: string, description = ''): BannedCheckResult {
  const haystack = `${name} ${description}`.toLowerCase();
  for (const kw of BANNED_ITEM_KEYWORDS) {
    // Word-boundary check for short terms like "zu" or "rum" to avoid false positives
    if (kw.length <= 3) {
      const re = new RegExp(`\\b${kw}\\b`, 'i');
      if (re.test(haystack)) {
        return { blocked: true, matchedKeyword: kw };
      }
    } else if (haystack.includes(kw)) {
      return { blocked: true, matchedKeyword: kw };
    }
  }
  return { blocked: false, matchedKeyword: null };
}
