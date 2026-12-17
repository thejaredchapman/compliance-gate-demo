// Checks the request each model receives. fetch is stubbed, so nothing reaches the API.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

process.env.ANTHROPIC_API_KEY = 'test-key-not-real';
delete process.env.OFFLINE;
for (const name of ['HAIKU_MODEL', 'SONNET_MODEL', 'OPUS_MODEL']) delete process.env[name];

let sent;
let reply;
globalThis.fetch = async (_url, init) => {
  sent = JSON.parse(init.body);
  return new Response(JSON.stringify({ id: 'msg_test', type: 'message', role: 'assistant', model: sent.model, usage: {}, ...reply }), {
    headers: { 'content-type': 'application/json' },
  });
};

const { judgeRequest, extractRules } = await import('../src/claude.js');
const policy = JSON.parse(readFileSync(new URL('../policy/larkhaven-policy.json', import.meta.url)));
const toolReply = (input) => ({ stop_reason: 'tool_use', content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'tool_use', id: 't', name: 'x', input }] });

const calls = {
  judge: (key) => judgeRequest('Generate 3 fictional customers', policy, key),
  extract: (key) => extractRules('# Policy', policy, key),
};

// Sonnet 5.5 and Opus 5.5 answer a forced tool_choice with a 400.
for (const key of ['sonnet', 'opus']) {
  for (const [name, call] of Object.entries(calls)) {
    test(`${name} on ${key} asks for the tool without forcing it`, async () => {
      reply = toolReply({ decision: 'allow', rules: [] });
      await call(key);
      assert.deepEqual(sent.tool_choice, { type: 'auto' });
      assert.equal(sent.tools[0].strict, true);
      assert.match(JSON.stringify([sent.system, sent.messages]), new RegExp(sent.tools[0].name));
    });
  }
}

test('the Haiku judge still forces the tool, which Haiku accepts', async () => {
  reply = toolReply({ decision: 'allow' });
  await calls.judge('haiku');
  assert.deepEqual(sent.tool_choice, { type: 'tool', name: 'record_gate_decision' });
  assert.equal(sent.max_tokens, 1024);
});

test('every object in a strict schema closes additionalProperties', async () => {
  const open = (schema) =>
    (schema.type === 'object' && schema.additionalProperties !== false) ||
    Object.values(schema.properties ?? {}).some(open) ||
    (schema.items ? open(schema.items) : false);
  for (const call of Object.values(calls)) {
    reply = toolReply({ rules: [] });
    await call('sonnet');
    assert.equal(open(sent.tools[0].input_schema), false);
  }
});

test('a reply without the tool call is an error, never an allow', async () => {
  reply = { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Looks fine to me.' }] };
  await assert.rejects(calls.judge('sonnet'), /no decision.*end_turn/);
  await assert.rejects(calls.extract('sonnet'), /no table.*end_turn/);
});
