// «Выключи телевизор», когда плеер не запущен (YouTube, HDMI): node tools/tv-power-test.js
// Функции берутся прямо из server.js, сеть и HA — заглушки.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '../ha-addon/epg_builder/server.js'), 'utf8').replace(/\r\n/g, '\n');
const fn = name => {
    const m = src.match(new RegExp('\\n(?:async )?function ' + name + '\\([\\s\\S]*?\\n}\\n'));
    assert(m, 'нет функции ' + name);
    return m[0];
};
const list = src.match(/const (PLAYER|VOLUME)_COMMANDS = \[[\s\S]*?\];/g).join('\n');
const power = {}, calls = [];
const ctx = {
    tvs: {}, tvOnline: {}, tvState: {}, mqttClient: null, calls, console,
    tvPowerState: async host => power[host], tvTarget: id => ({ host: id }), tvAreas: async () => ({ a: 'Зал', b: 'Спальня' }),
    wordsMatch: (q, n) => (n || '').toLowerCase().includes(q.toLowerCase()) ? 1 : 0,
    haService: async (d, s, x) => { calls.push(d + '.' + s + ' ' + x.entity_id); },
    powerBusy: new Set(), powerOffAt: {}, sleep: async () => {}, setTimeout: () => 0, Date,
    setAddonSleep: (t, n) => calls.push('sleep ' + t.tv_id + ' ' + n),
    tr: key => key, I18n: { has: () => false }, tvError: f => ({ ok: false, error: f.error }), log: () => {}
};
vm.createContext(ctx);
vm.runInContext(list + ['tvPowerOn', 'tvIsOn', 'resolveTv', 'tvStatus', 'requestStatus', 'tvPowerOff', 'requestSleep', 'requestCommand'].map(fn).join(''), ctx);
for (const [id, name] of [['a', 'Телевизор зал'], ['b', 'Телевизор спальня']]) ctx.tvs[id] = { tv_id: id, name, ip: id, media_player: 'media_player.' + id };

let n = 0;
const ok = (cond, what) => { assert(cond, what); n++; };
const cmd = (command, tv, value) => { calls.length = 0; return ctx.requestCommand({ command, tv, value }); };
(async () => {
    // спальня: YouTube, плеер не запущен; зал выключен
    Object.assign(power, { a: 'standby', b: 'on' });
    let r = await ctx.requestStatus({ tv: 'спальня' });
    ok(r.tvs[0].tv_on === true && r.message === 'assist.playerOffTvOn', 'статус: TV включён без плеера');
    r = await ctx.requestStatus({});
    ok(r.tvs.length === 1 && r.tvs[0].tv_id === 'b', 'статус без комнаты: только включённый TV');
    r = await cmd('power_off', 'спальня');
    ok(r.ok && !r.already_off && calls.includes('media_player.turn_off media_player.b'), 'выключить по комнате');
    r = await cmd('power_off');
    ok(r.ok && r.tv_id === 'b' && calls.includes('media_player.turn_off media_player.b'), 'выключить без комнаты');
    r = await cmd('sleep', '', 30);
    ok(r.ok && r.tv_id === 'b' && calls.includes('sleep b 30'), 'таймер сна без комнаты');
    // выключенный TV не трогаем: KEY_POWER его включил бы
    r = await cmd('power_off', 'зал');
    ok(r.ok && r.already_off && !calls.some(c => c.includes('turn_off')), 'уже выключен — кнопку не жмём');
    // включены оба, плеера нет нигде — спросить
    power.a = 'on';
    r = await cmd('power_off');
    ok(!r.ok && r.error === 'ambiguous_tv' && !calls.length, 'два включённых — вопрос');
    // оба выключены
    Object.assign(power, { a: null, b: 'standby' });
    r = await cmd('power_off');
    ok(r.error === 'no_tv_on', 'все выключены');
    ok((await ctx.requestStatus({})).message === 'assist.playerOffAll', 'статус: все выключены');
    // TV с пультом: выключаем KEY_POWER через remote (после turn_off HA 15 с глотает кнопки), The Frame — turn_off
    Object.assign(power, { a: 'on', b: 'standby' });
    ctx.tvTarget = id => ({ host: id, player: 'media_player.' + id, remote: 'remote.' + id });
    r = await cmd('power_off', 'зал');
    ok(r.ok && calls.includes('remote.send_command remote.a') && !calls.some(c => c.includes('turn_off')), 'выключить через remote');
    // PowerState ещё «on» после выключения — включение ждёт standby и жмёт KEY_POWER, а не отвечает «уже включён»
    let t = 0;
    const seq = list => { t = 0; ctx.tvPowerState = async () => list[Math.min(t++, list.length - 1)]; };
    seq(['on', 'on', 'standby', 'standby', 'on']); calls.length = 0;
    r = await ctx.tvPowerOn(ctx.tvTarget('a'));
    ok(r.ok && calls.filter(c => c === 'remote.send_command remote.a').length === 1, 'включить сразу после выключения');
    // пропал из сети: Wake-on-LAN, ожил — сразу одно нажатие KEY_POWER
    ctx.powerOffAt.a = 0; seq([null, null, 'standby', 'standby', 'on']); calls.length = 0;
    r = await ctx.tvPowerOn(ctx.tvTarget('a'));
    ok(r.ok && calls.join() === 'media_player.turn_on media_player.a,remote.send_command remote.a', 'разбудить по сети: ' + calls);
    ctx.tvPowerState = async host => power[host]; ctx.tvs.a.model = 'QE55LS03DAUXXN';
    r = await cmd('power_off', 'зал');
    ok(r.ok && calls.includes('media_player.turn_off media_player.a'), 'The Frame — turn_off');
    console.log(`tv-power: ${n} ok`);
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
