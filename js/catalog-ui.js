/**
 * Каталог TMDB: ленты «Сейчас смотрят» и «Популярное» в главном меню, полный список и карточка фильма (#catalog-view).
 *
 * Каталог ничего не знает о том, где фильм лежит: он описывает фильм (данные — у аддона, /tmdb/*), а смотреть —
 * у источников-плагинов. Открыли карточку — каждый источник опрашивается отдельно (/tmdb/find?src=…), и найденное
 * появляется, не дожидаясь медленных. Все озвучки всех источников складываются в один список options:
 * кнопка «Смотреть» берёт из него лучшее (pickDefault), кнопка «Озвучка и источник» показывает его целиком.
 *
 * Лежит поверх главного меню, меню под ним остаётся открытым. Кнопки пульта — handleKey (имена, как у RemoteControl).
 */
const CatalogUI = (() => {
    const KINDS = ['movie', 'series'];
    const ROW_PREVIEW = 10;
    const COLS = 6;
    const LOAD_AHEAD = COLS * 2;  // до конца осталось столько — просим следующую страницу
    const ROWS_TTL_MS = 60 * 60 * 1000;
    const CAST_STEP = 160;
    const CAST_VISIBLE = 7;

    let container = null;
    let opts = {
        addonUrl: () => '', language: () => '', sources: () => [], onWatch: () => {}, onRows: () => {}
    };
    let rows = [];                // [{kind, items}] — для главного меню
    let rowsKey = null;
    let rowsAt = 0;
    let rowsLoading = null;
    let list = null;              // {kind, items, page, pages, loading, error, focus, tiles: {}}
    let card = null;              // {item, full, loading, error, search, options, zone, …}
    let picker = null;            // {rows: [{header} | {option}], focus}

    const el = (cls, parent, text) => {
        const e = document.createElement('div');
        e.className = cls;
        if (text !== undefined) e.textContent = text;
        if (parent) parent.appendChild(e);
        return e;
    };

    function init(root, o) {
        container = root;
        opts = Object.assign(opts, o);
    }

    const rowTitle = kind => I18n.t(kind === 'series' ? 'catalog.series' : 'catalog.movies');

    // ───────────────────────── Ленты главного меню ─────────────────────────

    /** Ленты для меню; сразу — из памяти телевизора, свежие придут через onRows. */
    function menuRows() {
        const key = AddonClient.base(opts.addonUrl()) + '|' + opts.language();
        if (rowsKey !== key) {
            rowsKey = key;
            rowsAt = 0;
            const saved = AddonClient.cachedCatalogRows();
            rows = saved && saved.key === key ? saved.rows : [];
        }
        if (Date.now() - rowsAt > ROWS_TTL_MS && rowsLoading !== key) refreshRows(key);
        return rows;
    }

    function refreshRows(key) {
        rowsLoading = key;
        const language = opts.language();
        Promise.all(KINDS.map(kind => AddonClient.loadCatalog(opts.addonUrl(), { kind, page: 1, language }))).then(pages => {
            if (rowsKey !== key) return;
            // ключа TMDB в аддоне нет — лент нет; спросим снова через час
            const fresh = pages.map((p, i) => ({ kind: KINDS[i], items: ((p && p.items) || []).slice(0, ROW_PREVIEW) }))
                .filter(r => r.items.length);
            rowsAt = Date.now();
            const changed = JSON.stringify(fresh) !== JSON.stringify(rows);
            rows = fresh;
            if (changed) {
                AddonClient.cacheCatalogRows({ key, rows });
                opts.onRows();
            }
        }).catch(() => {
            // аддон старый или недоступен — остаётся прежнее, повтор через пять минут
            if (rowsKey === key) rowsAt = Date.now() - ROWS_TTL_MS + 5 * 60 * 1000;
        }).then(() => { if (rowsLoading === key) rowsLoading = null; });
    }

    // ───────────────────────── Плитка ─────────────────────────

    function picture(parent, url) {
        if (!url) return;
        const img = document.createElement('img');
        img.alt = '';
        img.onerror = () => { img.style.display = 'none'; };
        img.src = url;
        parent.appendChild(img);
    }

    function tile(item) {
        const t = el('vod-tile');
        const poster = el('vod-poster', t);
        picture(poster, item.poster);
        if (item.rating) el('vod-badge', poster, '★ ' + item.rating.toFixed(1));
        el('vod-tile-title', t, item.title);
        el('vod-tile-meta', t, item.year ? String(item.year) : '');
        return t;
    }

    // ───────────────────────── Список ─────────────────────────

    function openList(kind) {
        const row = rows.filter(r => r.kind === kind)[0];
        // начало уже есть в ленте — показываем сразу, страница перечитается целиком
        list = { kind, items: row ? row.items.slice() : [], page: 0, pages: 1, loading: false, error: null, focus: 0, tiles: {} };
        card = null;
        picker = null;
        show();
        loadMore();
    }

    async function loadMore() {
        const l = list;
        if (!l || l.loading || l.page >= l.pages) return;
        l.loading = true;
        l.error = null;
        renderList();
        try {
            const r = await AddonClient.loadCatalog(opts.addonUrl(), { kind: l.kind, page: l.page + 1, language: opts.language() });
            if (list !== l) return;
            if (!r || !Array.isArray(r.items)) throw new Error(I18n.t('catalog.off'));
            l.page = r.page;
            l.pages = r.pages;
            // ленты TMDB сдвигаются на ходу: один и тот же фильм бывает на двух страницах подряд
            const known = {};
            l.items.forEach(i => { known[i.id] = true; });
            l.items = l.items.concat(r.items.filter(i => !known[i.id]));
        } catch (e) {
            if (list !== l) return;
            l.error = e.message || String(e);
        }
        l.loading = false;
        renderList();
        if (!l.error && l.items.length - l.focus <= LOAD_AHEAD) loadMore();
    }

    function renderList() {
        if (!list || card || !isOpen()) return;
        const l = list;
        if (!l.root) {
            container.innerHTML = '';
            l.root = el('catalog-list', container);
            el('vod-list-title', l.root, rowTitle(l.kind));
            l.grid = el('vod-grid', l.root);
            l.message = el('catalog-message', l.root);
            el('catalog-source', l.root, 'TMDB');
        } else if (l.root.parentNode !== container) {
            container.innerHTML = '';
            container.appendChild(l.root);
        }
        const top = Math.floor(l.focus / COLS) * COLS;
        const visible = l.items.slice(top, top + COLS * 2);
        l.grid.innerHTML = '';
        visible.forEach((item, i) => {
            const idx = top + i;
            const t = l.tiles[item.id] || (l.tiles[item.id] = tile(item));
            t.classList.toggle('focused', idx === l.focus);
            t.onclick = () => { l.focus = idx; openCard(item); };
            l.grid.appendChild(t);
        });
        l.message.textContent = l.error ? I18n.t('catalog.failed', { error: l.error })
            : l.loading ? I18n.t('common.loading') : '';
    }

    function listKey(key) {
        const l = list;
        const last = l.items.length - 1;
        if (key === 'back') { list = null; return hide(); }
        if (key === 'enter') {
            if (l.items[l.focus]) openCard(l.items[l.focus]);
            else loadMore();
            return;
        }
        const step = { left: -1, right: 1, up: -COLS, down: COLS, pageUp: -COLS * 2, pageDown: COLS * 2 }[key];
        if (!step) return;
        const next = l.focus + step;
        if (next < 0) l.focus = key === 'pageUp' ? 0 : l.focus;
        // вниз из неполного ряда — на последний, а не «никуда»
        else if (next > last) l.focus = Math.floor(last / COLS) > Math.floor(l.focus / COLS) ? last : l.focus;
        else l.focus = next;
        renderList();
        if (l.items.length - l.focus <= LOAD_AHEAD) loadMore();
    }

    // ───────────────────────── Карточка ─────────────────────────

    function openCard(item) {
        const c = card = {
            item, full: null, loading: true, error: null, options: [], pending: 0, failed: 0, searched: false,
            zone: 'buttons', btn: 0, btnId: 'main', cast: 0, desc: 0, later: null
        };
        picker = null;
        show();
        AddonClient.loadCatalogCard(opts.addonUrl(), { kind: item.kind, id: item.id, language: opts.language() }).then(r => {
            if (card !== c) return;
            if (!r || !r.card) throw new Error(I18n.t('catalog.off'));
            c.full = r.card;
        }).catch(e => {
            if (card === c) c.error = e.message || String(e);
        }).then(() => {
            if (card !== c) return;
            c.loading = false;
            renderCard();
        });
        search(c);
    }

    /** Спросить каждый источник отдельно; порядок в списке — как у источников в аддоне, а не как ответили. */
    function search(c) {
        const sources = opts.sources();
        c.options = [];
        c.failed = 0;
        c.soon = [];
        c.searched = true;
        c.pending = sources.length;
        c.sources = sources;
        const found = sources.map(() => []);
        sources.forEach((s, n) => {
            AddonClient.findCatalogItem(opts.addonUrl(), {
                kind: c.item.kind, id: c.item.id, language: opts.language(), src: s.src
            }).then(r => {
                found[n] = [].concat.apply([], ((r && r.matches) || []).map(m => optionsOf(m, s)));
                if (r && r.soon && c.found === found) c.soon.push(s.name);
            }).catch(() => { c.failed++; }).then(() => {
                c.pending--;
                // без повтора: «Поискать снова» запускает новый поиск с новым набором
                if (c.found !== found) return;
                c.options = [].concat.apply([], found);
                if (card === c) renderCard();
            });
        });
        c.found = found;
        renderCard();
    }

    function optionsOf(m, source) {
        const base = { source, id: m.id, title: m.title, series: m.kind === 'series', season: m.season, quality: m.quality };
        if (base.series || !m.streams.length) return [Object.assign({ stream: null, voice: '', height: m.height }, base)];
        return m.streams.map(s => Object.assign({}, base, { stream: s.id, voice: s.name, height: s.height || m.height }));
    }

    /** Что включит «Смотреть»: прошлый выбор человека, иначе первое у первого источника. */
    function pickDefault(c) {
        const last = Prefs.get('catalogVoice', null);
        const same = last && last.voice ? c.options.filter(o => o.voice === last.voice) : [];
        const bySource = last ? (same.length ? same : c.options).filter(o => o.source.src === last.src) : [];
        return bySource[0] || same[0] || c.options[0] || null;
    }

    const qualityText = o => (o.quality ? o.quality : o.height >= 2160 ? '4K' : o.height ? o.height + 'p' : '');

    function optionText(o) {
        const name = o.series ? (o.season ? I18n.t('catalog.season', { n: o.season }) : o.title) : o.voice || I18n.t('catalog.oneVoice');
        const q = qualityText(o);
        return name + (q ? ' · ' + q : '');
    }

    function laterEntry(c) {
        const key = 'tmdb:' + c.item.kind + ':' + c.item.id;
        return VodWatchlist.list().filter(w => w.key === key)[0] || null;
    }

    function cardButtons(c) {
        const b = [];
        const def = pickDefault(c);
        // у сериала с отдельными записями на сезоны первым делом спрашиваем сезон
        const ask = def && def.series && c.options.length > 1;
        if (def) b.push({ id: 'main', label: '▶ ' + I18n.t('catalog.watch'), action: () => (ask ? openPicker(c) : watch(c, def)) });
        else if (c.pending) b.push({ id: 'main', label: I18n.t('catalog.searching'), action: () => {} });
        else if (c.sources && c.sources.length) b.push({ id: 'main', label: I18n.t('catalog.searchAgain'), action: () => search(c) });
        if (def && !ask && c.options.length > 1) {
            b.push({ id: 'choose', label: I18n.t('catalog.choose', { n: c.options.length }), action: () => openPicker(c) });
        }
        b.push({
            id: 'later', label: c.later || (laterEntry(c) ? '✓ ' + I18n.t('catalog.inLater') : '+ ' + I18n.t('catalog.later')),
            action: () => toggleLater(c)
        });
        return b;
    }

    function statusText(c) {
        const def = pickDefault(c);
        if (def) {
            const text = def.source.name + (def.series ? '' : ' · ' + optionText(def));
            return c.pending ? text + '   ' + I18n.t('catalog.stillSearching') : text;
        }
        if (c.pending) return I18n.t('catalog.searchingIn', { list: c.sources.map(s => s.name).join(', ') });
        if (!c.sources || !c.sources.length) return I18n.t('catalog.noSources');
        if (c.soon.length) return I18n.t('catalog.soon', { list: c.soon.join(', ') });
        return I18n.t(c.failed ? 'catalog.sourcesFailed' : 'catalog.notFound');
    }

    async function toggleLater(c) {
        if (c.later) return;
        const entry = laterEntry(c);
        c.later = '…';
        renderCard();
        try {
            if (entry) await VodWatchlist.remove(entry.key);
            else await VodWatchlist.addTmdb({ kind: c.item.kind, id: c.item.id, lang: opts.language() });
            c.later = null;
        } catch (e) {
            c.later = I18n.t('catalog.laterFailed');
            setTimeout(() => { c.later = null; if (card === c) renderCard(); }, 4000);
        }
        if (card === c) renderCard();
    }

    function watch(c, option, remember) {
        if (remember && !option.series) Prefs.set('catalogVoice', { src: option.source.src, voice: option.voice });
        picker = null;
        opts.onWatch({
            id: option.id, src: option.source.src, title: (c.full && c.full.title) || c.item.title,
            stream: option.stream, series: option.series, poster: c.item.poster, year: c.item.year
        });
    }

    function duration(min) {
        const h = Math.floor(min / 60);
        const m = min % 60;
        return h ? I18n.t('common.hoursShort', { n: h }) + (m ? ' ' + I18n.t('common.minutes', { n: m }) : '') : I18n.t('common.minutes', { n: m });
    }

    function renderCard() {
        const c = card;
        if (!c || !isOpen()) return;
        const f = c.full || c.item;
        if (!c.root) {
            c.root = el('vod-details catalog-card');
            picture(el('vod-details-poster', c.root), c.item.poster);
            c.info = el('vod-details-info', c.root);
            c.hint = el('vod-details-hint', c.root);
        }
        if (c.root.parentNode !== container) {
            container.innerHTML = '';
            container.appendChild(c.root);
        }
        const info = c.info;
        info.innerHTML = '';
        el('vod-details-title', info, f.title);
        const meta = el('vod-details-meta', info);
        const chip = (text, cls) => {
            const s = document.createElement('span');
            s.className = cls || '';
            s.textContent = text;
            meta.appendChild(s);
        };
        if (f.rating) chip('★ ' + f.rating.toFixed(1), 'vod-rating');
        if (f.year) chip(String(f.year));
        if (f.runtime) chip(duration(f.runtime));
        if (f.seasons) chip(I18n.t('catalog.seasons', { n: f.seasons }));
        (f.genres || []).slice(0, 3).forEach(g => chip(g));
        el('catalog-people', info, peopleText(f, f.title));

        const desc = el('vod-details-desc catalog-desc' + (c.zone === 'desc' ? ' focused' : ''), info,
            c.error ? I18n.t('catalog.failed', { error: c.error }) : c.loading ? I18n.t('common.loading') : f.overview || I18n.t('info.noDesc'));

        const buttons = cardButtons(c);
        // источники отвечают по одному, и кнопок становится больше: выбранная остаётся выбранной
        const same = buttons.findIndex(b => b.id === c.btnId);
        c.btn = same >= 0 ? same : Math.min(c.btn, buttons.length - 1);
        const row = el('vod-details-buttons', info);
        buttons.forEach((b, i) => {
            const e = el('vod-details-btn' + (c.zone === 'buttons' && i === c.btn ? ' focused' : ''), row, b.label);
            e.addEventListener('click', () => { c.zone = 'buttons'; c.btn = i; c.btnId = b.id; b.action(); });
        });
        el('catalog-status', info, statusText(c));

        if (f.cast && f.cast.length) {
            el('catalog-cast-title', info, I18n.t('catalog.cast'));
            if (!c.castStrip) c.castStrip = castStrip(f.cast);
            el('catalog-cast', info).appendChild(c.castStrip);
            paintCast(c.castStrip, c.cast, c.zone === 'cast');
        }

        desc.scrollTop = c.desc;
        c.descMore = desc.scrollHeight > desc.clientHeight + 4;
        c.descEl = desc;
        desc.classList.toggle('more', c.descMore && desc.scrollTop + desc.clientHeight < desc.scrollHeight - 4);
        c.hint.textContent = I18n.t(c.zone === 'desc' ? 'vod.hintDesc' : 'catalog.hintCard');
        renderPicker();
    }

    // Строка «оригинал · режиссёр» и лента актёров — общие с карточкой источника (js/vod-ui.js)

    /** full — ответ /tmdb/card; title — как фильм подписан на экране (оригинал не повторяем). */
    function peopleText(full, title) {
        const people = [];
        if (full.original && full.original !== title) people.push(full.original);
        if (full.directors && full.directors.length) {
            people.push(I18n.t(full.kind === 'series' ? 'catalog.creator' : 'catalog.director', { names: full.directors.join(', ') }));
        }
        return people.join('  ·  ');
    }

    function castStrip(cast) {
        const strip = el('catalog-cast-strip');
        cast.forEach(p => {
            const a = el('catalog-actor', strip);
            const photo = el('catalog-photo', a);
            el('catalog-initials', photo, p.name.split(' ').map(w => w.charAt(0)).slice(0, 2).join(''));
            picture(photo, p.photo);
            el('catalog-actor-name', a, p.name);
            el('catalog-actor-role', a, p.role);
        });
        return strip;
    }

    function paintCast(strip, idx, focused) {
        const people = strip.children;
        for (let i = 0; i < people.length; i++) people[i].classList.toggle('focused', focused && i === idx);
        const first = Math.max(0, Math.min(idx - Math.floor(CAST_VISIBLE / 2), people.length - CAST_VISIBLE));
        strip.style.transform = 'translate3d(' + (-first * CAST_STEP) + 'px, 0, 0)';
    }

    function closeCard() {
        card = null;
        picker = null;
        if (!list) return hide();
        renderList();
    }

    function cardKey(key) {
        const c = card;
        if (key === 'back') return closeCard();
        const cast = (c.full && c.full.cast) || [];
        if (c.zone === 'desc') {
            const d = c.descEl;
            const page = Math.max(40, d.clientHeight - 60);
            const end = d.scrollHeight - d.clientHeight;
            if (key === 'up') c.desc = Math.max(0, d.scrollTop - page);
            else if (key === 'down' && d.scrollTop < end - 4) c.desc = Math.min(end, d.scrollTop + page);
            else { c.zone = 'buttons'; c.desc = 0; }
        } else if (c.zone === 'cast') {
            if (key === 'left' || key === 'right') {
                c.cast = Math.max(0, Math.min(cast.length - 1, c.cast + (key === 'left' ? -1 : 1)));
                return paintCast(c.castStrip, c.cast, true);
            }
            if (key === 'up') c.zone = 'buttons';
        } else {
            const buttons = cardButtons(c);
            if (key === 'left') c.btn = Math.max(0, c.btn - 1);
            else if (key === 'right') c.btn = Math.min(buttons.length - 1, c.btn + 1);
            if (buttons[c.btn]) c.btnId = buttons[c.btn].id;
            if (key === 'up' && c.descMore) c.zone = 'desc';
            else if (key === 'down' && cast.length) c.zone = 'cast';
            else if (key === 'enter') return buttons[c.btn].action();
        }
        renderCard();
    }

    // ───────────────────────── Озвучка и источник ─────────────────────────

    function openPicker(c) {
        const items = [];
        let src = null;
        const def = pickDefault(c);
        c.options.forEach(o => {
            if (o.source !== src) { src = o.source; items.push({ header: src.name }); }
            items.push({ option: o });
        });
        picker = { rows: items, focus: Math.max(1, items.findIndex(r => r.option === def)) };
        renderPicker();
    }

    function renderPicker() {
        const old = container.querySelector('.vod-picker');
        if (old) old.parentNode.removeChild(old);
        if (!picker) return;
        const box = el('vod-picker catalog-picker', container);
        const series = picker.rows.some(r => r.option && r.option.series);
        el('vod-picker-title', box, I18n.t(series ? 'catalog.pickSeason' : 'catalog.pickVoice'));
        const body = el('vod-picker-list', box);
        let on = null;
        picker.rows.forEach((r, i) => {
            if (r.header) return el('catalog-picker-source', body, r.header);
            const e = el('vod-picker-item' + (i === picker.focus ? ' focused' : ''), body);
            el('catalog-picker-name', e, r.option.series ? optionText(r.option) : r.option.voice || I18n.t('catalog.oneVoice'));
            if (!r.option.series) el('catalog-picker-quality', e, qualityText(r.option));
            e.addEventListener('click', () => watch(card, r.option, true));
            if (i === picker.focus) on = e;
            return e;
        });
        if (on) body.scrollTop = Math.max(0, on.offsetTop - body.clientHeight / 2);
    }

    function pickerKey(key) {
        if (key === 'back' || key === 'left') { picker = null; return renderPicker(); }
        if (key === 'enter') return watch(card, picker.rows[picker.focus].option, true);
        const step = key === 'up' ? -1 : key === 'down' ? 1 : 0;
        if (!step) return;
        let i = picker.focus + step;
        while (picker.rows[i] && picker.rows[i].header) i += step;
        if (picker.rows[i]) picker.focus = i;
        renderPicker();
    }

    // ───────────────────────── Показ и кнопки ─────────────────────────

    function isOpen() { return !!container && !container.classList.contains('hidden'); }

    function show() {
        container.classList.remove('hidden');
        if (card) renderCard();
        else renderList();
    }

    /** Есть куда вернуться после просмотра. */
    function hasState() { return !!(card || list); }

    function hide() {
        if (container) container.classList.add('hidden');
    }

    const KEYS = {
        onUp: 'up', onDown: 'down', onLeft: 'left', onRight: 'right', onEnter: 'enter', onBack: 'back',
        onChannelUp: 'pageUp', onChannelDown: 'pageDown'
    };

    /** → true, если кнопка наша; остальные (Настройки, питание) работают как в меню. */
    function handleKey(name) {
        const key = KEYS[name];
        if (!key) return false;
        if (picker) pickerKey(key);
        else if (card) cardKey(key);
        else if (list) listKey(key);
        return true;
    }

    return { init, menuRows, openList, openCard, show, hide, isOpen, hasState, handleKey, rowTitle, peopleText, castStrip, paintCast };
})();

if (typeof module !== 'undefined') module.exports = { CatalogUI };
