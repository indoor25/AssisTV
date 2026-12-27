/**
 * Рейтинги, жанры и описания фильмов с TMDB (themoviedb.org) — в API видеопортала их нет
 * (у портала рейтинга нет). Рядом работает kinopoisk.js — русская оценка и рецензии; TMDB остаётся
 * ради мирового каталога, который Кинопоиск знает хуже. Отзывы TMDB не берём: их единицы и
 * по-английски, рецензии читаем с Кинопоиска.
 *
 * Ключ — опция аддона `tmdb_key` (в настройках TMDB это «API Key (v3 auth)», 32 символа, не v4-токен).
 * Ключа нет — модуль молча выключен, карточка фильма выглядит как раньше. Любая ошибка сети или разбора
 * тоже даёт null: рейтинг — украшение, из-за него карточка открываться не перестаёт.
 *
 * Как ищется соответствие: портал даёт только название и год, поэтому TMDB опрашивается поиском
 * (/search/movie или /search/tv) и результат сверяется тем же ChannelMatch, что и каналы, — названия
 * расходятся («Матрица» / «The Matrix», «Игра престолов. Сезон 8» / «Game of Thrones»). Совпадение
 * ниже MIN_SCORE считается промахом: лучше без рейтинга, чем чужой рейтинг.
 *
 * Кеш — /data/tmdb.json (найденное 30 дней, промахи 7: у TMDB пополняется база, а у портала правятся
 * названия). Без кеша каждое открытие карточки — два запроса в интернет с телевизора в спальне.
 *
 * Каталог для главного меню плеера (list, card, languages) живёт в памяти: ленты «Сейчас смотрят» и
 * «Популярное» меняются каждый день, а карточки нужны, пока человек выбирает. Язык каталога задаёт
 * телевизор: код TMDB («de-AT») или язык интерфейса плеера («de»).
 */
const fs = require('fs');
const path = require('path');

function requireShared(name) {
    const local = path.join(__dirname, 'shared', name);
    return require(fs.existsSync(local) ? local : path.join(__dirname, '..', '..', 'js', name));
}
const ChannelMatch = requireShared('channel-match.js');

const API = 'https://api.themoviedb.org/3';
const IMG = 'https://image.tmdb.org/t/p/w500';
const TTL_MS = 30 * 24 * 3600e3;
const TTL_MISS_MS = 7 * 24 * 3600e3;
const MAX_ITEMS = 3000;
const MIN_SCORE = 0.6;
// у свежих и редких фильмов рейтинг ставят несколько человек — «10.0» по трём голосам показывать нечестно
const MIN_VOTES = 10;
const TIMEOUT_MS = 8000;
const SAVE_DELAY_MS = 5000;
const LIST_TTL_MS = 3 * 3600e3;
const CARD_TTL_MS = 24 * 3600e3;
const MAX_MEMORY = 300;
const CAST_LIMIT = 24;

// ленты главного меню; других у телевизора нет — чужой адрес TMDB через аддон не спросить
const LISTS = { movie: '/movie/now_playing', series: '/tv/popular' };
// в «Популярном» у TMDB половина страницы — вечерние шоу, новости, мыльные оперы и реалити: это не то, что ищут
// в кино, и у источников фильмов их нет
const SKIP_GENRES = [10763, 10764, 10766, 10767];

// язык аддона → язык TMDB (описания и названия жанров приходят на нём)
const LANGS = { ru: 'ru-RU', en: 'en-US', uk: 'uk-UA', de: 'de-DE', nl: 'nl-NL' };
// в этих языках название кириллицей читается и без перевода
const CYRILLIC = ['ru', 'uk', 'be', 'bg', 'sr', 'mk', 'kk', 'ky', 'mn', 'tg'];

const norm = s => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function createTmdb({ getKey, getLang, file, log }) {
    let cache = { v: 1, items: {} };
    let saveTimer = null;
    const genreCache = new Map();   // 'movie|ru-RU' -> {id: название}
    const memory = new Map();       // ключ -> {t, ttl, job: Promise} — ленты и карточки каталога

    try {
        const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (raw && raw.items) cache = raw;
    } catch (e) { /* первого запуска ещё не было */ }

    function enabled() { return !!String(getKey() || '').trim(); }

    function lang() { return LANGS[getLang()] || LANGS.en; }

    /** Язык каталога от телевизора: «de-AT» — как есть, «de» — язык плеера, пусто или мусор — язык аддона. */
    function catalogLang(value) {
        const v = String(value || '');
        if (/^[a-z]{2}-[A-Z]{2}$/.test(v)) return v;
        return LANGS[v] || lang();
    }

    /** Ответ из памяти или новый запрос; одновременные вызовы ждут один и тот же, ошибка не запоминается. */
    function remember(key, ttl, load) {
        const hit = memory.get(key);
        if (hit && Date.now() - hit.t < ttl) return hit.job;
        if (memory.size >= MAX_MEMORY) memory.delete(memory.keys().next().value);
        const job = load();
        memory.delete(key);
        memory.set(key, { t: Date.now(), job });
        job.catch(() => { if (memory.get(key) && memory.get(key).job === job) memory.delete(key); });
        return job;
    }

    function saveSoon() {
        if (saveTimer) return;
        saveTimer = setTimeout(() => {
            saveTimer = null;
            try {
                const keys = Object.keys(cache.items);
                if (keys.length > MAX_ITEMS) {
                    keys.sort((a, b) => cache.items[a].t - cache.items[b].t)
                        .slice(0, keys.length - MAX_ITEMS).forEach(k => delete cache.items[k]);
                }
                fs.mkdirSync(path.dirname(file), { recursive: true });
                fs.writeFileSync(file, JSON.stringify(cache));
            } catch (e) {
                log(`TMDB: кеш не сохранён: ${e.message}`);
            }
        }, SAVE_DELAY_MS);
        if (saveTimer.unref) saveTimer.unref();
    }

    async function get(endpoint, params) {
        const u = new URL(API + endpoint);
        u.searchParams.set('api_key', String(getKey()).trim());
        Object.keys(params || {}).forEach(k => {
            if (params[k] !== null && params[k] !== undefined && params[k] !== '') u.searchParams.set(k, params[k]);
        });
        const res = await fetch(u, { signal: AbortSignal.timeout(TIMEOUT_MS) });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
    }

    /** {id: название} для kind ('movie' | 'series'); список у TMDB меняется редко — держим в памяти. */
    async function genreMap(kind) {
        const type = kind === 'series' ? 'tv' : 'movie';
        const key = type + '|' + lang();
        if (genreCache.has(key)) return genreCache.get(key);
        const data = await get(`/genre/${type}/list`, { language: lang() });
        const map = {};
        (data.genres || []).forEach(g => { map[g.id] = g.name; });
        genreCache.set(key, map);
        return map;
    }

    /** Лучший кандидат поиска TMDB или null. */
    function pick(results, title, year) {
        const qa = ChannelMatch.analyze(title, false);
        const nq = norm(title);
        let best = null;
        (results || []).slice(0, 8).forEach((r, order) => {
            const names = [r.title, r.name, r.original_title, r.original_name].filter(Boolean);
            if (!names.length) return;
            let s = Math.max(...names.map(n => {
                if (norm(n) === nq) return 1;
                return ChannelMatch.score(qa, ChannelMatch.analyze(n, false));
            }));
            const date = r.release_date || r.first_air_date || '';
            const ry = date ? +date.slice(0, 4) : null;
            // Год расходится на год-два законно (прокат / выход на ТВ / год озвучки у портала), а вот
            // разница побольше — это обычно ремейк с тем же названием («Дюна» 1984 и 2021, «Солярис»
            // 1972 и 2002). Штраф 0.5 валит даже точное совпадение названия: чужой рейтинг хуже, чем
            // никакого.
            if (year && ry) {
                const diff = Math.abs(ry - year);
                s += diff <= 1 ? 0.15 : diff <= 3 ? -0.1 : -0.5;
            }
            if (!best || s > best.s || (s === best.s && order < best.order)) best = { r, s, order };
        });
        return best && best.s >= MIN_SCORE ? best.r : null;
    }

    /**
     * Метаданные по названию и году → {id, kind, rating, votes, genres:[…], overview, poster, url} или null.
     * title должен быть уже очищен (vod.cleanTitle): без «[HDR]», «4K» и номера сезона.
     */
    async function enrich({ title, year, kind }) {
        if (!enabled() || !title) return null;
        const key = [kind === 'series' ? 'tv' : 'movie', norm(title), year || '', lang()].join('|');
        const hit = cache.items[key];
        if (hit && Date.now() - hit.t < (hit.data ? TTL_MS : TTL_MISS_MS)) return hit.data;

        let data = null;
        try {
            const type = kind === 'series' ? 'tv' : 'movie';
            const alt = type === 'tv' ? 'movie' : 'tv';
            const yearKey = type === 'tv' ? 'first_air_date_year' : 'year';
            // year у TMDB — жёсткий фильтр, а год у портала бывает неточным, поэтому при пустом ответе
            // тот же тип переспрашивается без года (год всё равно учтён оценкой). Последняя попытка —
            // второй тип: сериалы портала нередко заведены как фильмы и наоборот.
            const attempts = [
                { type, params: year ? { [yearKey]: year } : null },
                ...(year ? [{ type, params: null }] : []),
                { type: alt, params: null }
            ];
            let r = null;
            let rtype = type;
            for (const a of attempts) {
                const found = await get(`/search/${a.type}`,
                    Object.assign({ query: title, language: lang(), include_adult: 'false' }, a.params || {}));
                r = pick(found.results, title, year);
                if (r) { rtype = a.type; break; }
            }
            if (r) {
                const rkind = rtype === 'tv' ? 'series' : 'movie';
                const genres = await genreMap(rkind).catch(() => ({}));
                const date = r.release_date || r.first_air_date || '';
                data = {
                    id: r.id,
                    kind: rkind,
                    title: r.title || r.name || '',
                    year: date ? +date.slice(0, 4) : null,
                    rating: r.vote_average && (r.vote_count || 0) >= MIN_VOTES ? Math.round(r.vote_average * 10) / 10 : null,
                    votes: r.vote_count || 0,
                    genres: (r.genre_ids || []).map(id => genres[id]).filter(Boolean),
                    overview: r.overview || '',
                    poster: r.poster_path ? IMG + r.poster_path : null,
                    url: `https://www.themoviedb.org/${rkind === 'series' ? 'tv' : 'movie'}/${r.id}`
                };
            }
        } catch (e) {
            log(`TMDB: «${title}»: ${e.message}`);
            return hit ? hit.data : null;   // сеть отвалилась — лучше просроченный кеш, чем пусто
        }
        cache.items[key] = { t: Date.now(), data };
        saveSoon();
        return data;
    }

    // ───────── каталог для главного меню ─────────

    const yearOf = r => +String(r.release_date || r.first_air_date || '').slice(0, 4) || null;
    const ratingOf = r => (r.vote_average && (r.vote_count || 0) >= MIN_VOTES ? Math.round(r.vote_average * 10) / 10 : null);
    const image = (file, size) => (file ? `https://image.tmdb.org/t/p/${size}${file}` : null);

    /** Перевода нет, и название осталось, например, тайским или китайским — на экране его не прочитать. */
    function unreadable(title, language) {
        const short = language.slice(0, 2);
        const rest = String(title || '').replace(/\p{Script=Latin}/gu, '')
            .replace(CYRILLIC.includes(short) ? /\p{Script=Cyrillic}/gu : /(?!)/g, '');
        return /\p{L}/u.test(rest);
    }

    const foreign = (r, language) => r.original_language !== language.slice(0, 2) &&
        unreadable(r.title || r.name, language);

    /**
     * Страница ленты → {page, pages, items: [{id, kind, title, original, year, rating, poster}]}.
     * kind: 'movie' — «Сейчас смотрят» (в прокате), 'series' — «Популярное».
     */
    function list({ kind, page, language }) {
        const k = kind === 'series' ? 'series' : 'movie';
        const n = Math.min(500, Math.max(1, +page || 1));   // дальше 500-й страницы TMDB не отдаёт
        const l = catalogLang(language);
        return remember(`list|${k}|${n}|${l}`, LIST_TTL_MS, async () => {
            const data = await get(LISTS[k], { language: l, page: n });
            const found = (data.results || []).filter(r => r.poster_path && !r.adult &&
                !(k === 'series' && (r.genre_ids || []).some(id => SKIP_GENRES.includes(id))));
            // английские названия — только если без них не обойтись
            const english = {};
            if (l !== LANGS.en && found.some(r => foreign(r, l))) {
                const en = await get(LISTS[k], { language: LANGS.en, page: n }).catch(() => ({}));
                (en.results || []).forEach(r => { english[r.id] = r.title || r.name; });
            }
            return {
                page: n,
                pages: Math.min(500, data.total_pages || 1),
                items: found.map(r => ({
                    id: r.id,
                    kind: k,
                    title: (foreign(r, l) && english[r.id]) || r.title || r.name || '',
                    original: r.original_title || r.original_name || '',
                    year: yearOf(r),
                    rating: ratingOf(r),
                    poster: image(r.poster_path, 'w342')
                }))
            };
        });
    }

    /**
     * Карточка фильма или сериала. names — под какими названиями его искать у источников: они могут быть на другом
     * языке, чем каталог (каталог по-немецки, источник — по-русски), поэтому ещё язык аддона, оригинал и английское.
     */
    function card({ kind, id, language }) {
        const k = kind === 'series' ? 'series' : 'movie';
        const l = catalogLang(language);
        return remember(`card|${k}|${id}|${l}`, CARD_TTL_MS, async () => {
            const credits = k === 'series' ? 'aggregate_credits' : 'credits';
            const d = await get(`/${k === 'series' ? 'tv' : 'movie'}/${+id}`,
                { language: l, append_to_response: `${credits},translations` });
            const translated = (code) => {
                const t = ((d.translations || {}).translations || []).find(x => `${x.iso_639_1}-${x.iso_3166_1}` === code) || {};
                return { title: (t.data || {}).title || (t.data || {}).name || '', overview: (t.data || {}).overview || '' };
            };
            const en = translated(LANGS.en);
            const original = d.original_title || d.original_name || '';
            const own = d.title || d.name || '';
            const title = foreign(d, l) && en.title ? en.title : own;
            const crew = (d[credits] || {}).crew || [];
            const directors = k === 'series'
                ? (d.created_by || []).map(p => p.name)
                : crew.filter(p => p.job === 'Director').map(p => p.name);
            const names = [title, translated(lang()).title, original, en.title]
                .filter((x, i, all) => x && all.findIndex(y => norm(y) === norm(x)) === i);
            return {
                id: d.id,
                kind: k,
                title,
                original,
                names,
                year: yearOf(d),
                runtime: d.runtime || (d.episode_run_time || [])[0] || 0,
                seasons: d.number_of_seasons || 0,
                genres: (d.genres || []).map(g => g.name),
                rating: ratingOf(d),
                votes: d.vote_count || 0,
                overview: d.overview || en.overview,
                poster: image(d.poster_path, 'w500'),
                directors: directors.filter((x, i, all) => x && all.indexOf(x) === i).slice(0, 3),
                cast: ((d[credits] || {}).cast || []).slice(0, CAST_LIMIT).map(p => ({
                    name: p.name || '',
                    role: p.character || ((p.roles || [])[0] || {}).character || '',
                    photo: image(p.profile_path, 'w185')
                }))
            };
        });
    }

    /** Языки каталога → [{code: 'de-AT', name: 'Deutsch (AT)'}]; страна — только если у языка их несколько. */
    function languages() {
        return remember('languages', CARD_TTL_MS, async () => {
            const [codes, names] = await Promise.all([
                get('/configuration/primary_translations'), get('/configuration/languages')
            ]);
            const native = {};
            (names || []).forEach(x => { native[x.iso_639_1] = x.name || x.english_name; });
            const count = {};
            codes.forEach(c => { count[c.slice(0, 2)] = (count[c.slice(0, 2)] || 0) + 1; });
            return codes.map(c => {
                const short = c.slice(0, 2);
                const name = native[short] || short;
                return { code: c, name: count[short] > 1 ? `${name} (${c.slice(3)})` : name };
            });
        });
    }

    return { enabled, enrich, list, card, languages, MIN_SCORE };
}

module.exports = { createTmdb };
