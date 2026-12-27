/**
 * Картинки главного меню (js/main-menu-ui.js): значки разделов и фоны. Всё рисуется здесь же (SVG), чтобы не
 * возить в пакете файлы и не зависеть от чужих лицензий. Свои картинки пользователь загружает на странице
 * аддона (ha-addon/epg_builder/menu-assets.js) — их значение в Настройках «asset:<id>».
 */
const MenuArt = (() => {
    const DOT = 'fill="currentColor" stroke="none"';
    // 64×64, линии цветом текста
    const ICONS = {
        tv: '<rect x="7" y="17" width="50" height="33" rx="5"/><path d="M22 57h20M23 7l9 10 9-10"/>',
        film: '<rect x="7" y="13" width="50" height="38" rx="5"/><path d="M18 13v38M46 13v38M7 26h11M7 38h11M46 26h11M46 38h11"/>',
        clapper: '<path d="M8 28h48v24a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4z"/><path d="M8 28l-1-8 46-10 2 9zM20 17l7 7M34 14l7 7"/>',
        series: '<rect x="7" y="25" width="50" height="31" rx="5"/><path d="M13 17h38M19 9h26"/><path d="M28 34l11 6.5-11 6.5z" ' + DOT + '/>',
        play: '<circle cx="32" cy="32" r="25"/><path d="M26 21l18 11-18 11z" ' + DOT + '/>',
        star: '<path d="M32 7l7.7 15.6 17.3 2.5-12.5 12.2 3 17.2L32 46.4l-15.5 8.1 3-17.2L7 25.1l17.3-2.5z"/>',
        heart: '<path d="M32 54S8 40 8 23a12.5 12.5 0 0 1 24-5 12.5 12.5 0 0 1 24 5c0 17-24 31-24 31z"/>',
        sport: '<circle cx="32" cy="32" r="25"/><path d="M32 21l10.5 7.6-4 12.4h-13l-4-12.4zM32 21V7M42.5 28.6L56 24M38.5 41l8 12M25.5 41l-8 12M21.5 28.6L8 24"/>',
        music: '<circle cx="17" cy="48" r="8"/><circle cx="47" cy="43" r="8"/><path d="M25 48V15l30-6v34M25 25l30-6"/>',
        kids: '<circle cx="32" cy="34" r="22"/><path d="M22 40c5 7 15 7 20 0M32 12c0-5 6-7 9-4"/><circle cx="24" cy="30" r="2.5" ' + DOT + '/><circle cx="40" cy="30" r="2.5" ' + DOT + '/>',
        news: '<path d="M8 12h38v36a6 6 0 0 0 6 6H14a6 6 0 0 1-6-6zM46 24h11v24a5 5 0 0 1-10 0"/><path d="M16 21h22v9H16zM16 38h22M16 45h15"/>',
        globe: '<circle cx="32" cy="32" r="25"/><path d="M7 32h50M32 7c9 7 13 16 13 25s-4 18-13 25c-9-7-13-16-13-25S23 14 32 7z"/>',
        nature: '<path d="M5 53l18-31 11 18 7-10 18 23z"/><circle cx="47" cy="15" r="6"/>',
        home: '<path d="M7 31L32 9l25 22M14 26v29h36V26"/><path d="M26 55V39h12v16"/>'
    };
    const ICON_IDS = Object.keys(ICONS);

    function iconSvg(id) {
        return '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">' + ICONS[id] + '</svg>';
    }

    /** Значок по умолчанию: ТВ — телевизор, первый источник фильмов — хлопушка, следующие — другие. */
    function autoIcon(kind, nth) {
        return kind === 'vod' ? ['clapper', 'series', 'film', 'play'][nth % 4] : ['tv', 'globe', 'star'][nth % 3];
    }

    /** Цвета раздела: [светлый, тёмный] — плитка и свечение фона. */
    const COLORS = {
        tv: [['#2f8cff', '#1743a6'], ['#17b3a6', '#0b5d66'], ['#5d7cff', '#2b2f9e']],
        vod: [['#ff7a45', '#a82a3c'], ['#a45cff', '#4f249f'], ['#e64c8d', '#7c1f63'], ['#e0a02c', '#8a4a12']]
    };
    function colors(kind, nth) { const c = COLORS[kind] || COLORS.tv; return c[nth % c.length]; }

    // одинаковая «случайность» при каждом запуске
    function random(seed) {
        let s = seed;
        return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    }

    const W = 2080, H = 1080;   // шире экрана: при листании фон чуть сдвигается
    const lin = (id, stops) => '<linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1">' +
        stops.map(s => '<stop offset="' + s[0] + '" stop-color="' + s[1] + '"/>').join('') + '</linearGradient>';
    const sky = (stops, body) => '<defs>' + lin('s', stops) + '</defs><rect width="' + W + '" height="' + H + '" fill="url(#s)"/>' + body;

    function dots(rnd, n, maxY) {
        let out = '';
        for (let i = 0; i < n; i++) {
            const big = rnd() > 0.93;
            out += '<circle cx="' + Math.round(rnd() * W) + '" cy="' + Math.round(rnd() * maxY) + '" r="' + (big ? 2.6 : 0.7 + rnd()).toFixed(1) +
                '" fill="#fff" opacity="' + (big ? 0.9 : 0.25 + rnd() * 0.5).toFixed(2) + '"/>';
        }
        return out;
    }

    function ridge(rnd, base, height, step, color) {
        let d = 'M0 ' + H + 'L0 ' + base;
        for (let x = 0; x <= W + step; x += step) d += 'L' + Math.round(x + (rnd() - 0.5) * step * 0.5) + ' ' + Math.round(base - rnd() * height);
        return '<path d="' + d + 'L' + (W + step) + ' ' + H + 'z" fill="' + color + '"/>';
    }

    const SCENES = {
        stars: () => sky([[0, '#070b1f'], [0.6, '#101a3d'], [1, '#1d2450']], dots(random(7), 260, H)),
        mountains: () => {
            const r = random(21);
            return sky([[0, '#0b1230'], [0.45, '#2a2a5e'], [0.72, '#8a4a6b'], [1, '#d98a5c']],
                dots(r, 90, 420) + '<circle cx="1530" cy="560" r="74" fill="#ffd9a8" opacity="0.85"/>' +
                ridge(r, 800, 260, 210, '#3a2f5c') + ridge(r, 900, 210, 160, '#221f44') + ridge(r, 1010, 170, 120, '#0f1026'));
        },
        waves: () => {
            let body = '';
            [['#14406e', 560], ['#0f5b7c', 680], ['#0c4467', 800], ['#082c4a', 920]].forEach(([c, y], i) => {
                const a = i % 2 ? -90 : 90;
                body += '<path d="M0 ' + y + 'C400 ' + (y - a) + ' 700 ' + (y + a) + ' 1040 ' + y + 'S1700 ' + (y - a) + ' ' + W + ' ' + y + 'V' + H + 'H0z" fill="' + c + '" opacity="0.8"/>';
            });
            return sky([[0, '#071426'], [1, '#0d2f55']], body);
        },
        city: () => {
            const r = random(33);
            const row = (color, minH, maxH, lit) => {
                let out = '';
                for (let x = -20; x < W;) {
                    const w = 70 + Math.round(r() * 90), h = minH + Math.round(r() * (maxH - minH));
                    out += '<rect x="' + x + '" y="' + (H - h) + '" width="' + w + '" height="' + h + '" fill="' + color + '"/>';
                    if (lit) for (let wy = H - h + 18; wy < H - 20; wy += 30) for (let wx = x + 12; wx < x + w - 16; wx += 24) {
                        if (r() > 0.68) out += '<rect x="' + wx + '" y="' + wy + '" width="9" height="13" fill="#ffd48a" opacity="' + (0.3 + r() * 0.5).toFixed(2) + '"/>';
                    }
                    x += w + (lit ? 8 : 0);
                }
                return out;
            };
            return sky([[0, '#080c1d'], [0.6, '#1d1f49'], [1, '#6b3a68']], dots(r, 80, 480) + row('#17183a', 260, 520, false) + row('#0b0d20', 120, 390, true));
        }
    };
    /** Порядок в Настройках; glow — свечение цветом раздела (рисует CSS), off — чёрный экран. */
    const BACKGROUND_IDS = ['glow', 'stars', 'mountains', 'waves', 'city', 'off'];

    const cache = {};
    /** Адрес картинки встроенного фона; у glow и off картинки нет — ''. */
    function backgroundUrl(id) {
        if (!SCENES[id]) return '';
        if (!cache[id]) {
            cache[id] = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H +
                '" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid slice">' + SCENES[id]() + '</svg>');
        }
        return cache[id];
    }

    return { ICON_IDS, BACKGROUND_IDS, iconSvg, autoIcon, colors, backgroundUrl };
})();

if (typeof module !== 'undefined') module.exports = { MenuArt };
