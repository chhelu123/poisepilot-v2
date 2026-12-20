// Screenshot reading puts PoisePilot first only when PoisePilot is the Active
// Model (2026-12-09). For a user on their own model it reads the screen after
// their own API keys, so a screenshot does not spend the plan's AI usage while
// the user's own vision-capable key is set up.
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const dist = (p) => path.join(__dirname, '../../../dist-electron/electron', p);
const electronPath = require.resolve('electron');
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'vision-poisepilot-last-'));
require.cache[electronPath] = {
  id: electronPath, filename: electronPath, loaded: true,
  exports: { app: { isReady: () => true, getPath: () => userData, getVersion: () => '0.0.0-test' }, safeStorage: { isEncryptionAvailable: () => false } },
};
const { buildVisionProviders } = require(dist('services/screen/VisionProviderRegistry.js'));

const KEYS = ['poisepilot', 'openai', 'gemini', 'claude', 'groq'];
const credentials = {
  getPoisePilotApiKey: () => 'key-poisepilot', getOpenaiApiKey: () => 'key-openai', getGeminiApiKey: () => 'key-gemini',
  getClaudeApiKey: () => 'key-claude', getGroqApiKey: () => 'key-groq', getDeepseekApiKey: () => undefined,
  getOpenrouterApiKey: () => undefined, getNvidiaNimApiKey: () => undefined, getFluxionApiKey: () => undefined,
  getAgentRouterApiKey: () => undefined, getLitellmBaseURL: () => undefined, getNinerouterBaseURL: () => undefined,
  getNinerouterVisionModels: () => [], getAllCredentials: () => ({}),
};

function order(activeModel, selection, extra = {}) {
  if (activeModel === null) delete globalThis.__poisepilotGetLLMHelper;
  else globalThis.__poisepilotGetLLMHelper = () => ({
    getCurrentModelId: () => activeModel,
    getActiveCustomProvider: () => (selection?.provider === 'custom' ? selection.custom : null), getActiveCurlProvider: () => null,
    getDirectAssistSelection: () => selection ?? ({ provider: activeModel === 'poisepilot' ? 'poisepilot' : 'openai', model: activeModel }),
    getFixedVisionModels: () => ({ openai: 'gpt-5.4', claude: 'claude-sonnet-4-6' }),
    getOllamaRecordTarget: () => null,
  });
  return buildVisionProviders({ mode: 'vision_first', localOnly: false, scopeAllowsScreenshots: true, ...extra }, credentials)
    .filter((p) => p.isConfigured && !p.isLocal).map((p) => p.id);
}

after(() => { delete globalThis.__poisepilotGetLLMHelper; });

describe('screenshot reading: where PoisePilot sits', () => {
  test('PoisePilot is the Active Model: it reads the screen first (unchanged)', () => {
    assert.equal(order('poisepilot')[0], 'poisepilot');
  });

  test('an own model is active: every own cloud key reads before PoisePilot', () => {
    const ids = order('gpt-5.4');
    const at = ids.indexOf('poisepilot');
    assert.ok(at > 0, ids.join(','));
    for (const own of ['openai', 'claude']) {
      const i = ids.findIndex((id) => id.startsWith(own));
      assert.ok(i >= 0 && i < at, `${own} before poisepilot: ${ids.join(',')}`);
    }
    assert.ok(ids.filter((id) => id.startsWith('gemini')).every((id) => ids.indexOf(id) < at), ids.join(','));
  });

  test('a stale "poisepilot" id behind a hosted custom endpoint: PoisePilot still follows the own keys', () => {
    const custom = { id: 'c-hosted', name: 'c-hosted', curlCommand: 'curl https://api.example.com/v1/chat -d \'{"image":"{{IMAGE_BASE64}}"}\'', responsePath: 'text' };
    const ids = order('poisepilot', { provider: 'custom', model: 'c-hosted', custom });
    assert.notEqual(ids[0], 'poisepilot', ids.join(','));
    assert.ok(ids.indexOf('poisepilot') > ids.indexOf('openai'), ids.join(','));
  });

  test('automatic screen-share snapshots keep the old order (no new cost on the user\'s own keys)', () => {
    assert.equal(order('gpt-5.4', undefined, { purpose: 'record', allowOAuthRecord: false })[0], 'poisepilot');
    assert.notEqual(order('gpt-5.4', undefined, { purpose: 'record' })[0], 'poisepilot', 'a record after a screenshot answer moves');
  });

  test('no Active Model known yet: order unchanged', () => {
    assert.equal(order(null)[0], 'poisepilot');
  });
});
