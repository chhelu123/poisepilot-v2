// electron/services/poisepilotBackend.ts
//
// The PoisePilot backend (github.com/chhelu123/poisepilot-backend) holds the
// Deepgram and DeepSeek keys. The app only ever holds a PoisePilot access
// token, sends it as a Bearer token, and the backend:
//
//   POST /v1/usage/session/start|heartbeat|end   meters the meeting
//   POST /v1/stt/token                           60-second Deepgram token (open session required)
//   POST /v1/deepseek/chat/completions           DeepSeek chat, OpenAI-compatible, streamed through
//
// Where the token comes from, first match wins:
//   1. process.env.POISEPILOT_ACCESS_TOKEN
//   2. a .env file in the app's settings folder (%APPDATA%/PoisePilot/.env on
//      Windows, ~/Library/Application Support/PoisePilot/.env on macOS), next to
//      the app, or in the working directory
//   3. the signed-in account's app session token (registerAccountTokenGetter)
//
// POISEPILOT_API_URL overrides the backend address (local testing).
//
// Platform note: plain fetch + fs; identical on macOS and Windows.

import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

export const DEFAULT_BACKEND_URL = 'https://poisepilot-backend.onrender.com';

/** Stands in for a Deepgram key when the backend issues the Deepgram tokens. */
export const BACKEND_DEEPGRAM_KEY = 'poisepilot-backend';

/** The free hosting tier can take ~40 s to wake. */
const WAKE_TIMEOUT_MS = 45_000;
const HEARTBEAT_MS = 60_000;

let fileValues: Record<string, string> | null = null;
let accountTokenGetter: () => string = () => '';

function parseEnvFile(text: string): Record<string, string> {
    const out: Record<string, string> = {};
    for (const raw of text.split(/\r?\n/)) {
        const line = raw.trim();
        if (!line || line.startsWith('#')) continue;
        const eq = line.indexOf('=');
        if (eq <= 0) continue;
        const name = line.slice(0, eq).trim().replace(/^export\s+/, '');
        let value = line.slice(eq + 1).trim();
        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
            value = value.slice(1, -1);
        }
        out[name] = value;
    }
    return out;
}

function loadFileValues(): Record<string, string> {
    if (fileValues) return fileValues;
    fileValues = {};
    const dirs: string[] = [];
    try {
        // Lazy so tests that run without Electron can import this module.
        const { app } = require('electron') as typeof import('electron');
        if (app?.getPath) dirs.push(app.getPath('userData'));
        if (app?.getAppPath) dirs.push(app.getAppPath());
    } catch { /* not inside Electron */ }
    dirs.push(process.cwd());
    for (const dir of [...new Set(dirs)]) {
        const path = join(dir, '.env');
        if (!existsSync(path)) continue;
        try {
            fileValues = parseEnvFile(readFileSync(path, 'utf8'));
            break;
        } catch { /* unreadable: try the next one */ }
    }
    return fileValues;
}

function readVar(name: string): string {
    const fromEnv = process.env[name]?.trim();
    if (fromEnv) return fromEnv;
    return loadFileValues()[name]?.trim() ?? '';
}

/** Account sign-in registers the signed-in session's token here. */
export function registerAccountTokenGetter(fn: () => string): void {
    accountTokenGetter = fn;
}

export function backendUrl(): string {
    return (readVar('POISEPILOT_API_URL') || DEFAULT_BACKEND_URL).replace(/\/+$/, '');
}

export function backendAccessToken(): string {
    return readVar('POISEPILOT_ACCESS_TOKEN') || accountTokenGetter() || '';
}

export function backendModeActive(): boolean {
    return !!backendAccessToken();
}

/** True when `key` is the backend access token rather than the user's own DeepSeek key. */
export function isBackendToken(key: string | null | undefined): boolean {
    return !!key && backendModeActive() && key === backendAccessToken();
}

/** Base URL for the OpenAI-compatible DeepSeek client using `key`. */
export function deepseekBaseUrlFor(key: string | null | undefined, direct: string): string {
    return isBackendToken(key) ? `${backendUrl()}/v1/deepseek` : direct;
}

export function isBackendDeepgramKey(key: string | null | undefined): boolean {
    return key === BACKEND_DEEPGRAM_KEY;
}

async function post(path: string, body?: unknown): Promise<any> {
    const r = await fetch(`${backendUrl()}${path}`, {
        method: 'POST',
        headers: {
            authorization: `Bearer ${backendAccessToken()}`,
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(WAKE_TIMEOUT_MS),
    });
    let data: any = null;
    try { data = await r.json(); } catch { /* empty body */ }
    if (!r.ok) {
        const code = data?.error || `http_${r.status}`;
        throw Object.assign(new Error(`PoisePilot backend ${path}: ${code}`), { status: r.status, code });
    }
    return data;
}

// ---- Meeting metering ------------------------------------------------------
//
// Deepgram tokens are only issued inside an open usage session. Every live
// Deepgram stream (microphone and system audio) holds the session while it
// runs; the last one to stop ends it.

let holders = 0;
let sessionId: string | null = null;
let opening: Promise<void> | null = null;
let heartbeat: ReturnType<typeof setInterval> | null = null;

async function openSession(): Promise<void> {
    if (sessionId) return;
    if (!opening) {
        opening = (async () => {
            const data = await post('/v1/usage/session/start');
            sessionId = String(data?.sessionId ?? '');
            if (!sessionId) throw new Error('PoisePilot backend: no session id');
            heartbeat = setInterval(() => {
                if (!sessionId) return;
                post('/v1/usage/session/heartbeat', { sessionId }).catch((err) => {
                    console.warn('[PoisePilotBackend] heartbeat failed:', err?.code || err?.message);
                    // Time used up, or the session was replaced/closed: open a new
                    // one on the next token request (which fails cleanly if no time is left).
                    if (err?.status === 402 || err?.status === 404 || err?.status === 409) {
                        clearSession();
                    }
                });
            }, HEARTBEAT_MS);
        })().finally(() => { opening = null; });
    }
    await opening;
}

function clearSession(): void {
    if (heartbeat) clearInterval(heartbeat);
    heartbeat = null;
    sessionId = null;
}

/** A live stream starts holding the metered session. */
export function acquireMeteredSession(): void {
    holders++;
}

/** A live stream stopped; the last one ends the session. */
export function releaseMeteredSession(): void {
    holders = Math.max(0, holders - 1);
    if (holders > 0 || !sessionId) return;
    const id = sessionId;
    clearSession();
    post('/v1/usage/session/end', { sessionId: id }).catch((err) => {
        console.warn('[PoisePilotBackend] session end failed:', err?.code || err?.message);
    });
}

/** A short-lived Deepgram token, opening the metered session first if needed. */
export async function fetchDeepgramToken(): Promise<string> {
    await openSession();
    try {
        const data = await post('/v1/stt/token');
        if (!data?.access_token) throw new Error('PoisePilot backend: no Deepgram token');
        return String(data.access_token);
    } catch (err: any) {
        // The session closed underneath us (replaced or expired): retry once with a new one.
        if (err?.code === 'session_not_started' || err?.status === 409) {
            clearSession();
            await openSession();
            const data = await post('/v1/stt/token');
            return String(data.access_token);
        }
        throw err;
    }
}

/** Wake the backend early so the first answer is not slow. */
export function warmBackend(): void {
    if (!backendModeActive()) return;
    void fetch(`${backendUrl()}/health`, { signal: AbortSignal.timeout(60_000) }).catch(() => {});
}
