// Каталог TMDB для главного меню (tmdb.js: list, card, languages) и поиск фильма каталога у источников (vod.find) —
// на заглушках сети и источников. node tools/tmdb-test.js
const path = require('path');
const os = require('os');
const { createTmdb } = require('../ha-addon/epg_builder/tmdb.js');
const { createVod } = require('../ha-addon/epg_builder/vod.js');

let ok = 0, bad = 0;
const check = (c, m) => { c ? ok++ : (bad++, console.log('FAIL', m)); };

const calls = [];
let broken = false;
const REPLIES = {
    '/movie/now_playing': q => ({
        total_pages: 289,
        results: [
            { id: 1, title: q.language === 'ru-RU' ? 'Рокки — это я' : 'I Play Rocky', original_title: 'I Play Rocky', original_language: 'en', release_date: '2026-11-13', vote_average: 7.26, vote_count: 50, poster_path: '/a.jpg' },
            { id: 2, title: q.language === 'en-US' ? 'Thai Story' : 'ไทย', original_title: 'ไทย', original_language: 'th', release_date: '2026-10-01', vote_average: 9, vote_count: 3, poster_path: '/b.jpg' },
            { id: 3, title: 'Без постера', original_title: 'X', original_language: 'en', poster_path: null }
        ]
    }),
    '/tv/popular': () => ({
        total_pages: 9000,
        results: [
            { id: 10, name: 'Дюна: Пророчество', original_name: 'Dune: Prophecy', original_language: 'en', first_air_date: '2024-11-17', genre_ids: [18], poster_path: '/c.jpg', vote_average: 7, vote_count: 100 },
            { id: 11, name: 'Вечернее шоу', original_name: 'Late Show', original_language: 'en', genre_ids: [10767], poster_path: '/d.jpg' }
        ]
    }),
    '/movie/1': () => ({
        id: 1, title: 'Рокки — это я', original_title: 'I Play Rocky', original_language: 'en', release_date: '2026-11-13', runtime: 118,
        vote_average: 7.26, vote_count: 50, overview: '', poster_path: '/a.jpg', genres: [{ name: 'драма' }],
        credits: { cast: [{ name: 'Энтони', character: 'Sylvester', profile_path: '/p.jpg' }, { name: 'Без фото', character: '' }],
            crew: [{ job: 'Director', name: 'Питер Фаррелли' }, { job: 'Writer', name: 'Кто-то' }] },
        translations: { translations: [{ iso_639_1: 'en', iso_3166_1: 'US', data: { title: 'I Play Rocky', overview: 'English text' } },
            { iso_639_1: 'uk', iso_3166_1: 'UA', data: { title: 'Я — Роккі', overview: '' } }] }
    }),
    '/tv/10': () => ({
        id: 10, name: 'Дюна: Пророчество', original_name: 'Dune: Prophecy', original_language: 'en', first_air_date: '2024-11-17',
        number_of_seasons: 2, created_by: [{ name: 'Автор' }], overview: 'Песок', poster_path: '/c.jpg',
        aggregate_credits: { cast: [{ name: 'Эмили', roles: [{ character: 'Valya' }], profile_path: null }] }, translations: { translations: [] }
    }),
    '/configuration/primary_translations': () => ['de-AT', 'de-DE', 'uk-UA'],
    '/configuration/languages': () => [{ iso_639_1: 'de', name: 'Deutsch' }, { iso_639_1: 'uk', name: '', english_name: 'Ukrainian' }]
};
global.fetch = async u => {
    const url = new URL(u);
    const p = url.pathname.replace('/3', '');
    calls.push(p + '?' + (url.searchParams.get('language') || '') + '&' + (url.searchParams.get('page') || ''));
    if (broken || !REPLIES[p]) return { ok: false, status: 500 };
    return { ok: true, json: async () => REPLIES[p](Object.fromEntries(url.searchParams)) };
};

const create = (lang, key) => createTmdb({
    getKey: () => key, getLang: () => lang, file: path.join(os.tmpdir(), 'tmdb-test-' + process.pid + '.json'), log: () => { }
});

/** Источник-заглушка: поиск подстрокой, как у настоящих. */
function source(items, extra = {}) {
    const asked = [];
    return {
        asked,
        sourceType: extra.type,
        root: async () => ({}),
        searchRequest: async (root, text) => text,
        page: async text => {
            asked.push(text);
            if (extra.fail) throw new Error('timeout');
            return { items: items.filter(i => i.title.toLowerCase().includes(text.toLowerCase())) };
        },
        itemById: async fid => items.find(i => String(i.fid) === String(fid)),
        details: async i => ({ item: i.soon ? i : Object.assign({ url: 'u' }, i), episodes: [], streams: i.streams || [] })
    };
}
function vodWith(sources) {
    return createVod({
        getSourceUrls: () => Object.keys(sources).map(t => t + '::http://x'),
        clientFor: (url, type) => sources[type], wwwDir: os.tmpdir(), log: () => { }
    });
}

(async () => {
    const t = create('ru', 'k');
    check(!create('ru', '').enabled() && t.enabled(), 'без ключа выключен');

    // ленты
    let l = await t.list({ kind: 'movie', page: 1 });
    check(l.pages === 289 && l.items.length === 2, 'страницы, без постера не показывается');
    check(l.items[0].title === 'Рокки — это я' && l.items[0].rating === 7.3 && l.items[0].year === 2026, 'язык аддона, рейтинг, год');
    check(l.items[1].title === 'Thai Story' && l.items[1].rating === null, 'нечитаемое название — английское; 3 голоса — не рейтинг');
    const before = calls.length;
    await Promise.all([t.list({ kind: 'movie', page: 1 }), t.list({ kind: 'movie', page: 1, language: 'ru' })]);
    check(calls.length === before, 'повтор — из памяти');
    await t.list({ kind: 'movie', page: 2, language: 'de-AT' });
    check(calls.some(c => c === '/movie/now_playing?de-AT&2'), 'свой язык и страница');
    await t.list({ kind: 'movie', page: 1, language: '../x' });
    check(calls.length === before + 2, 'мусор вместо языка — язык аддона');
    l = await t.list({ kind: 'series', page: 1 });
    check(l.items.length === 1 && l.items[0].kind === 'series' && l.pages === 500, 'сериалы без шоу; не больше 500 страниц');

    // сбой не запоминается
    broken = true;
    check(await t.list({ kind: 'movie', page: 3 }).then(() => false, () => true), 'сбой — ошибка');
    broken = false;
    check((await t.list({ kind: 'movie', page: 3 })).items.length === 2, 'после сбоя — снова запрос');

    // карточка
    let c = await t.card({ kind: 'movie', id: 1, language: 'ru' });
    check(c.directors.join() === 'Питер Фаррелли' && c.runtime === 118 && c.genres[0] === 'драма', 'режиссёр, длительность, жанр');
    check(c.cast.length === 2 && c.cast[0].role === 'Sylvester' && /w185\/p\.jpg$/.test(c.cast[0].photo) && c.cast[1].photo === null, 'актёры');
    check(c.overview === 'English text', 'нет описания — английское');
    check(c.names.join('|') === 'Рокки — это я|I Play Rocky', 'названия для поиска без повторов');
    c = await create('uk', 'k').card({ kind: 'movie', id: 1, language: 'ru' });
    check(c.names[1] === 'Я — Роккі', 'название на языке аддона тоже ищется');
    c = await t.card({ kind: 'series', id: 10 });
    check(c.seasons === 2 && c.directors[0] === 'Автор' && c.cast[0].role === 'Valya', 'сериал');
    check((await t.languages()).map(x => x.name).join('|') === 'Deutsch (AT)|Deutsch (DE)|Ukrainian', 'языки');

    // поиск у источников
    const a = source([
        { fid: 90, title: 'Анонс', year: 2027, soon: true },
        { fid: 1, title: 'Рокки: это я', year: 2026, streams: [{ id: 5, name: 'Дубляж', variants: { 1080: 'u', 720: 'u' } }, { id: 6, name: 'Оригинал', variants: { 2160: 'u' } }] },
        { fid: 2, title: 'Рокки: это я [HDR]', year: 2026, uhd: true, hdr: true },
        { fid: 3, title: 'Рокки', year: 1976 },
        { fid: 4, title: 'Дюна: Пророчество. Сезон 2', year: 2026, type: 'multistream' },
        { fid: 5, title: 'Дюна: Пророчество. Сезон 1', year: 2024, type: 'multistream' },
        { fid: 6, title: 'Дюна', year: 1984 }, { fid: 7, title: 'Дюна', year: 2021 }, { fid: 8, title: 'Дюна / Dune', year: null },
        { fid: 9, title: '1917', year: 2019 }, { fid: 10, title: 'Аватар 2', year: null }
    ], { type: 'aa' });
    const b = source([{ fid: 'x', title: 'I Play Rocky', year: 2026 }], { type: 'bb' });
    const vod = vodWith({ aa: a, bb: b, cc: source([], { type: 'cc', fail: true }) });
    const names = ['Рокки — это я', 'I Play Rocky'];
    let r = await vod.find({ names, year: 2026, kind: 'movie', src: 'aa' });
    check(r.src === 'aa' && r.matches.map(m => m.id).join() === 'aa:1,aa:2', 'другие знаки в названии, обе версии, без старого «Рокки»: ' + JSON.stringify(r.matches.map(m => m.id)));
    check(r.matches[0].streams.length === 2 && r.matches[0].streams[1].height === 2160 && r.matches[0].height === 2160, 'озвучки и качество');
    check(r.matches[1].quality === '4K HDR' && r.matches[1].height === 2160, '4K HDR отдельной записью');
    r = await vod.find({ names, year: 2026, kind: 'movie', src: 'bb' });
    check(r.matches[0].id === 'bb:x', 'по названию оригинала');
    r = await vod.find({ names: ['Дюна'], year: 2021, kind: 'movie', src: 'aa' });
    check(r.matches.map(m => m.id).join() === 'aa:7,aa:8', 'ремейк отсеян, запись без года — по точному имени');
    r = await vod.find({ names: ['Дюна: Пророчество'], year: 2024, kind: 'series', src: 'aa' });
    check(r.matches.map(m => m.season).join() === '1,2' && r.matches[0].kind === 'series', 'сезоны по порядку');
    r = await vod.find({ names: ['1917'], year: 2019, kind: 'movie', src: 'aa' });
    check(r.matches.length === 1, 'число в названии — не год');
    r = await vod.find({ names: ['Аватар'], year: 2009, kind: 'movie', src: 'aa' });
    check(r.matches.length === 0, 'похожее без года — не то');
    r = await vod.find({ names: ['Анонс'], year: 2027, kind: 'movie', src: 'aa' });
    check(r.matches.length === 0 && r.soon === true, 'страница есть, видео ещё нет — soon');
    check(!(await vod.hasVideo('aa:90')) && await vod.hasVideo('aa:1') && await vod.hasVideo('cc:1'), 'hasVideo: анонс — нет, фильм — да, источник молчит — да');
    r = await vod.find({ names: ['Нет такого'], year: 2027, kind: 'movie', src: 'aa' });
    check(!r.matches.length && !r.soon, 'нет совсем — без soon');
    check(await vod.find({ names, year: 2026, kind: 'movie', src: 'cc' }).then(() => false, () => true), 'источник не ответил — ошибка, а не «нет»');

    console.log(`${ok} ok, ${bad} fail`);
    process.exit(bad ? 1 : 0);
})();
