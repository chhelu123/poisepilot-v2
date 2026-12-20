/**
 * Sidrune AI (formerly Fluxion AI) sponsors PoisePilot. This is PoisePilot's own
 * partner link: sign-ups through it get $3 in API credit. It backs both the
 * launcher's sponsor card and the Fluxion provider card's "Get API key".
 * Since 2026-11-30 it is Sidrune's tracked sign-up link (Alex): affiliate code
 * `aff=4X9XFNNLNDWJ` plus the POISEPILOT_COMMUNITY promo, so Sidrune can count
 * sign-ups from PoisePilot. The API itself is still served from fluxionai.world
 * (LLMHelper). The name stays FLUXION_ to match the provider id.
 */
export const FLUXION_REFERRAL_URL = 'https://global.sidrune.ai/';

/**
 * AgentRouter's "Get API key" link on its provider card — PoisePilot's own
 * referral code (`aff=9ZCx`), as Alex supplied it. Not the `aff=IPN5` code in
 * AgentRouter's docs navigation, which is someone else's.
 */
export const AGENTROUTER_REFERRAL_URL = 'https://agentrouter.org/';

/** poisepilot.com/creators: a public post that reaches 5,000 views earns a month of Ultra. */
export const CREATORS_PROGRAM_URL = 'https://poisepilot.com/creators';

/** poisepilot.com/affiliate: a commission on sales referred within 30 days of a click. */
export const AFFILIATE_PROGRAM_URL = 'https://poisepilot.com/affiliate';

/** Inbound address for advertising and sponsorship enquiries. */
export const SPONSORSHIP_EMAIL = 'partnerships@poisepilot.com';

/**
 * Gmail compose, pre-addressed to SPONSORSHIP_EMAIL. Opened in the default
 * browser (open-external only allows https), so it works the same on macOS
 * and Windows whether or not a desktop mail client is configured.
 */
export const SPONSORSHIP_GMAIL_COMPOSE_URL = `https://mail.google.com/mail/?${new URLSearchParams({
    view: 'cm',
    fs: '1',
    to: SPONSORSHIP_EMAIL,
    su: 'Sponsorship / advertising on PoisePilot',
}).toString().replace(/\+/g, '%20')}`;
