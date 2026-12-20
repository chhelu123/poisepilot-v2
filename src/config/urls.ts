/**
 * Centralised checkout & external URL constants.
 *
 * Change URLs here once — all files that import from this module
 * will pick up the update automatically.
 */

// Every plan button opens PoisePilot's own checkout on poisepilot.com (Razorpay):
// sign in, then pay for the Day Pass, Week Pass, Pro or Max. Older plan names map
// to the nearest plan: packs -> Day / Week, Standard and Pro tiers -> Pro, Max /
// Ultra / Unlimited -> Max, and the own-keys licences -> the pricing section.
export const CHECKOUT_URLS = {
    /**
     * The PoisePilot API Pro tier (monthly), the same product as `apiPro`.
     * NOT the standalone Pro licence (proYearly / proLifetime below).
     * Nothing reads this key (2026-11-07); kept so an import cannot break.
     */
    pro: 'https://poisepilot.com/login?buy=pro',
    /** PoisePilot Pro licence, yearly (own AI keys); the Unlock Pro plans page */
    proYearly: 'https://poisepilot.com/#pricing',
    /** PoisePilot Pro licence, lifetime (own AI keys) */
    proLifetime: 'https://poisepilot.com/#pricing',
    /** PoisePilot API — Standard tier, monthly ($8) */
    apiStandard: 'https://poisepilot.com/login?buy=pro',
    /** PoisePilot API — Pro tier, monthly ($15) */
    apiPro: 'https://poisepilot.com/login?buy=pro',
    /** PoisePilot API — Max tier, monthly ($25) */
    apiMax: 'https://poisepilot.com/login?buy=max',
    /** PoisePilot API — Ultra tier, monthly ($35) */
    apiUltra: 'https://poisepilot.com/login?buy=max',
    // Yearly: 10x monthly, billed once a year. The allowance still refills monthly.
    /** PoisePilot API — Standard tier, yearly ($80). No PoisePilot Pro. */
    apiStandardYearly: 'https://poisepilot.com/login?buy=pro',
    /** PoisePilot API — Pro tier, yearly ($150) */
    apiProYearly: 'https://poisepilot.com/login?buy=pro',
    /** PoisePilot API — Max tier, yearly ($250) */
    apiMaxYearly: 'https://poisepilot.com/login?buy=max',
    /** PoisePilot API — Ultra tier, yearly ($350) */
    apiUltraYearly: 'https://poisepilot.com/login?buy=max',
    // Unlimited (2026-12-04): fair use 80 meeting hours a month, 8 in any 24 h.
    /** PoisePilot API — Unlimited tier, monthly ($45) */
    apiUnlimited: 'https://poisepilot.com/login?buy=max',
    /** PoisePilot API — Unlimited tier, yearly ($450) */
    apiUnlimitedYearly: 'https://poisepilot.com/login?buy=max',
    // Pro packs: one-time. PoisePilot Pro + the API until the hours or the days
    // run out, whichever comes first. Another pack adds hours. Never renews.
    /** Light pack — $5, 2 hours of meetings within 2 days */
    packLight: 'https://poisepilot.com/login?buy=day',
    /** Heavy pack — $10, 5 hours of meetings within 5 days */
    packHeavy: 'https://poisepilot.com/login?buy=week',
    // One-time (2026-12-16): the monthly tier paid once for 30 days, and Pro
    // Yearly paid once for a year. Never renew. Shown only to buyers who look
    // like they are in mainland China (src/lib/wechatCheckout.mjs), because
    // Dodo offers WeChat Pay and Alipay for one-time payments only.
    /** PoisePilot API Standard, 1 month one-time ($8) */
    apiStandardOnce: 'https://poisepilot.com/login?buy=pro',
    /** PoisePilot API Pro, 1 month one-time ($15) */
    apiProOnce: 'https://poisepilot.com/login?buy=pro',
    /** PoisePilot API Max, 1 month one-time ($25) */
    apiMaxOnce: 'https://poisepilot.com/login?buy=max',
    /** PoisePilot API Ultra, 1 month one-time ($35) */
    apiUltraOnce: 'https://poisepilot.com/login?buy=max',
    /** PoisePilot API Unlimited, 1 month one-time ($45) */
    apiUnlimitedOnce: 'https://poisepilot.com/login?buy=max',
    /** PoisePilot Pro (own keys), 1 year one-time (same price as Pro Yearly) */
    proYearOnce: 'https://poisepilot.com/#pricing',
} as const;

/** The one-time month for each monthly API tier (WeChat Pay / Alipay buyers). */
export const ONE_TIME_URLS: Readonly<Record<string, string>> = {
    standard: CHECKOUT_URLS.apiStandardOnce,
    pro: CHECKOUT_URLS.apiProOnce,
    max: CHECKOUT_URLS.apiMaxOnce,
    ultra: CHECKOUT_URLS.apiUltraOnce,
    unlimited: CHECKOUT_URLS.apiUnlimitedOnce,
};

/** The website's pricing page, every plan side by side. */
export const PRICING_PAGE_URL = 'https://poisepilot.com/#pricing';
