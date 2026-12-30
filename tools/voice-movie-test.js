// «Включи … с 25 минуты», «перемотай на 25-ю минуту», «добавь это в посмотреть позже»: node tools/voice-movie-test.js
// Функции берутся прямо из server.js, телевизор, источники и HA — заглушки.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '../ha-addon/epg_builder/server.js'), 'utf8').replace(/\r\n/g, '\n');
const fn = name => {
    const m = src.match(new RegExp('\\n(?:async )?function ' + name + '\\([\\s\\S]*?\\n}\\n'));
    assert(m, 'нет функции ' + name);
    return m[0];
};
const consts = src.match(/const (PLAYER|VOLUME)_COMMANDS = \[[\s\S]*?\];/g).join('\n') + '\n' + src.match(/const (THIS_MOVIE|isThisMovie|favName|FAV_CLOSE|FAV_SURE|FAV_OPTIONS) = .*/g).join('\n');
let sent = [], commands = [], added = [], later = [];
const tv = { tv_id: 'a', name: 'Зал', ip: 'a' };
const item = { id: 'portal:1', fid: 1, title: 'Матрица', year: 1999, kind: 'movie', src: 'portal' };
const ctx = {
    tvs: { a: tv }, tvOnline: { a: true }, tvState: { a: {} }, requestSeq: 0, VOICE_RESULTS: 3, console, log: () => {},
    tr: (key, p) => key + (p && p.n != null ? ' ' + p.n : ''), I18n: { has: () => false }, tvError: f => ({ ok: false, error: f.error }),
    cardReply: (msg, topic, obj) => obj, resolveTv: async () => ({ tv }), ensurePlayer: async () => ({ ok: true }),
    vod: { MIN_SCORE: 0.55, searchAll: async () => ({ best: item, results: [item] }), details: async () => item },
    waitFor: async () => ({ ok: true, title: 'Матрица' }), mqttPublish: (topic, m) => sent.push(m),
    tvCommand: async (t, command, value) => { commands.push([command, value]); return { ok: true }; },
    ChannelMatch: require('../js/channel-match.js'), parseQuery: require('../ha-addon/epg_builder/vod.js').parseQuery,
    watchlist: { list: () => later, findByFound: id => later.find(i => i.found && i.found.id === id) || null,
        remove: key => { const i = later.find(x => x.key === key); later = later.filter(x => x !== i); return i || null; }, add: async text => { added.push(text); return { ok: true, item: { title: text } }; } }, syncFavoritePosterPins: () => {}, sourceName: x => x
};
vm.createContext(ctx);
vm.runInContext(consts + ['handleRequest', 'playedQuality', 'requestCommand', 'playingMovie', 'requestWatchlistAdd', 'watchPublic', 'findInWatchlist', 'requestWatchlistRemove'].map(fn).join(''), ctx);

let n = 0;
const ok = (cond, what) => { assert(cond, what); n++; };
const play = async extra => { sent = []; const r = await ctx.handleRequest(Object.assign({ action: 'vod_play', query: 'матрица' }, extra)); return { r, m: sent[0] }; };
const seek = async value => { commands = []; await ctx.requestCommand({ command: 'seek_to', value }); return commands[0][1]; };
(async () => {
    let x = await play({ minute: 25 });
    ok(x.r.ok && x.m.position === 1500 && /vodFromMinute 25$/.test(x.r.message), 'с 25 минуты');
    x = await play({ minute: '80.5' });
    ok(x.m.position === 4830, 'минуты с половиной, строкой');
    for (const minute of ['', undefined, 0, 'abc']) {
        x = await play({ minute });
        ok(x.r.ok && x.m.position === undefined && !/vodFromMinute/.test(x.r.message), 'без минуты — как раньше: ' + minute);
    }

    ok(await seek(1500) === 1500, 'фильм: секунды от начала');
    ctx.tvState.a = { archive: true, programme_start: 1766000000 };
    ok(await seek(1500) === 1766001500, 'архив: от начала передачи');
    ok(await seek(1766000300) === 1766000300, 'архив: unix-время не трогаем');

    ctx.tvState.a = { channel: 'ICTV' };
    let r = await ctx.requestWatchlistAdd({ text: '', by: 'voice' });
    ok(r.error === 'no_movie' && !added.length, 'идёт канал — фильма нет');
    ctx.tvState.a = { vod_title: 'S1E2', vod_id: 'portal:7', vod_fav: { id: 'portal:7', title: 'Тьма', year: 2017 } };
    r = await ctx.requestWatchlistAdd({ text: '', by: 'voice' });
    ok(r.ok && added[0] === 'Тьма (2017)', 'идущий сериал — сам сериал');
    r = await ctx.requestWatchlistAdd({ text: 'Дюна 2021', by: 'voice' });
    ok(added[1] === 'Дюна 2021', 'по названию');
    for (const text of ['это', 'Этот фильм', '«это»', 'this movie']) {
        added = [];
        await ctx.requestWatchlistAdd({ text, by: 'voice' });
        ok(added[0] === 'Тьма (2017)', 'не название: ' + text);
    }
    added = [];
    await ctx.requestWatchlistAdd({ text: 'Это мы', by: 'voice' });
    ok(added[0] === 'Это мы', 'название, которое начинается с «это»');
    added = [];
    await ctx.requestWatchlistAdd({ text: '' });
    ok(added[0] === '', 'пустое с телефона не подменяется идущим фильмом');

    // «убери … из посмотреть позже»
    const del = async (query, extra) => {
        later = [['Дюна', 2021], ['Дюна: Часть вторая', 2024], ['Солярис', 1972], ['Солярис', 2002], ['Нормал', 2025], ['Тьма', 2017, 'portal:7']]
            .map(([title, year, id]) => ({ key: title + year, title, year, found: id ? { id } : null }));
        const all = later;
        const r = await ctx.requestWatchlistRemove(Object.assign({ query, by: 'voice' }, extra));
        return { r, gone: all.filter(i => !later.includes(i)).map(i => i.key).join() };
    };
    for (const [q, key] of [['Нормал', 'Нормал2025'], ['Нормал 2025', 'Нормал2025'], ['дюна', 'Дюна2021'], ['Дюна часть вторая', 'Дюна: Часть вторая2024'], ['Солярис 1972', 'Солярис1972'], ['это', 'Тьма2017'], ['', 'Тьма2017']]) {
        x = await del(q);
        ok(x.r.ok && x.gone === key, 'убрать «' + q + '»: ' + x.gone + ' ' + JSON.stringify(x.r));
    }
    x = await del('Солярис');
    ok(x.r.error === 'ambiguous' && x.r.options.length === 2 && !x.gone, 'два одноимённых — вопрос');
    x = await del('Интерстеллар');
    ok(x.r.error === 'not_found' && !x.gone, 'нет в списке');
    x = await del('', { by: undefined });
    ok(x.r.error === 'not_found' && !x.gone, 'с телевизора без ключа идущий фильм не убирается');
    x = await del('', { by: undefined, key: 'Нормал2025' });
    ok(x.r.ok && x.gone === 'Нормал2025' && x.r.items.length === 5, 'с телевизора по ключу');
    ctx.tvState.a = { channel: 'ICTV' };
    x = await del('это');
    ok(x.r.error === 'no_movie' && !x.gone, 'фильм не идёт');
    console.log('OK', n, 'проверок');
})().catch(e => { console.error(e); process.exit(1); });
