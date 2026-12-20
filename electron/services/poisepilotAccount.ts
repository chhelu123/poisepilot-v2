// electron/services/poisepilotAccount.ts
//
// PoisePilot account sign-in. The app has no keys of its own: answers (DeepSeek)
// and transcription (Deepgram) run through the PoisePilot backend on the
// signed-in account's plan (services/poisepilotBackend.ts).
//
// 1. signIn() opens https://poisepilot.com/login?app=1&state=<random>.
// 2. The website signs the user in and sends the browser to
//    poisepilot://auth?code=<one-time>&state=<same>.
// 3. handleDeepLink() checks the state and swaps the code at the backend
//    (/v1/auth/app-exchange) for an app session token, stored encrypted with
//    safeStorage. The token never reaches a renderer; windows only hear
//    { signedIn, email, plan }.
//
// Platform note: macOS delivers the link through 'open-url'; Windows through
// argv (first launch or 'second-instance').

import { app, BrowserWindow, ipcMain, safeStorage, shell } from 'electron';
import { randomBytes } from 'crypto';
import { hostname } from 'os';
import { existsSync, readFileSync, writeFileSync, unlinkSync } from 'fs';
import { join } from 'path';
import { backendUrl, registerAccountTokenGetter } from './poisepilotBackend';

export const PROTOCOL = 'poisepilot';
const WEB_LOGIN_URL = 'https://poisepilot.com/login';
const PENDING_TTL_MS = 15 * 60_000;
const NETWORK_TIMEOUT_MS = 45_000; // the free hosting tier can take ~40 s to wake

/** The account's plan, as the backend's /v1/me reports it. */
export interface PlanSummary {
    active: boolean;
    plan: string;
    planName?: string;
    kind?: 'pass' | 'monthly';
    endsAt?: string;
    secondsLeft?: number;
    secondsUsed?: number;
    secondsTotal?: number;
    aiLeft?: number;
    strongModel?: boolean;
}

export interface AccountState {
    signedIn: boolean;
    email: string;
    plan: PlanSummary | null;
}

let token = '';
let email = '';
let plan: PlanSummary | null = null;
let pending: { state: string; at: number } | null = null;

function storePath(): string {
    return join(app.getPath('userData'), 'poisepilot-account.json');
}

function load(): void {
    try {
        const path = storePath();
        if (!existsSync(path)) return;
        const saved = JSON.parse(readFileSync(path, 'utf8')) as { token?: string; email?: string };
        if (saved.token && safeStorage.isEncryptionAvailable()) {
            token = safeStorage.decryptString(Buffer.from(saved.token, 'base64'));
            email = saved.email || '';
        }
    } catch (err: any) {
        console.warn('[PoisePilotAccount] Could not read the saved sign-in:', err?.message);
        token = '';
        email = '';
    }
}

let triedLate = false;
/** Loads the saved sign-in if the first read missed it. True when it found one. */
function ensureLoaded(): boolean {
    if (token || triedLate || !safeStorage.isEncryptionAvailable()) return false;
    triedLate = true;
    load();
    if (token) console.log('[PoisePilotAccount] Saved sign-in loaded');
    return !!token;
}

function save(): void {
    const path = storePath();
    try {
        if (!token) {
            if (existsSync(path)) unlinkSync(path);
            return;
        }
        if (!safeStorage.isEncryptionAvailable()) {
            console.warn('[PoisePilotAccount] Encryption unavailable: the sign-in lasts until the app quits.');
            return;
        }
        const enc = safeStorage.encryptString(token).toString('base64');
        writeFileSync(path, JSON.stringify({ token: enc, email }), { mode: 0o600 });
    } catch (err: any) {
        console.warn('[PoisePilotAccount] Could not save the sign-in:', err?.message);
    }
}

export function accountState(): AccountState {
    ensureLoaded();
    return { signedIn: !!token, email: token ? email : '', plan: token ? plan : null };
}

// Called with the current token whenever sign-in state changes, so the AI
// client (set up once at launch) picks up a sign-in made later.
const tokenListeners: Array<(t: string) => void> = [];
export function onAccountTokenChanged(cb: (t: string) => void): void { tokenListeners.push(cb); }

function broadcast(): void {
    for (const cb of tokenListeners) { try { cb(token); } catch (err) { console.error('[PoisePilotAccount] token listener failed:', err); } }
    const state = accountState();
    for (const win of BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed()) win.webContents.send('poisepilot-account:changed', state);
    }
}

function broadcastError(message: string): void {
    for (const win of BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed()) win.webContents.send('poisepilot-account:error', message);
    }
}

export async function signIn(): Promise<{ ok: true }> {
    const state = randomBytes(24).toString('base64url');
    pending = { state, at: Date.now() };
    await shell.openExternal(`${WEB_LOGIN_URL}?app=1&state=${encodeURIComponent(state)}`);
    return { ok: true };
}

/** Parse poisepilot://auth?code=..&state=.. ; null for anything else. */
export function parseAuthLink(raw: string): { code: string; state: string } | null {
    let url: URL;
    try { url = new URL(raw); } catch { return null; }
    if (url.protocol !== `${PROTOCOL}:`) return null;
    const target = url.host || url.pathname.replace(/^\/+/, '');
    if (target !== 'auth') return null;
    const code = url.searchParams.get('code') || '';
    const state = url.searchParams.get('state') || '';
    if (!code || !state) return null;
    return { code, state };
}

export async function handleDeepLink(raw: string): Promise<boolean> {
    const link = parseAuthLink(raw);
    if (!link) return false;
    if (!pending || pending.state !== link.state || Date.now() - pending.at > PENDING_TTL_MS) {
        console.warn('[PoisePilotAccount] Ignoring a sign-in link this app did not start (or it expired)');
        broadcastError('This sign-in link has expired. Click Sign in again.');
        return false;
    }
    pending = null;
    try {
        const r = await fetch(`${backendUrl()}/v1/auth/app-exchange`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ code: link.code, state: link.state, deviceName: hostname().slice(0, 80) }),
            signal: AbortSignal.timeout(NETWORK_TIMEOUT_MS),
        });
        const data = (await r.json().catch(() => ({}))) as { token?: string; user?: { email?: string }; error?: string };
        if (!r.ok || !data.token) throw new Error(data.error || `HTTP ${r.status}`);
        token = data.token;
        email = data.user?.email || '';
        plan = null;
        save();
        console.log('[PoisePilotAccount] Signed in');
        broadcast();
        void refreshAccount();
        focusApp();
        return true;
    } catch (err: any) {
        console.error('[PoisePilotAccount] Sign-in exchange failed:', err?.message);
        broadcastError('Sign-in failed. Please try again.');
        return false;
    }
}

function focusApp(): void {
    try {
        const { AppState } = require('../main') as any;
        AppState?.getInstance?.()?.centerAndShowWindow?.();
        return;
    } catch { /* fall back to the first window */ }
    const win = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed());
    if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
}

export async function signOut(): Promise<{ ok: true }> {
    const old = token;
    token = '';
    email = '';
    plan = null;
    save();
    broadcast();
    if (old) {
        try {
            await fetch(`${backendUrl()}/v1/auth/logout`, {
                method: 'POST',
                headers: { authorization: `Bearer ${old}` },
                signal: AbortSignal.timeout(15_000),
            });
        } catch { /* gone locally either way */ }
    }
    return { ok: true };
}

/** Refresh the email and plan; signs out locally if the session was revoked. */
export async function refreshAccount(): Promise<AccountState> {
    if (!token) return accountState();
    try {
        const r = await fetch(`${backendUrl()}/v1/me`, {
            headers: { authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(NETWORK_TIMEOUT_MS),
        });
        if (r.status === 401) {
            token = '';
            email = '';
            plan = null;
            save();
            broadcast();
        } else if (r.ok) {
            const me = (await r.json()) as { user?: { email?: string }; billing?: PlanSummary };
            if (me.user?.email) email = me.user.email;
            plan = me.billing ?? null;
            save();
            broadcast();
        }
    } catch { /* offline: keep what we have */ }
    return accountState();
}

/** The poisepilot:// link as it reaches a second launch (Windows) or argv. */
export function deepLinkFromArgv(argv: string[]): string | undefined {
    return argv.find((a) => a.startsWith(`${PROTOCOL}://`) || a.startsWith(`${PROTOCOL}:/`));
}

/**
 * Register the poisepilot:// handler and the account IPC. Call before the app
 * is ready: macOS sends 'open-url' early.
 */
export function setupPoisePilotAccount(): void {
    load();
    // Read again lazily: at launch safeStorage can be unavailable until the
    // app is ready, and the first read then comes back empty.
    registerAccountTokenGetter(() => { ensureLoaded(); return token; });
    app.whenReady().then(() => { if (ensureLoaded()) broadcast(); }).catch(() => {});

    if (process.defaultApp && process.argv.length >= 2) {
        app.setAsDefaultProtocolClient(PROTOCOL, process.execPath, [require('path').resolve(process.argv[1])]);
    } else {
        app.setAsDefaultProtocolClient(PROTOCOL);
    }

    app.on('open-url', (event, url) => {
        event.preventDefault();
        void app.whenReady().then(() => handleDeepLink(url));
    });

    const initial = deepLinkFromArgv(process.argv);
    if (initial) void app.whenReady().then(() => handleDeepLink(initial));

    ipcMain.handle('poisepilot-account:get', () => accountState());
    ipcMain.handle('poisepilot-account:refresh', () => refreshAccount());
    ipcMain.handle('poisepilot-account:sign-in', () => signIn());
    ipcMain.handle('poisepilot-account:sign-out', () => signOut());
    ipcMain.handle('poisepilot-account:open', (_e, where: unknown) => {
        const url = where === 'plans' ? 'https://poisepilot.com/#pricing' : 'https://poisepilot.com/dashboard';
        return shell.openExternal(url);
    });

    void app.whenReady().then(() => { void refreshAccount(); });
}
