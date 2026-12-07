import assert from 'node:assert/strict';
import { aiStatus, generateWithAI } from '../src/ai.js';

const saved = {
  account: process.env.CLOUDFLARE_ACCOUNT_ID, token: process.env.CLOUDFLARE_API_TOKEN,
  model: process.env.CLOUDFLARE_AI_MODEL, provider: process.env.AI_PROVIDER,
  gemini: process.env.GEMINI_API_KEY, groq: process.env.GROQ_API_KEY, fetch: globalThis.fetch,
};

try {
  process.env.CLOUDFLARE_ACCOUNT_ID = 'test-account-id';
  process.env.CLOUDFLARE_API_TOKEN = 'test-token-never-real';
  process.env.CLOUDFLARE_AI_MODEL = '@cf/zai-org/glm-4.7-flash';
  process.env.AI_PROVIDER = 'cloudflare';
  delete process.env.GEMINI_API_KEY;
  delete process.env.GROQ_API_KEY;

  assert.deepEqual(aiStatus().configured, ['Cloudflare Workers AI']);
  assert.equal(aiStatus().provider, 'Cloudflare Workers AI');
  assert.equal(aiStatus().model, '@cf/zai-org/glm-4.7-flash');

  let requestedUrl = '';
  let requestOptions;
  globalThis.fetch = async (url, options) => {
    requestedUrl = String(url); requestOptions = options;
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'Cloudflare test response.' }, finish_reason: 'stop' }] }) };
  };
  const result = await generateWithAI({ question: 'Reply with a short connection test.', mode: 'answer', maxOutputTokens: 128 });
  assert.equal(result.text, 'Cloudflare test response.');
  assert.equal(result.provider, 'Cloudflare Workers AI');
  assert.equal(result.model, '@cf/zai-org/glm-4.7-flash');
  assert.equal(requestedUrl, 'https://api.cloudflare.com/client/v4/accounts/test-account-id/ai/v1/chat/completions');
  assert.equal(requestOptions.method, 'POST');
  assert.equal(requestOptions.headers.Authorization, 'Bearer test-token-never-real');
  const body = JSON.parse(requestOptions.body);
  assert.equal(body.model, '@cf/zai-org/glm-4.7-flash');
  assert.equal(body.messages[0].role, 'system');
  assert.equal(body.messages[1].role, 'user');
  assert.equal(body.max_tokens, 512);

  globalThis.fetch = async () => ({ ok: false, status: 429, json: async () => ({ error: { message: 'Test quota limit reached.' } }) });
  const failed = await generateWithAI({ question: 'Trigger a controlled error.' });
  assert.equal(failed.text, null);
  assert.match(failed.error, /Test quota limit reached/);

  console.log('  ✓ Cloudflare Workers AI configuration and model status');
  console.log('  ✓ authenticated OpenAI-compatible request and response parsing');
  console.log('  ✓ provider errors are returned clearly');
  console.log('All Cloudflare AI integration tests passed.');
} finally {
  for (const [key, value] of Object.entries({ CLOUDFLARE_ACCOUNT_ID: saved.account, CLOUDFLARE_API_TOKEN: saved.token, CLOUDFLARE_AI_MODEL: saved.model, AI_PROVIDER: saved.provider, GEMINI_API_KEY: saved.gemini, GROQ_API_KEY: saved.groq })) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
  globalThis.fetch = saved.fetch;
}
