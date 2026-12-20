// The server the app talks to. the legacy hosted API (the legacy API / its
// PoisePilot rename: /v1/chat, telemetry, reviews, packs, share links, hosted
// retrieval, diagnostics, extension registry, training uploads) does not exist
// for PoisePilot, so every caller of that API checks legacyApiEnabled() first
// and stays off. What PoisePilot does run is the PoisePilot backend
// (poisepilotBackend.ts): sign-in, plans, metering, Deepgram tokens, DeepSeek.
//
// POISEPILOT_API_URL still overrides the address (local testing).

import { DEFAULT_BACKEND_URL } from './poisepilotBackend';

export const DEFAULT_POISEPILOT_API_URL = DEFAULT_BACKEND_URL;

export function poisepilotApiBase(env: NodeJS.ProcessEnv = process.env): string {
    return (env.POISEPILOT_API_URL || DEFAULT_POISEPILOT_API_URL).replace(/\/+$/, '');
}

/**
 * the legacy hosted routes are gone. Always false: nothing may send usage,
 * telemetry, transcripts, training data or keys to a server PoisePilot does
 * not run.
 */
export function legacyApiEnabled(): boolean {
    return false;
}
