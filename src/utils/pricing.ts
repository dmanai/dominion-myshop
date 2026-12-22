export type OfferType = 'none' | 'flat' | 'percent';

export interface PriceBreakdown {
  originalPrice: number;
  finalPrice: number;
  savings: number;
  hasOffer: boolean;
  badgeLabel: string;
}

/**
 * Computes discounted item price and badge label.
 * Validation: percent must be 1..90, flat must be > 0 and < price.
 */
export function computeDiscountedPrice(
  rawPrice: number,
  offerType?: OfferType,
  rawOfferValue?: number
): PriceBreakdown {
  const originalPrice = Math.max(0, Number(rawPrice) || 0);
  const type: OfferType = offerType || 'none';
  const value = Math.max(0, Number(rawOfferValue) || 0);

  if (type === 'percent' && value >= 1 && value <= 90 && originalPrice > 0) {
    const savings = Math.round((originalPrice * value) / 100);
    const finalPrice = Math.max(0, originalPrice - savings);
    if (savings > 0 && finalPrice < originalPrice) {
      return {
        originalPrice,
        finalPrice,
        savings,
        hasOffer: true,
        badgeLabel: `🔥 ${value}% OFF`,
      };
    }
  }

  if (type === 'flat' && value > 0 && value < originalPrice) {
    const savings = Math.round(value);
    const finalPrice = Math.max(0, originalPrice - savings);
    return {
      originalPrice,
      finalPrice,
      savings,
      hasOffer: true,
      badgeLabel: `₹${savings} OFF`,
    };
  }

  return {
    originalPrice,
    finalPrice: originalPrice,
    savings: 0,
    hasOffer: false,
    badgeLabel: '',
  };
}
