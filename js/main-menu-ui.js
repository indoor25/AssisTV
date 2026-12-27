/**
 * Главное меню (#main-menu) — на весь экран: плитка на каждый плейлист аддона, под ними «Продолжить» (последний
 * канал, недосмотренные фильмы), вверху «Настройки». Открывается по RETURN с ленты групп главного экрана и с главной
 * видеопортала; Настройки → «При запуске» — может быть и первым экраном.
 *
 * ◄► — плитки, ▼ — «Продолжить» и ленты фильмов, ▲ — «Настройки», OK — открыть, RETURN — к плиткам, с плиток — выход (app.js).
 * Ленты (rows: [{kind, title, items: [{title, year, rating, poster}]}], js/catalog-ui.js) — ниже экрана: ▼ сдвигает всю
 * страницу вверх одним transform, выбор в ленте — тоже только transform и opacity.
 *
 * items: [{ name, kind: 'tv' | 'vod', sub, state?: 'failed' | 'building' }]; resume: [{ title, sub, image, poster?, progress }].
 * Вид (setLook): effect — slide | cover | off; background — id из MenuArt или адрес своей картинки;
 * icons — {имя плейлиста: id значка | адрес своей картинки}.
 */
const MainMenuUI = (() => {
    const SCREEN_W = 1920;
    const TILE_W = 500;
    const GAP = 48;
    const SIDE = 96;           // поля экрана
    const COVER_STEP = 400;    // расстояние между плитками в «обложках»
    const PARALLAX = 26;       // сдвиг фона на одну плитку, px
    const POSTER_STEP = 254;   // .menu-poster: ширина и отступ
    const ROWS_AT = 56;        // верх первой ленты, когда страница сдвинута

    let container = null;
    let glowEls = [];
    let glowEl = null;
    let glowKey = null;
    let sceneEl = null;
    let dateEl = null;
    let settingsEl = null;
    let stageEl = null;
    let emptyEl = null;
    let resumeEl = null;
    let resumeRow = null;
    let hintEl = null;
    let tileEls = [];
    let resumeEls = [];
    let pageEl = null;
    let rowsEl = null;
    let rowEls = [];           // [{strip, tiles}]
    let builtRows = null;      // какие ленты уже нарисованы: меню обновляется часто, а постеры перечитывать незачем

    let items = [];
    let resume = [];
    let rows = [];
    let rowPos = [];           // выбранная плитка в каждой ленте
    let current = -1;
    let zone = 'tiles';        // tiles | resume | settings | row0 | row1…
    let tileIdx = 0;
    let resumeIdx = 0;
    let look = { effect: 'slide', background: 'glow', icons: {} };
    let shownBackground = null;
    let onPick = () => {};
    let opts = { onSettings: () => {}, onResume: () => {}, onRowItem: () => {}, onRowAll: () => {}, onClose: () => {} };

    function div(cls, parent, text) {
        const el = document.createElement('div');
        el.className = cls;
        if (text !== undefined) el.textContent = text;
        if (parent) parent.appendChild(el);
        return el;
    }

    function init(el, o) {
        container = el;
        opts = Object.assign(opts, o);
        container.innerHTML = '';
        // фон: картинка, поверх — свечение цветом раздела
        sceneEl = div('menu-scene', container);
        glowEl = div('menu-glow', container);
        div('menu-shade', container);

        pageEl = div('menu-page', container);
        const head = div('menu-head', pageEl);
        const logo = document.createElement('img');
        logo.src = 'icon.png';
        logo.alt = '';
        head.appendChild(logo);
        div('menu-brand', head, 'AssisTV');
        dateEl = div('menu-date', head);
        settingsEl = div('menu-settings', pageEl, '⚙  ' + I18n.t('home.settings'));
        settingsEl.addEventListener('click', () => { zone = 'settings'; activateFocused(); });

        stageEl = div('menu-stage', pageEl);
        emptyEl = div('menu-empty', pageEl, I18n.t('playlists.empty'));

        resumeEl = div('menu-resume', pageEl);
        div('menu-resume-title', resumeEl, I18n.t('menu.continue'));
        resumeRow = div('menu-resume-row', resumeEl);
        rowsEl = div('menu-rows', pageEl);
        hintEl = div('menu-hint', container);
    }

    const rowOf = z => (z.indexOf('row') === 0 ? Number(z.slice(3)) : -1);

    // ───────────────────────── Рисование ─────────────────────────

    /** Который по счёту плейлист своего вида: от этого цвет и значок по умолчанию. */
    function nthOfKind(i) {
        return items.slice(0, i).filter(it => it.kind === items[i].kind).length;
    }

    function fillIcon(el, i) {
        const it = items[i];
        const auto = MenuArt.autoIcon(it.kind, nthOfKind(i));
        const want = look.icons[it.name];
        if (want && MenuArt.ICON_IDS.indexOf(want) < 0) {
            // своя картинка лежит в аддоне: не открылась — обычный значок
            const img = document.createElement('img');
            img.alt = '';
            img.onerror = () => { el.innerHTML = MenuArt.iconSvg(auto); };
            img.src = want;
            el.innerHTML = '';
            el.appendChild(img);
        } else {
            el.innerHTML = MenuArt.iconSvg(want || auto);
        }
    }

    function build() {
        stageEl.innerHTML = '';
        tileEls = items.map((it, i) => {
            const c = MenuArt.colors(it.kind, nthOfKind(i));
            const el = div('menu-tile', stageEl);
            el.style.background = 'linear-gradient(145deg, ' + c[0] + ', ' + c[1] + ')';
            fillIcon(div('menu-icon', el), i);
            if (i === current) div('menu-open-mark', el, I18n.t('playlists.open'));
            div('menu-name', el, it.name);
            div('menu-sub' + (it.state === 'failed' ? ' failed' : ''), el,
                it.state === 'failed' ? I18n.t('playlists.failed') : it.state === 'building' ? I18n.t('playlists.building') : it.sub || '');
            div('menu-dim', el);
            div('menu-frame', el);
            el.addEventListener('click', () => { zone = 'tiles'; tileIdx = i; activateFocused(); });
            return el;
        });

        resumeRow.innerHTML = '';
        resumeEls = resume.map((r, i) => {
            const el = div('menu-card', resumeRow);
            const pic = div('menu-card-pic' + (r.poster ? ' poster' : ''), el);
            if (r.image) {
                const img = document.createElement('img');
                img.alt = '';
                img.onerror = () => { pic.innerHTML = MenuArt.iconSvg(r.poster ? 'film' : 'tv'); };
                img.src = r.image;
                pic.appendChild(img);
            } else {
                pic.innerHTML = MenuArt.iconSvg(r.poster ? 'film' : 'tv');
            }
            const text = div('menu-card-text', el);
            div('menu-card-title', text, r.title);
            div('menu-card-sub', text, r.sub || '');
            const bar = div('menu-card-bar', el);
            div('', bar).style.width = Math.round(Math.max(0, Math.min(1, r.progress || 0)) * 100) + '%';
            el.addEventListener('click', () => { zone = 'resume'; resumeIdx = i; activateFocused(); });
            return el;
        });

        buildRows();
        container.classList.toggle('has-rows', rows.length > 0);

        dateEl.textContent = AppClock.local(AppClock.now()).toLocaleDateString(I18n.language(), { weekday: 'long', day: 'numeric', month: 'long' });
        emptyEl.classList.toggle('hidden', items.length > 0);
        resumeEl.classList.toggle('hidden', !resume.length);
        container.classList.toggle('no-resume', !resume.length);
        container.classList.toggle('no-effects', look.effect === 'off');
        container.classList.toggle('cover', look.effect === 'cover');
        hintEl.textContent = I18n.t(!items.length ? 'playlists.hintEmpty' : resume.length ? 'menu.hintContinue' : 'menu.hint');
        paintScene();
        buildGlow();
    }

    function buildRows() {
        const key = JSON.stringify(rows);
        if (key === builtRows) return;
        builtRows = key;
        rowsEl.innerHTML = '';
        rowEls = rows.map((r, n) => {
            const box = div('menu-row', rowsEl);
            div('menu-row-title', box, r.title);
            const strip = div('menu-strip', box);
            const click = i => () => { zone = 'row' + n; rowPos[n] = i; activateFocused(); };
            const tiles = r.items.map((it, i) => {
                const el = div('menu-poster', strip);
                const pic = div('menu-poster-pic', el);
                const img = document.createElement('img');
                img.alt = '';
                img.onerror = () => { img.style.display = 'none'; };
                img.src = it.poster;
                pic.appendChild(img);
                if (it.rating) div('menu-poster-rating', pic, '★ ' + it.rating.toFixed(1));
                div('menu-poster-frame', pic);
                div('menu-poster-title', el, it.title);
                div('menu-poster-year', el, it.year ? String(it.year) : '');
                el.addEventListener('click', click(i));
                return el;
            });
            const all = div('menu-poster menu-poster-all', strip);
            const pic = div('menu-poster-pic', all);
            div('menu-poster-all-text', pic, I18n.t('vod.all'));
            div('menu-poster-frame', pic);
            all.addEventListener('click', click(r.items.length));
            return { strip, tiles: tiles.concat(all) };
        });
    }

    function paintRows() {
        const active = rowOf(zone);
        rowEls.forEach((r, n) => {
            const at = rowPos[n] || 0;
            r.tiles.forEach((el, i) => el.classList.toggle('focused', n === active && i === at));
            const max = Math.max(0, r.tiles.length * POSTER_STEP - (SCREEN_W - SIDE * 2));
            r.strip.style.transform = 'translate3d(' + -Math.max(0, Math.min(max, (at - 3) * POSTER_STEP)) + 'px, 0, 0)';
        });
        pageEl.style.transform = 'translate3d(0, ' + (active < 0 ? 0 : ROWS_AT - rowsEl.offsetTop) + 'px, 0)';
    }

    function paintScene() {
        if (shownBackground === look.background) return;
        shownBackground = look.background;
        const own = MenuArt.BACKGROUND_IDS.indexOf(look.background) < 0;
        const url = own ? look.background : MenuArt.backgroundUrl(look.background);
        sceneEl.style.backgroundImage = url ? 'url("' + url + '")' : 'none';
        container.classList.toggle('bg-off', look.background === 'off');
        container.classList.toggle('bg-picture', !!url);
    }

    /** Где стоит плитка i, когда выбрана tileIdx. */
    function placeTile(el, i) {
        const d = i - tileIdx;
        const focused = zone === 'tiles' && !d;
        if (look.effect === 'cover') {
            const side = d < 0 ? -1 : 1;
            const x = (SCREEN_W - TILE_W) / 2 + (d ? side * 130 : 0) + d * COVER_STEP;
            el.style.transform = 'translate3d(' + x + 'px, 0, ' + (d ? -260 : focused ? 60 : 0) + 'px) rotateY(' + (d ? -side * 42 : 0) + 'deg)';
            el.style.zIndex = String(50 - Math.abs(d));
            el.style.opacity = Math.abs(d) > 3 ? '0' : '';
            return;
        }
        const total = items.length * TILE_W + (items.length - 1) * GAP;
        const free = SCREEN_W - SIDE * 2;
        // помещаются все — ряд стоит по центру; нет — выбранная держится в центре, края ряда — у полей экрана
        let left = (SCREEN_W - total) / 2;
        if (total > free) {
            left = (SCREEN_W - TILE_W) / 2 - tileIdx * (TILE_W + GAP);
            left = Math.min(SIDE, Math.max(SCREEN_W - SIDE - total, left));
        }
        el.style.transform = 'translate3d(' + Math.round(left + i * (TILE_W + GAP)) + 'px, 0, 0) scale(' + (focused ? 1.08 : 1) + ')';
        el.style.zIndex = focused ? '2' : '1';
        el.style.opacity = '';
    }

    /**
     * Свечение: по слою на каждый цвет, нарисованы заранее. При листании меняется только прозрачность — рисовать
     * градиент на весь экран по каждому нажатию телевизору тяжело. Холст маленький, на экран его растягивает видеочип.
     */
    function buildGlow() {
        const colors = items.map((it, i) => MenuArt.colors(it.kind, nthOfKind(i))[0]);
        if (!colors.length) colors.push('#2f8cff');
        const key = colors.join();
        if (glowKey === key) return;
        glowKey = key;
        glowEl.innerHTML = '';
        const made = {};
        glowEls = colors.map(color => {
            if (made[color]) return made[color];
            const c = document.createElement('canvas');
            c.className = 'menu-glow-layer';
            c.width = 240;
            c.height = 135;
            const g = c.getContext('2d');
            const rgb = [1, 3, 5].map(p => parseInt(color.substr(p, 2), 16)).join(',');
            // cx, cy, радиусы (доли экрана), яркость
            [[0.72, 0, 0.63, 0.88, 0.55], [0.08, 1, 0.72, 0.78, 0.32]].forEach(e => {
                g.save();
                g.translate(e[0] * c.width, e[1] * c.height);
                g.scale(e[2] * c.width, e[3] * c.height);
                const grad = g.createRadialGradient(0, 0, 0, 0, 0, 1);
                grad.addColorStop(0, 'rgba(' + rgb + ',' + e[4] + ')');
                grad.addColorStop(1, 'rgba(' + rgb + ',0)');
                g.fillStyle = grad;
                g.fillRect(-1, -1, 2, 2);
                g.restore();
            });
            made[color] = c;
            glowEl.appendChild(c);
            return c;
        });
    }

    function paintGlow() {
        const on = glowEls[tileIdx] || glowEls[0];
        glowEls.forEach(el => el.classList.toggle('on', el === on));
    }

    function paintFocus() {
        tileEls.forEach((el, i) => {
            el.classList.toggle('focused', zone === 'tiles' && i === tileIdx);
            el.classList.toggle('chosen', i === tileIdx);
            placeTile(el, i);
        });
        resumeEls.forEach((el, i) => el.classList.toggle('focused', zone === 'resume' && i === resumeIdx));
        settingsEl.classList.toggle('focused', zone === 'settings');
        sceneEl.style.transform = 'translate3d(' + Math.round(-Math.min(tileIdx, 5) * PARALLAX) + 'px, 0, 0)';
        paintGlow();
        paintRows();
    }

    // ───────────────────────── Открыть / обновить ─────────────────────────

    function setLook(l) {
        look = Object.assign({}, look, l);
        if (isOpen()) { build(); paintFocus(); }
    }

    function fixFocus() {
        tileIdx = Math.max(0, Math.min(tileIdx, items.length - 1));
        resumeIdx = Math.max(0, Math.min(resumeIdx, resume.length - 1));
        rowPos = rows.map((r, n) => Math.min(rowPos[n] || 0, r.items.length));
        if (rowOf(zone) >= rows.length) zone = 'tiles';
        if (zone === 'resume' && !resume.length) zone = 'tiles';
        if (!items.length && zone === 'tiles') zone = resume.length ? 'resume' : 'settings';
    }

    /** keep — вернулись из фильма, выбранного в ленте: показать то же место, а не начало. */
    function open(data, pick, keep) {
        if (!container) return;
        items = data.items;
        resume = data.resume || [];
        rows = data.rows || [];
        current = data.current;
        onPick = pick;
        if (!keep) {
            zone = 'tiles';
            tileIdx = Math.max(0, data.current);
            resumeIdx = 0;
            rowPos = [];
        }
        fixFocus();
        container.classList.remove('hidden');
        document.body.classList.add('menu-open');
        // первый показ — без разлёта плиток из угла
        container.classList.add('still');
        build();
        paintFocus();
        void container.offsetWidth;
        container.classList.remove('still');
    }

    /** Список, счётчик каналов или «Продолжить» поменялись под открытым меню: выбранное остаётся выбранным. */
    function update(data) {
        const wasEmpty = !items.length;
        const chosen = items[tileIdx] && items[tileIdx].name;
        items = data.items;
        resume = data.resume || [];
        rows = data.rows || [];
        current = data.current;
        const at = items.findIndex(it => it.name === chosen);
        tileIdx = at >= 0 ? at : Math.max(0, wasEmpty ? data.current : tileIdx);
        if (wasEmpty && items.length) zone = 'tiles';
        fixFocus();
        container.classList.add('still');
        build();
        paintFocus();
        void container.offsetWidth;
        container.classList.remove('still');
    }

    function close() {
        if (!container) return;
        container.classList.add('hidden');
        document.body.classList.remove('menu-open');
        opts.onClose();
    }

    function isOpen() { return !!container && !container.classList.contains('hidden'); }
    function isEmpty() { return !items.length; }

    // ───────────────────────── Кнопки ─────────────────────────

    function moveHorizontal(delta) {
        if (zone === 'tiles') tileIdx = Math.max(0, Math.min(tileIdx + delta, items.length - 1));
        else if (zone === 'resume') resumeIdx = Math.max(0, Math.min(resumeIdx + delta, resume.length - 1));
        else if (rowOf(zone) >= 0) {
            const n = rowOf(zone);
            rowPos[n] = Math.max(0, Math.min((rowPos[n] || 0) + delta, rows[n].items.length));   // последняя — «Все»
        }
        paintFocus();
    }

    function moveVertical(delta) {
        const zones = ['settings'].concat(items.length ? ['tiles'] : [], resume.length ? ['resume'] : [], rows.map((r, n) => 'row' + n));
        zone = zones[Math.max(0, Math.min(zones.indexOf(zone) + delta, zones.length - 1))];
        paintFocus();
    }

    /** RETURN: из «Настроек», «Продолжить» и лент — к плиткам. false — уже на плитках, пора спрашивать про выход. */
    function back() {
        if (zone === 'tiles' || !items.length) return false;
        zone = 'tiles';
        paintFocus();
        return true;
    }

    function activateFocused() {
        if (zone === 'settings') opts.onSettings();
        else if (zone === 'resume') opts.onResume(resume[resumeIdx]);
        else if (rowOf(zone) >= 0) {
            const row = rows[rowOf(zone)];
            const item = row.items[rowPos[rowOf(zone)] || 0];
            if (item) opts.onRowItem(item);
            else opts.onRowAll(row.kind);
        } else if (items[tileIdx]) onPick(tileIdx);
    }

    return { init, setLook, open, update, close, isOpen, isEmpty, moveHorizontal, moveVertical, back, activateFocused };
})();

if (typeof module !== 'undefined') module.exports = { MainMenuUI };
