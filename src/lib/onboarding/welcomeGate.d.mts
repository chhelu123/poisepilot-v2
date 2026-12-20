export declare const WELCOME_SEEN_KEY: 'poisepilot_seen_welcome_v1';
export declare const LEGACY_PERMS_SHOWN_KEY: 'poisepilot_perms_shown_v1';

export declare const ONBOARDING_STATE_KEY: 'poisepilot_onboarding_state_v1';

export function hasOnboardingHistory(raw: string | null | undefined): boolean;

export function shouldShowWelcome(
  flags: { seenStartup?: boolean; permsShown?: boolean } | null | undefined,
  local: { welcomeSeen?: boolean; permsShown?: boolean; onboarded?: boolean },
): boolean;
