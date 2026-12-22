// Preview-only stand-in for Mira's `space` SDK, with sample ledger data (dev/ is not part of the plugin's runtime).
(function () {
  var sample = {
    tasks: [
      { key: 'a', task: 'Ozon 利润计算器', taskId: 'T-42', phase: 'fixing', phaseZh: '退回修改中', reviewRound: 1, maxRounds: 2, openIssues: 3,
        participants: [
          { who: 'Codex · gpt-6.1', role: 'owner', family: 'OpenAI', state: '已按问题修改' },
          { who: 'Antigravity', role: 'helper', family: 'Google', state: '未启动', reason: '委派权限拦截：不在可派给的助手里' },
          { who: 'Claude Code · opus', role: 'reviewer', family: 'Anthropic', state: '提出问题', session: 'claude:7f3a…' }
        ],
        warnings: ['Antigravity 未启动（委派权限拦截：不在可派给的助手里）：报告里要写明，不能算作参与。'],
        next: '按问题清单逐条修改（记 fixed），再开一个新的同家族复审会话核对（review_requested）。',
        events: [
          { at: '2026-12-19 03:40', who: 'Codex · gpt-6.1', role: 'owner', event: 'plan', detail: '验收：汇率可改、运费按重量、俄语界面' },
          { at: '2026-12-19 03:41', who: 'Antigravity', role: 'helper', event: 'not_started', detail: '委派权限拦截' },
          { at: '2026-12-19 03:58', who: 'Codex · gpt-6.1', role: 'owner', event: 'self_test', detail: '单测 12/12' },
          { at: '2026-12-19 04:02', who: 'Claude Code · opus', role: 'reviewer', event: 'review_issues', detail: '1. 汇率 2. 运费 3. 俄语' }
        ] },
      { key: 'b', task: '报价单在线填写页', phase: 'in_review', phaseZh: '复审中', reviewRound: 1, maxRounds: 2, openIssues: 0,
        participants: [
          { who: 'Claude Code · opus', role: 'owner', family: 'Anthropic', state: '已自测' },
          { who: 'Codex · gpt-6.1', role: 'reviewer', family: 'OpenAI', state: '复审中', session: 'codex:c969…' }
        ], warnings: [], next: '等复审人的结论；不要把自测当复审结论。', events: [] },
      { key: 'c', task: '周报自动汇总', phase: 'delivered', phaseZh: '已交付', reviewRound: 2, maxRounds: 2, openIssues: 0,
        participants: [
          { who: 'Claude Code · opus', role: 'owner', family: 'Anthropic', state: '已交付' },
          { who: 'Codex · gpt-6.1', role: 'reviewer', family: 'OpenAI', state: '复审通过' }
        ], warnings: [], next: '', events: [] }
    ]
  };
  var liveSessions = { sessions: [
    { key: 'claude:7f3a…', title: 'Ozon 复审 r1', agent: 'claude', status: 'idle', folder: 'ozon', updatedAt: 0 },
    { key: 'codex:c969…', title: '复审 r1：报价单', agent: 'codex', status: 'running', folder: 'sales-docs', updatedAt: 0 },
    { key: 'claude:aa01', title: '报价单在线填写页', agent: 'claude', status: 'running', folder: 'sales-docs', updatedAt: 0 },
    { key: 'claude:aa02', title: '报价单（重复开的）', agent: 'claude', status: 'waiting', folder: 'sales-docs', updatedAt: 0 }
  ] };
  window.space = {
    session: {
      bound: function () { return true; },
      info: function () { return Promise.resolve({ title: '报价单在线填写页', agent: 'claude', folder: 'sales-docs' }); },
      send: function () { return Promise.resolve({}); }
    },
    sessions: {
      // Like Mira 0.0.914: limit must be an integer 1–100.
      list: function (o) {
        var n = o && o.limit;
        if (n != null && !(n >= 1 && n <= 100 && n % 1 === 0)) return Promise.reject({ code: 'invalid', message: 'limit must be an integer 1–100' });
        return Promise.resolve(liveSessions);
      },
      watch: function (cb) { return function () {}; }
    },
    storage: { watch: function () { return function () {}; } },
    fn: function () { return Promise.resolve(sample); },
    ui: { toast: function () {}, fillComposer: function () { return Promise.resolve(); } }
  };
})();
