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
  assert.equal(body.max_completion_tokens, 1024);
  assert.equal(body.max_tokens, undefined);
  assert.equal(body.reasoning_effort, null);
  assert.deepEqual(body.chat_template_kwargs, { enable_thinking: false });

  // GLM-4.7-Flash can spend a short completion budget on reasoning and return
  // no visible text. The adapter must disable thinking and retry length stops.
  const retryBudgets = [];
  globalThis.fetch = async (url, options) => {
    const requestBody = JSON.parse(options.body);
    retryBudgets.push(requestBody.max_completion_tokens);
    if (retryBudgets.length === 1) {
      return { ok: true, status: 200, json: async () => ({
        choices: [{ message: { content: '' }, finish_reason: 'length' }],
      }) };
    }
    return { ok: true, status: 200, json: async () => ({
      choices: [{ message: { content: 'Recovered Cloudflare report.' }, finish_reason: 'stop' }],
    }) };
  };
  const recovered = await generateWithAI({ question: 'Write a concise 50-word report.', maxOutputTokens: 128 });
  assert.equal(recovered.text, 'Recovered Cloudflare report.');
  assert.deepEqual(retryBudgets, [1024, 8192]);



  // An explicit user selection must win over the server's default provider order
  // and must not silently fall back to Gemini or Groq.
  process.env.GEMINI_API_KEY = 'test-gemini-key';
  process.env.GROQ_API_KEY = 'test-groq-key';
  process.env.AI_PROVIDER = 'gemini';
  let forcedCalls = 0;
  globalThis.fetch = async (url) => {
    forcedCalls += 1;
    assert.match(String(url), /api\.cloudflare\.com/);
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'Explicit Cloudflare response.' }, finish_reason: 'stop' }] }) };
  };
  const forced = await generateWithAI({
    question: 'Use the selected Cloudflare provider.',
    providerChoice: 'cloudflare',
  });
  assert.equal(forced.text, 'Explicit Cloudflare response.');
  assert.equal(forced.provider, 'Cloudflare Workers AI');
  assert.equal(forcedCalls, 1);

  forcedCalls = 0;
  globalThis.fetch = async () => {
    forcedCalls += 1;
    return { ok: false, status: 429, json: async () => ({ error: { message: 'Selected Cloudflare provider unavailable.' } }) };
  };
  const forcedFailure = await generateWithAI({
    question: 'Do not switch providers.',
    providerChoice: 'cloudflare',
  });
  assert.equal(forcedFailure.text, null);
  assert.equal(forcedCalls, 1);
  assert.match(forcedFailure.error, /Selected Cloudflare provider unavailable/);

  // Restore the isolated single-provider setup for the basic error test.
  delete process.env.GEMINI_API_KEY;
  delete process.env.GROQ_API_KEY;
  process.env.AI_PROVIDER = 'cloudflare';
  globalThis.fetch = async () => ({ ok: false, status: 429, json: async () => ({ error: { message: 'Test quota limit reached.' } }) });
  const failed = await generateWithAI({ question: 'Trigger a controlled error.' });
  assert.equal(failed.text, null);
  assert.match(failed.error, /Test quota limit reached/);

  console.log('  ✓ Cloudflare Workers AI configuration and model status');
  console.log('  ✓ authenticated OpenAI-compatible request and response parsing');
  console.log('  ✓ explicit Cloudflare selection overrides server defaults');
  console.log('  ✓ explicit Cloudflare errors never fall back to Gemini or Groq');
  console.log('  ✓ provider errors are returned clearly');
  console.log('All Cloudflare AI integration tests passed.');
} finally {
  for (const [key, value] of Object.entries({ CLOUDFLARE_ACCOUNT_ID: saved.account, CLOUDFLARE_API_TOKEN: saved.token, CLOUDFLARE_AI_MODEL: saved.model, AI_PROVIDER: saved.provider, GEMINI_API_KEY: saved.gemini, GROQ_API_KEY: saved.groq })) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
  globalThis.fetch = saved.fetch;
}
