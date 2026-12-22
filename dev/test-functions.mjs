// Run: node dev/test-functions.mjs  — exercises the ledger rules with an in-memory storage.
import * as fx from '../pro.mira/functions.js';
import assert from 'node:assert/strict';

const mem = {}; const statuses = [];
const ctx = {
  space: {
    storage: { get: async k => mem[k], set: async (k, v) => { mem[k] = JSON.parse(JSON.stringify(v)); } },
    status: { set: async (...a) => { statuses.push(a); } }
  }
};
const rec = a => fx.toolRecord(a, ctx);
const T = 'Ozon 利润计算器';

let r = await rec({ task: T, event: 'plan', who: 'Codex', role: 'owner', family: 'OpenAI', detail: '验收：3 条', maxRounds: 2 });
assert.equal(r.ok, true); assert.equal(r.ledger.phase, 'working');

r = await rec({ task: T, event: 'dispatched', who: 'Antigravity', role: 'helper', family: 'Google', detail: '核对成本' });
assert.ok(r.ledger.warnings.some(w => w.includes('还没确认接单')), 'dispatched without accept warns');

r = await rec({ task: T, event: 'not_started', who: 'Antigravity', role: 'helper', detail: '委派权限拦截：不在可派给的助手里' });
assert.ok(r.ledger.warnings.some(w => w.includes('未启动') && w.includes('委派权限')), 'not_started reason surfaces');

r = await rec({ task: T, event: 'self_test', who: 'Codex', role: 'owner', detail: '单测 12/12' });
r = await rec({ task: T, event: 'review_requested', who: 'Claude Code', role: 'reviewer', family: 'Anthropic', session: 'claude:abc' });
assert.equal(r.ledger.reviewRound, 1); assert.equal(r.ledger.phase, 'in_review');

r = await rec({ task: T, event: 'review_issues', who: 'Claude Code', role: 'reviewer', openIssues: 3, detail: '1. 汇率 2. 运费 3. 俄语' });
assert.equal(r.ledger.phase, 'fixing'); assert.equal(r.ledger.openIssues, 3);

r = await rec({ task: T, event: 'fixed', who: 'Codex', role: 'owner' });
r = await rec({ task: T, event: 'review_requested', who: 'Claude Code', role: 'reviewer', family: 'Anthropic' });
assert.equal(r.ledger.reviewRound, 2);
r = await rec({ task: T, event: 'review_issues', who: 'Claude Code', role: 'reviewer', openIssues: 1 });
assert.ok(r.ledger.warnings.some(w => w.includes('上限')), 'cap reached warns');

r = await rec({ task: T, event: 'review_requested', who: 'Claude Code', role: 'reviewer' });
assert.ok(r.ledger.warnings.some(w => w.includes('超过上限')), 'over cap warns');
assert.ok(!r.ledger.warnings.some(w => w.includes('家族')), 'family remembered from earlier record');

// Same-family reviewer and self-review
const T2 = '自审测试';
await rec({ task: T2, event: 'plan', who: 'Claude Code', role: 'owner', family: 'Anthropic' });
r = await rec({ task: T2, event: 'review_requested', who: 'Claude Haiku', role: 'reviewer', family: 'anthropic' });
assert.ok(r.ledger.warnings.some(w => w.includes('同属')), 'same family warns');
r = await rec({ task: T2, event: 'delivered', who: 'Claude Code', role: 'owner' });
assert.ok(r.ledger.warnings.some(w => w.includes('未经独立复核')), 'delivered without pass warns');

// Clean pass: no warnings
const T3 = '干净的一项';
await rec({ task: T3, event: 'plan', who: 'Claude Code', role: 'owner', family: 'Anthropic' });
await rec({ task: T3, event: 'review_requested', who: 'codex', role: 'reviewer', family: 'OpenAI' });
await rec({ task: T3, event: 'review_passed', who: 'codex', role: 'reviewer' });
r = await rec({ task: T3, event: 'delivered', who: 'Claude Code', role: 'owner' });
assert.deepEqual(r.ledger.warnings, []); assert.equal(r.ledger.phase, 'delivered');

// Validation
r = await rec({ task: T3, event: 'nope', who: 'x', role: 'owner' });
assert.equal(r.ok, false);
r = await rec({ event: 'plan', who: 'x', role: 'owner' });
assert.equal(r.ok, false);

// Ledger + board
r = await fx.toolLedger({ task: T }, ctx); assert.equal(r.ok, true); assert.equal(r.ledger.task, T);
r = await fx.toolLedger({}, ctx); assert.equal(r.tasks.length, 3);
r = await fx.board({}, ctx); assert.equal(r.tasks.length, 3);
await fx.clearDelivered({}, ctx);
r = await fx.board({}, ctx); assert.equal(r.tasks.length, 1, 'both delivered tasks cleared');
await fx.removeTask({ key: 't:' + T.toLowerCase() }, ctx);
r = await fx.board({}, ctx); assert.equal(r.tasks.length, 0);


// ---- review r1 findings (Codex) ----
// F1: an old round's pass does not count once a newer round raised issues
const F1 = 'f1';
await rec({ task: F1, event: 'plan', who: 'Owner', role: 'owner', family: 'OpenAI' });
await rec({ task: F1, event: 'review_requested', who: 'R1', role: 'reviewer', family: 'Anthropic' });
await rec({ task: F1, event: 'review_passed', who: 'R1', role: 'reviewer' });
await rec({ task: F1, event: 'review_requested', who: 'R2', role: 'reviewer', family: 'Google' });
await rec({ task: F1, event: 'review_issues', who: 'R2', role: 'reviewer', openIssues: 2 });
r = await rec({ task: F1, event: 'delivered', who: 'Owner', role: 'owner' });
assert.ok(r.ledger.warnings.some(w => w.includes('复审未通过')), 'stale pass ignored');
// F1b: a pass with no family is not independent
const F1b = 'f1b';
await rec({ task: F1b, event: 'plan', who: 'Owner', role: 'owner', family: 'OpenAI' });
await rec({ task: F1b, event: 'review_requested', who: 'R', role: 'reviewer' });
await rec({ task: F1b, event: 'review_passed', who: 'R', role: 'reviewer' });
r = await rec({ task: F1b, event: 'delivered', who: 'Owner', role: 'owner' });
assert.ok(r.ledger.warnings.some(w => w.includes('未经独立复核')), 'no-family pass flagged');
// F1c: a pass without any review_requested is no round at all
const F1c = 'f1c';
await rec({ task: F1c, event: 'plan', who: 'Owner', role: 'owner', family: 'OpenAI' });
r = await rec({ task: F1c, event: 'review_passed', who: 'R', role: 'reviewer', family: 'Anthropic' });
assert.equal(r.ok, false, 'verdict without round refused');
r = await rec({ task: F1c, event: 'delivered', who: 'Owner', role: 'owner' });
assert.ok(r.ledger.warnings.some(w => w.includes('未经独立复核')), 'verdict without round does not count');
// F2: maxRounds frozen after plan / after reviews start
const F2 = 'f2';
await rec({ task: F2, event: 'plan', who: 'Owner', role: 'owner', family: 'OpenAI', maxRounds: 1 });
await rec({ task: F2, event: 'review_requested', who: 'R', role: 'reviewer', family: 'Anthropic' });
await rec({ task: F2, event: 'review_issues', who: 'R', role: 'reviewer', openIssues: 1 });
r = await rec({ task: F2, event: 'fixed', who: 'Owner', role: 'owner', maxRounds: 5 });
assert.equal(r.ledger.maxRounds, 1); assert.ok(r.notes.length);
r = await rec({ task: F2, event: 'plan', who: 'Owner', role: 'owner', maxRounds: 5 });
assert.equal(r.ledger.maxRounds, 1);
r = await rec({ task: F2, event: 'review_requested', who: 'R', role: 'reviewer' });
assert.ok(r.ledger.warnings.some(w => w.includes('超过上限')));
// F3: storage read failure refuses to write
let wrote = false;
const bad = { space: { storage: { get: async () => { throw new Error('down'); }, set: async () => { wrote = true; } }, status: { set: async () => {} } } };
r = await fx.toolRecord({ task: 'x', event: 'plan', who: 'a', role: 'owner' }, bad);
assert.equal(r.ok, false); assert.equal(wrote, false);
const garbled = { space: { storage: { get: async () => '{not json', set: async () => { wrote = true; } }, status: { set: async () => {} } } };
r = await fx.toolRecord({ task: 'x', event: 'plan', who: 'a', role: 'owner' }, garbled);
assert.equal(r.ok, false); assert.equal(wrote, false);
await assert.rejects(fx.board({}, bad));
// F4: owner reviewing their own work is flagged even with the same name
const F4 = 'f4';
await rec({ task: F4, event: 'plan', who: 'Codex', role: 'owner', family: 'OpenAI' });
await rec({ task: F4, event: 'review_requested', who: 'Codex', role: 'reviewer', family: 'Anthropic' });
r = await rec({ task: F4, event: 'review_passed', who: 'Codex', role: 'reviewer' });
assert.ok(r.ledger.warnings.some(w => w.includes('只算自测')), 'self review flagged');
assert.equal(r.ledger.participants.length, 2, 'owner row kept');
r = await rec({ task: F4, event: 'delivered', who: 'Codex', role: 'owner' });
assert.ok(r.ledger.warnings.some(w => w.includes('未经独立复核')));
// F5: prototype-ish names are ordinary keys
for (const name of ['__proto__', 'constructor', 'toString']) {
  r = await rec({ task: name, event: 'plan', who: name, role: 'owner' });
  assert.equal(r.ok, true, name); assert.equal(r.ledger.participants[0].who, name);
}
// F6: not_started / failed / blocked need a reason
r = await rec({ task: 'f6', event: 'failed', who: 'X', role: 'helper' });
assert.equal(r.ok, false);


// ---- review r2 findings (Codex) ----
// R2-1: a late verdict from the previous round's reviewer is refused
const G1 = 'g1';
await rec({ task: G1, event: 'plan', who: 'Owner', role: 'owner', family: 'OpenAI' });
await rec({ task: G1, event: 'review_requested', who: 'R1', role: 'reviewer', family: 'Anthropic', session: 's1' });
await rec({ task: G1, event: 'review_requested', who: 'R2', role: 'reviewer', family: 'Google', session: 's2' });
r = await rec({ task: G1, event: 'review_passed', who: 'R1', role: 'reviewer', session: 's1' });
assert.equal(r.ok, false, 'late verdict refused');
r = await fx.toolLedger({ task: G1 }, ctx); assert.equal(r.ledger.phase, 'in_review', 'phase untouched');
r = await rec({ task: G1, event: 'review_passed', who: 'R2', role: 'reviewer', session: 's1' });
assert.equal(r.ok, false, 'wrong session refused');
r = await rec({ task: G1, event: 'review_passed', who: 'R2', role: 'reviewer', session: 's2' });
assert.equal(r.ok, true);
r = await rec({ task: G1, event: 'review_issues', who: 'R2', role: 'reviewer', session: 's2' });
assert.equal(r.ok, false, 'second verdict in one round refused');
r = await rec({ task: G1, event: 'delivered', who: 'Owner', role: 'owner' });
assert.deepEqual(r.ledger.warnings, []);
// R2-2: a damaged entry blocks writes instead of being overwritten
for (const broken of [{ 't:x': null }, { 't:x': { title: 'x', participants: {}, events: [null], rounds: 0, maxRounds: 2 } }]) {
  let w = false;
  const c2 = { space: { storage: { get: async () => broken, set: async () => { w = true; } }, status: { set: async () => {} } } };
  r = await fx.toolLedger({ task: 'x' }, c2); assert.equal(r.ok, false);
  r = await fx.toolRecord({ task: 'x', event: 'plan', who: 'A', role: 'owner' }, c2); assert.equal(r.ok, false); assert.equal(w, false);
}
// R2-3: a 0.1.0 ledger (no prefixes) is read and migrated
const old = { 'my task': { key: 'my task', title: 'My Task', taskId: '', created: 1, updated: 1, maxRounds: 2, rounds: 0, openIssues: 0,
  lastVerdict: '', participants: { codex: { who: 'Codex', role: 'owner', family: 'OpenAI', state: '已定目标', reason: '', session: '' } },
  events: [{ at: 'x', event: 'plan', who: 'Codex', role: 'owner', detail: '' }], phase: 'working' } };
const om = { tasks: old };
const c3 = { space: { storage: { get: async k => om[k], set: async (k, v) => { om[k] = JSON.parse(JSON.stringify(v)); } }, status: { set: async () => {} } } };
r = await fx.toolLedger({ task: 'My Task' }, c3); assert.equal(r.ok, true);
r = await fx.toolRecord({ task: 'My Task', event: 'review_requested', who: 'Claude', role: 'reviewer', family: 'Anthropic' }, c3);
assert.equal(r.ok, true); assert.equal(Object.keys(om.tasks).length, 1, 'no duplicate task');
assert.equal(r.ledger.participants.length, 2);
r = await fx.board({}, c3); assert.equal(r.tasks[0].key, 't:my task');
await fx.removeTask({ key: r.tasks[0].key }, c3); assert.equal(Object.keys(om.tasks).length, 0, 'remove works on migrated key');

const last = statuses[statuses.length - 1];
assert.equal(last[0], 'board'); assert.ok(last[1].length <= 6);
console.log('all ledger checks passed; status line:', JSON.stringify(last.slice(1)));
