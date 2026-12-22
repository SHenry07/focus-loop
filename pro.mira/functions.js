// Focus Loop (极简模式) — sandboxed functions.
// The ledger the agents write through the `record` tool and the board page reads.
// Plain JS, no dependencies, no network. Storage key: "tasks" (one object, capped).
//
// Keys inside the stored object are prefixed ("t:" for tasks, "p:" for participants)
// so that names such as "__proto__" or "constructor" are ordinary keys.

const STORE_KEY = 'tasks';
const MAX_TASKS = 40;
const MAX_EVENTS = 80;
const DEFAULT_ROUNDS = 2;
const HARD_MAX_ROUNDS = 5;

const EVENTS = [
  'plan', 'dispatched', 'accepted', 'not_started', 'failed', 'self_test',
  'review_requested', 'review_passed', 'review_issues', 'fixed', 'delivered', 'blocked'
];
const ROLES = ['owner', 'reviewer', 'helper', 'person'];
const NEEDS_REASON = ['not_started', 'failed', 'blocked'];

// What a participant's row says after each event.
const STATE_OF = {
  plan: '已定目标',
  dispatched: '已派单 · 待接单',
  accepted: '已接单',
  not_started: '未启动',
  failed: '失败',
  self_test: '已自测',
  review_requested: '复审中',
  review_passed: '复审通过',
  review_issues: '提出问题',
  fixed: '已按问题修改',
  delivered: '已交付',
  blocked: '等用户'
};

const PHASE_ZH = {
  working: '进行中',
  in_review: '复审中',
  fixing: '退回修改中',
  passed: '复审已通过',
  blocked: '等用户',
  delivered: '已交付'
};

function own(obj, k) { return Object.prototype.hasOwnProperty.call(obj, k); }

function str(v, max) {
  if (v === undefined || v === null) return '';
  const s = String(v).replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

function low(s) { return String(s || '').toLowerCase(); }

function famKey(f) {
  return low(str(f, 40)).replace(/[^a-z0-9一-鿿]/g, '');
}

function taskKey(args) {
  return 't:' + low(str(args.taskId, 80) || str(args.task, 80));
}

function partKey(who, role) {
  return 'p:' + low(who) + '|' + role;
}

// Reads the ledger. Returns { ok: true, all } — an empty ledger when nothing is stored yet —
// or { ok: false, error } when the store could not be read or holds something unreadable,
// so a caller never writes over records it failed to read.
async function loadAll(ctx) {
  let raw;
  try {
    raw = await ctx.space.storage.get(STORE_KEY);
  } catch (e) {
    return { ok: false, error: '读取账本失败：' + ((e && (e.message || e.code)) || e) + '（本次没有写入，稍后重试）' };
  }
  if (raw === undefined || raw === null) return { ok: true, all: {} };
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw); } catch (e) { return { ok: false, error: '账本内容无法解析，本次没有写入' }; }
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: '账本格式不对，本次没有写入' };
  const all = {};
  for (const k of Object.keys(raw)) {
    const t = raw[k];
    if (!validTask(t)) return { ok: false, error: '账本里有一条记录已损坏（' + str(k, 40) + '），本次没有写入；可在派单看板点「清空账本」重来' };
    const nk = k.indexOf('t:') === 0 ? k : 't:' + k;   // 0.1.0 stored tasks without the prefix
    if (nk !== k) migrateTask(t);
    if (own(all, nk)) continue;
    t.key = nk;
    all[nk] = t;
  }
  return { ok: true, all };
}

function validTask(t) {
  if (!t || typeof t !== 'object' || Array.isArray(t)) return false;
  if (typeof t.title !== 'string') return false;
  if (!t.participants || typeof t.participants !== 'object' || Array.isArray(t.participants)) return false;
  if (!Array.isArray(t.events)) return false;
  if (typeof t.rounds !== 'number' || typeof t.maxRounds !== 'number') return false;
  for (const pk of Object.keys(t.participants)) {
    const p = t.participants[pk];
    if (!p || typeof p !== 'object' || typeof p.who !== 'string' || typeof p.role !== 'string') return false;
  }
  for (const e of t.events) if (!e || typeof e !== 'object' || typeof e.event !== 'string') return false;
  return true;
}

// 0.1.0 kept participants under their bare lower-cased name and had no owner / verdict fields.
function migrateTask(t) {
  const parts = {};
  for (const pk of Object.keys(t.participants)) {
    const p = t.participants[pk];
    parts[pk.indexOf('p:') === 0 ? pk : partKey(p.who, p.role)] = p;
  }
  t.participants = parts;
  if (t.owner === undefined) {
    const o = Object.keys(parts).map(k => parts[k]).find(p => p.role === 'owner');
    t.owner = o ? { who: o.who, family: o.family || '', session: o.session || '' } : null;
  }
  if (t.verdict === undefined) t.verdict = null;
  if (t.current === undefined) t.current = null;
}

async function saveAll(ctx, all) {
  const keys = Object.keys(all);
  if (keys.length > MAX_TASKS) {
    // Drop the oldest delivered tasks first, then the oldest of any kind.
    keys.sort((a, b) => {
      const da = all[a].phase === 'delivered' ? 0 : 1;
      const db = all[b].phase === 'delivered' ? 0 : 1;
      return da - db || (all[a].updated || 0) - (all[b].updated || 0);
    });
    for (const k of keys.slice(0, keys.length - MAX_TASKS)) delete all[k];
  }
  await ctx.space.storage.set(STORE_KEY, all);
}

function phaseOf(task) {
  const evs = task.events;
  for (let i = evs.length - 1; i >= 0; i--) {
    const e = evs[i].event;
    if (e === 'delivered') return 'delivered';
    if (e === 'blocked') return 'blocked';
    if (e === 'review_requested') return 'in_review';
    if (e === 'review_issues') return 'fixing';
    if (e === 'review_passed') return 'passed';
    if (e === 'fixed' || e === 'self_test' || e === 'accepted' || e === 'dispatched' || e === 'plan') return 'working';
  }
  return 'working';
}

// Is this reviewer independent of the owner? Returns '' when it is, else the reason it is not.
function notIndependent(task, rv) {
  const owner = task.owner;
  if (!owner) return '还没有记负责人（plan），无法确认复审人独立';
  if (low(rv.who) === low(owner.who)) return rv.who + ' 就是负责人本人：只算自测';
  if (rv.session && owner.session && rv.session === owner.session) return '复审与负责人是同一个会话：只算自测';
  if (!rv.family) return '复审人 ' + rv.who + ' 没写模型家族，无法确认与负责人不同家族';
  if (!owner.family) return '负责人没写模型家族，无法确认复审人来自另一家族';
  if (famKey(rv.family) === famKey(owner.family)) return '复审人 ' + rv.who + ' 与负责人同属 ' + rv.family + ' 家族';
  return '';
}

// The verdict that counts: the latest one, and only if it belongs to the latest round.
function currentVerdict(task) {
  const v = task.verdict;
  if (!v || v.round !== task.rounds || task.rounds === 0) return null;
  return v;
}

// The rules the plugin holds the agents to.
function warningsOf(task) {
  const out = [];
  const parts = Object.keys(task.participants).map(k => task.participants[k]);

  for (const p of parts) {
    if (p.state === STATE_OF.dispatched) {
      out.push(p.who + ' 只是派了单、还没确认接单：不能对用户说「已开工」。');
    }
    if (p.state === STATE_OF.not_started || p.state === STATE_OF.failed) {
      out.push(p.who + ' ' + p.state + '（' + (p.reason || '未写原因') + '）：报告里要写明，不能算作参与。');
    }
  }
  // Independence of every reviewer who has acted in this task.
  const seen = {};
  for (const p of parts) {
    if (p.role !== 'reviewer' || own(seen, low(p.who))) continue;
    seen[low(p.who)] = 1;
    const why = notIndependent(task, p);
    if (why) out.push(why + '：不算独立复核。');
  }
  if (task.rounds > task.maxRounds) {
    out.push('复审已到第 ' + task.rounds + ' 轮，超过上限 ' + task.maxRounds + ' 轮：停止循环，把剩下的问题交给用户裁定。');
  } else if (task.rounds === task.maxRounds && task.verdict && task.verdict.verdict === 'issues' && task.openIssues > 0) {
    out.push('第 ' + task.rounds + ' 轮（上限）复审仍有 ' + task.openIssues + ' 个问题：不要再开新一轮，修完能修的，把剩下的列给用户裁定。');
  }
  if (task.phase === 'delivered') {
    const v = currentVerdict(task);
    if (!v) {
      out.push('交付时没有本轮有效的独立复审结论：报告里必须写明「未经独立复核」，自测不能顶替。');
    } else if (v.verdict !== 'passed') {
      out.push('最后一轮复审（第 ' + v.round + ' 轮）没有通过' + (v.openIssues ? '，当时有 ' + v.openIssues + ' 个问题' : '') + '：报告里必须列出未解决的问题，并写明「复审未通过」。');
    } else if (v.independent) {
      // A clean independent pass for the latest round.
    } else {
      out.push('最后一轮的「通过」来自非独立复审人（' + v.why + '）：报告里必须写明「未经独立复核」。');
    }
  }
  return out;
}

function nextHint(task) {
  switch (task.phase) {
    case 'working':
      return task.rounds === 0 ? '做完并自测后，送交另一家族的独立复审（review_requested）。' : '修完后开一个新的同家族复审会话再审（review_requested）。';
    case 'in_review':
      return '等复审人的结论；不要把自测当复审结论。';
    case 'fixing':
      return task.rounds >= task.maxRounds
        ? '已到轮数上限：修能修的，剩余问题写进报告交用户裁定，然后 delivered。'
        : '按问题清单逐条修改（记 fixed），再开一个新的同家族复审会话核对（review_requested）。';
    case 'passed':
      return '复审通过：给用户一份如实的交付报告，然后记 delivered。';
    case 'blocked':
      return '等用户拍板或授权；拿到答复后继续。';
    default:
      return '';
  }
}

function view(task) {
  return {
    task: task.title,
    taskId: task.taskId || undefined,
    phase: task.phase,
    phaseZh: PHASE_ZH[task.phase] || task.phase,
    reviewRound: task.rounds,
    maxRounds: task.maxRounds,
    openIssues: task.openIssues,
    participants: Object.keys(task.participants).map(k => {
      const p = task.participants[k];
      return {
        who: p.who, role: p.role, family: p.family || undefined, state: p.state,
        reason: p.reason || undefined, session: p.session || undefined
      };
    }),
    warnings: warningsOf(task),
    next: nextHint(task),
    recent: task.events.slice(-8).map(e => e.at + ' ' + e.who + ' ' + e.event + (e.detail ? '：' + e.detail : ''))
  };
}

function stamp() {
  return new Date().toISOString().replace('T', ' ').slice(0, 16);
}

async function refreshStatus(ctx, all) {
  try {
    const tasks = Object.keys(all).map(k => all[k]).filter(t => t.phase !== 'delivered');
    const review = tasks.filter(t => t.phase === 'in_review').length;
    const blocked = tasks.filter(t => t.phase === 'blocked').length;
    const short = tasks.length ? tasks.length + '进行' : '';
    const line = tasks.length
      ? '极简模式：' + tasks.length + ' 项进行中' + (review ? '，' + review + ' 项复审中' : '') + (blocked ? '，' + blocked + ' 项等你' : '')
      : '';
    await ctx.space.status.set('board', short, line);
  } catch (e) {
    // rate_limited or no status support: the board itself still shows everything.
  }
}

export async function toolRecord(args, ctx) {
  args = args || {};
  const event = str(args.event, 30);
  const role = str(args.role, 20);
  const who = str(args.who, 60);
  const title = str(args.task, 80);
  const detail = str(args.detail, 400);
  if (!title && !str(args.taskId, 80)) return { ok: false, error: 'task 或 taskId 至少给一个' };
  if (EVENTS.indexOf(event) < 0) return { ok: false, error: 'event 必须是 ' + EVENTS.join(' / ') };
  if (ROLES.indexOf(role) < 0) return { ok: false, error: 'role 必须是 ' + ROLES.join(' / ') };
  if (!who) return { ok: false, error: 'who 不能为空' };
  if (NEEDS_REASON.indexOf(event) >= 0 && !detail) {
    return { ok: false, error: event + ' 必须在 detail 里写明原因（例如拦截或报错的原话）' };
  }

  const loaded = await loadAll(ctx);
  if (!loaded.ok) return { ok: false, error: loaded.error };
  const all = loaded.all;

  const key = taskKey(args);
  const now = Date.now();
  let task = own(all, key) ? all[key] : null;
  if (!task) {
    task = {
      key, title: title || str(args.taskId, 80), taskId: str(args.taskId, 80),
      created: now, updated: now, maxRounds: DEFAULT_ROUNDS, rounds: 0, openIssues: 0,
      owner: null, verdict: null, current: null, participants: {}, events: [], phase: 'working'
    };
    all[key] = task;
  }

  const notes = [];
  const family0 = str(args.family, 40);
  const session0 = str(args.session, 120);

  // A verdict must come from the reviewer of the round now open; anything else is refused unwritten.
  if (event === 'review_issues' || event === 'review_passed') {
    const cur = task.current;
    if (!task.rounds || !cur || cur.round !== task.rounds) {
      return { ok: false, error: '现在没有进行中的复审轮次：先在派出复审会话后记 review_requested，再记它的结论。本条没有写入。' };
    }
    if (role !== 'reviewer') return { ok: false, error: '复审结论必须以复审人身份记录（role: "reviewer"）。本条没有写入。' };
    if (task.verdict && task.verdict.round === task.rounds) {
      return { ok: false, error: '第 ' + task.rounds + ' 轮已经有结论了；要再审请先开新一轮（review_requested）。本条没有写入。' };
    }
    if (low(cur.who) !== low(who) || (cur.session && session0 && cur.session !== session0)) {
      return { ok: false, error: '第 ' + task.rounds + ' 轮的复审人是 ' + cur.who + (cur.session ? '（' + cur.session + '）' : '') + '，不是这条结论的记录者：上一轮迟到的结论不算数。本条没有写入。' };
    }
  }
  if (args.maxRounds !== undefined) {
    const n = Math.floor(Number(args.maxRounds));
    if (event !== 'plan') {
      notes.push('maxRounds 只能在 plan 时设定，这次忽略。');
    } else if (task.rounds > 0) {
      notes.push('复审已经开始，轮数上限不能再改，这次忽略。');
    } else if (n >= 1) {
      task.maxRounds = Math.min(n, HARD_MAX_ROUNDS);
    }
  }

  const family = family0;
  const session = session0;

  // The owner is fixed by the first owner record; later owner records may fill in family/session.
  if (role === 'owner') {
    if (!task.owner) task.owner = { who, family, session };
    else if (low(task.owner.who) === low(who)) {
      if (family && !task.owner.family) task.owner.family = family;
      if (session && !task.owner.session) task.owner.session = session;
    }
  }

  const pk = partKey(who, role);
  const p = own(task.participants, pk) ? task.participants[pk] : { who, role, family: '', state: '', reason: '', session: '' };
  if (family) p.family = family;
  if (session) p.session = session;
  p.state = STATE_OF[event];
  p.reason = NEEDS_REASON.indexOf(event) >= 0 ? detail : '';
  p.at = now;
  task.participants[pk] = p;

  if (event === 'review_requested') {
    task.rounds += 1;
    task.verdict = null;
    task.current = { round: task.rounds, who, session: p.session || '' };
  }
  if (event === 'review_issues' || event === 'review_passed') {
    const why = notIndependent(task, p);
    const issues = event === 'review_passed' ? 0
      : (args.openIssues !== undefined ? Math.max(0, Math.floor(Number(args.openIssues) || 0)) : 1);
    task.verdict = {
      round: task.rounds, who, verdict: event === 'review_passed' ? 'passed' : 'issues',
      openIssues: issues, independent: !why, why
    };
    task.openIssues = issues;
  }
  if (event === 'fixed') task.openIssues = 0;

  task.events.push({ at: stamp(), event, who, role, detail });
  if (task.events.length > MAX_EVENTS) task.events = task.events.slice(-MAX_EVENTS);
  task.updated = now;
  task.phase = phaseOf(task);

  await saveAll(ctx, all);
  await refreshStatus(ctx, all);
  const out = { ok: true, ledger: view(task) };
  if (notes.length) out.notes = notes;
  return out;
}

export async function toolLedger(args, ctx) {
  args = args || {};
  const loaded = await loadAll(ctx);
  if (!loaded.ok) return { ok: false, error: loaded.error };
  const all = loaded.all;
  if (args.task || args.taskId) {
    const k = taskKey(args);
    return own(all, k) ? { ok: true, ledger: view(all[k]) } : { ok: false, error: '没有这项任务的记录：' + (args.taskId || args.task) };
  }
  const list = Object.keys(all).map(k => all[k]).sort((a, b) => b.updated - a.updated).slice(0, 10).map(view);
  return { ok: true, tasks: list };
}

// ---- for the board page ----

export async function board(args, ctx) {
  const loaded = await loadAll(ctx);
  if (!loaded.ok) throw new Error(loaded.error);
  const all = loaded.all;
  const list = Object.keys(all).map(k => all[k]).sort((a, b) => b.updated - a.updated).map(t => {
    const v = view(t);
    v.key = t.key;
    v.updated = t.updated;
    v.events = t.events.slice(-30);
    return v;
  });
  return { tasks: list };
}

export async function removeTask(args, ctx) {
  const loaded = await loadAll(ctx);
  if (!loaded.ok) throw new Error(loaded.error);
  const all = loaded.all;
  const k = str(args && args.key, 90);
  if (k && own(all, k)) delete all[k];
  await saveAll(ctx, all);
  await refreshStatus(ctx, all);
  return { ok: true };
}

export async function clearDelivered(args, ctx) {
  const loaded = await loadAll(ctx);
  if (!loaded.ok) throw new Error(loaded.error);
  const all = loaded.all;
  for (const k of Object.keys(all)) if (all[k].phase === 'delivered') delete all[k];
  await saveAll(ctx, all);
  await refreshStatus(ctx, all);
  return { ok: true };
}

// The board's way out of a damaged ledger: an explicit click by the person.
export async function resetLedger(args, ctx) {
  await ctx.space.storage.set(STORE_KEY, {});
  await refreshStatus(ctx, {});
  return { ok: true };
}
