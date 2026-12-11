// 시험 실행
//   node tests/run-all.js                 전체(동시에 3개씩)
//   node tests/run-all.js reads vote      이름이 이것으로 시작하는 시험만
//   node tests/run-all.js --changed       main과 비교해 바뀐 파일에 해당하는 시험만(아래 MAP). 공통 파일이 바뀌면 CORE 묶음
//   -j 2                                  동시에 돌릴 개수(기본 3, 1이면 하나씩)
// 각 시험의 ✓/✗ 개수를 모아 보여 준다. 실패한 시험은 끝에 혼자 한 번 더 돌린다(동시 실행 부하로 가끔 늦는 시험 구분)
const { spawn, execSync } = require('child_process'); const path = require('path');
const ALL = ['worker_live.mjs', 'worker_report.mjs', 'worker_upd.mjs', 'write_fuse.js', 'error_report.js', 'chat_posts_limit.js', 'chat_pc_open.js', 'chat_keyboard.js', 'reads.js', 'reads_sync.js', 'swap_and_edit.js', 'replay_flip.js', 'me_account.js', 'scores_presence.js', 'board_select.js', 'today_fav.js', 'today_pick.js', 'today_gw.js', 'finder.js', 'champ_search.js', 'stats_pairs.js', 'swipe.js', 'xmas_chat.js', 'nav_detail.js', 'perf_motion.js', 'polish.js', 'kakao_share.js', 'recruit.js', 'recap_year.js', 'calib.js', 'key_rotate.js', 'board_hide.js', 'maint.js', 'guild.js', 'gshop.js', 'guild_more.js', 'home_more.js', 'home.js', 'perf_rest.js', 'season.js', 'auction_flow.js', 'auction_more.js', 'auction_time.js', 'auction_view.js', 'auction_blind.js', 'auction_sect.js', 'kick_perm.js', 'board_more.js', 'board_talk.js', 'vote.js', 'draw_look.js', 'highlights.js', 'auction_clock.js', 'multi_device.js', 'xmas_event.js', 'login.js', 'market.js', 'worker_stock.mjs', 'system_links.js', 'quality.js', 'doze.js'];
// 바뀐 파일 → 돌릴 시험(이름 앞부분). 여기 없는 js/css는 CORE 묶음, tests/ 파일은 그 시험 자체
const CORE = ['reads', 'write_fuse', 'nav_detail', 'polish', 'home', 'perf_motion', 'swipe', 'login', 'today_pick', 'draw_look'];
const MAP = {
  'js/store.js': [...CORE, 'reads_sync', 'multi_device', 'doze'], 'js/app.js': [...CORE, 'doze', 'recruit', 'season', 'recap_year'], 'js/home.js': ['home', 'perf_motion', 'swipe'],
  'js/auction.js': ['auction', 'highlights'], 'css/p-auction.css': ['auction'],
  'js/board.js': ['board_', 'draw_look', 'auction_view', 'market', 'quality'], 'js/dice.js': ['today_', 'board_select'], 'js/today.js': ['today_', 'board_', 'draw_look', 'polish'], 'css/p-today.css': ['today_', 'board_', 'draw_look'],
  'js/talk.js': ['chat_posts_limit', 'swap_and_edit', 'draw_look', 'multi_device'], 'js/vote.js': ['vote'],
  'js/gacha.js': ['xmas_event', 'nav_detail', 'login', 'system_links'], 'css/p-gacha.css': ['xmas_event'],
  'js/players.js': ['nav_detail', 'gshop'], 'css/p-players.css': ['nav_detail'],
  'js/login.js': ['login', 'multi_device', 'me_account'], 'js/me.js': ['me_account', 'login'], 'css/p-me.css': ['me_account'],
  'js/social.js': ['chat_', 'login', 'write_fuse', 'multi_device', 'perf_rest', 'xmas_chat', 'kakao_share'],
  'js/kakao.js': ['kakao_share'], 'js/recruit.js': ['recruit', 'kakao_share'],
  'js/admin.js': ['maint', 'key_rotate', 'kick_perm', 'calib', 'error_report', 'system_links'], 'css/p-admin.css': ['maint', 'key_rotate', 'kick_perm'],
  'js/hook.js': ['worker_', 'error_report'], 'worker/worker.js': ['worker_'],
  'js/replay.js': ['replay_flip'], 'css/p-replay.css': ['replay_flip'], 'js/scores.js': ['scores_presence', 'highlights'], 'css/p-scores.css': ['scores_presence'],
  'js/maker.js': ['polish'], 'css/p-maker.css': ['polish'], 'js/recap.js': ['recap_year'], 'css/p-recap.css': ['recap_year'],
  'js/finder.js': ['finder', 'champ_search'], 'js/stats.js': ['stats_pairs', 'calib', 'season', 'today_pick', 'error_report'], 'js/season.js': ['season', 'xmas_chat', 'perf_rest'],
  'js/guild.js': ['guild', 'gshop', 'auction_sect', 'quality'], 'js/guildart.js': ['guild'], 'js/gchat.js': ['guild'], 'js/guildx.js': ['guild_more'], 'js/guildq.js': ['guild_more'], 'js/gmap.js': ['guild_more'], 'css/guild.css': ['guild', 'gshop'],
  'js/market.js': ['market', 'system_links', 'quality'], 'js/coin.js': ['market', 'system_links', 'quality'], 'js/mkadmin.js': ['market'], 'js/mkpop.js': ['market'], 'js/mknote.js': ['market', 'quality'], 'css/p-market.css': ['market', 'system_links'],
  'js/xmas.js': ['xmas_', 'perf_rest'], 'js/xevent.js': ['xmas_event', 'system_links'], 'css/p-xevent.css': ['xmas_event'], 'css/season.css': ['xmas_', 'perf_rest'], 'js/newyear.js': ['season'],
};
const args = process.argv.slice(2); let J = 3, changed = false; const names = [];
for (let i = 0; i < args.length; i++) { if (args[i] === '-j') J = Math.max(1, +args[++i] || 1); else if (args[i] === '--changed') changed = true; else names.push(args[i]); }
if (changed) {
  const sh = (c) => { try { return execSync(c, { encoding: 'utf8', cwd: path.join(__dirname, '..') }); } catch { return ''; } };
  const files = [...new Set((sh('git diff --name-only origin/main...HEAD') + sh('git diff --name-only HEAD') + sh('git ls-files --others --exclude-standard')).split('\n').filter(Boolean))];
  const want = new Set();
  for (const f of files) {
    if (f.startsWith('tests/')) { const b = path.basename(f); if (ALL.includes(b)) want.add(b.replace(/\.m?js$/, '')); else if (/harness|backend|seed|fake-sdk/.test(b)) CORE.forEach((x) => want.add(x)); continue; }
    if (MAP[f]) MAP[f].forEach((x) => want.add(x));
    else if (/^(js|css)\/|^index\.html$/.test(f)) CORE.forEach((x) => want.add(x));
  }
  console.log(`바뀐 파일 ${files.length}개 → 시험 이름: ${[...want].join(' ') || '(없음)'}`);
  names.push(...want); if (!names.length) { console.log('돌릴 시험 없음'); process.exit(0); }
}
const list = names.length ? ALL.filter((f) => names.some((p) => f.startsWith(p))) : ALL;
const runOnce = (f) => new Promise((res) => { const t0 = Date.now(); let out = '';
  const c = spawn(process.execPath, [path.join(__dirname, f)]); const kill = setTimeout(() => c.kill('SIGKILL'), 6 * 60e3);
  c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; });
  c.on('close', (code) => { clearTimeout(kill); const pass = (out.match(/✓/g) || []).length, fail = (out.match(/✗/g) || []).length; res({ out, pass, fail, crash: code !== 0 && !fail, sec: Math.round((Date.now() - t0) / 1000) }); }); });
const line = (f, x, note = '') => { const ng = x.fail || x.crash; console.log(`${ng ? '✗' : '✓'} ${f.padEnd(22)} 통과 ${x.pass} · 실패 ${x.fail}${x.crash ? ' · 중간에 멈춤' : ''} · ${x.sec}초${note}`);
  if (ng) console.log(x.out.split('\n').filter((l) => /✗|Error|진단|다시/.test(l)).slice(0, 6).map((l) => '    ' + l.trim()).join('\n')); };
(async () => {
  const t0 = Date.now(), q = [...list], retry = []; let bad = 0;
  console.log(`시험 ${list.length}개 · 동시에 ${Math.min(J, list.length)}개`);
  await Promise.all(Array.from({ length: Math.min(J, list.length) }, async () => { for (let f; (f = q.shift());) { const x = await runOnce(f); if (x.fail || x.crash) retry.push([f, x]); else line(f, x); } }));
  for (const [f, first] of retry) { const x = await runOnce(f); if (x.fail || x.crash) { bad++; line(f, x, ' · 두 번 모두 실패'); } else line(f, x, ` · 처음엔 실패(${first.fail || '멈춤'}), 혼자 다시 돌려 통과`); }
  console.log(`\n${bad ? `실패한 시험 ${bad}개` : '모두 통과'} · 전체 ${Math.round((Date.now() - t0) / 1000)}초`);
  process.exitCode = bad ? 1 : 0;
})();
