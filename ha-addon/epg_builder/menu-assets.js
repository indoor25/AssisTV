/**
 * Свои картинки главного меню телевизора: значки разделов и фоны (страница аддона → «Картинки главного меню»).
 * Телевизор получает список (/menu-assets.json) и показывает их в Настройках рядом со встроенными.
 *
 * Хранятся в <DATA_DIR>/menu-assets: index.json и сами файлы. Размер под экран подгоняет браузер на странице,
 * здесь — только проверка: PNG, JPEG или WebP по содержимому. SVG не принимаем: он может нести скрипт.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const KINDS = ['icon', 'background'];
const MAX_BYTES = 3 * 1024 * 1024;
const MAX_ITEMS = 40;
const MIME = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

function typeOf(buf) {
    if (buf.length > 8 && buf.toString('latin1', 0, 8) === '\x89PNG\r\n\x1a\n') return 'png';
    if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
    if (buf.length > 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
    return null;
}

function create(dataDir) {
    const dir = path.join(dataDir, 'menu-assets');
    const indexFile = path.join(dir, 'index.json');
    let items = [];
    try { items = JSON.parse(fs.readFileSync(indexFile, 'utf8')); } catch (e) { /* ещё ничего не загружали */ }

    function save() {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(indexFile + '.tmp', JSON.stringify(items, null, 2));
        fs.renameSync(indexFile + '.tmp', indexFile);
    }

    const publicItem = a => ({ id: a.id, name: a.name, kind: a.kind, url: '/menu-assets/' + a.id + '.' + a.ext });

    return {
        MAX_BYTES,
        list: () => items.map(publicItem),
        /** data — base64 (можно с «data:…;base64,»). Ошибки: bad_kind, bad_image, too_large, too_many. */
        add({ kind, name, data }) {
            if (KINDS.indexOf(kind) < 0) throw new Error('bad_kind');
            const buf = Buffer.from(String(data || '').replace(/^data:[^,]*,/, ''), 'base64');
            if (buf.length > MAX_BYTES) throw new Error('too_large');
            const ext = typeOf(buf);
            if (!ext) throw new Error('bad_image');
            if (items.length >= MAX_ITEMS) throw new Error('too_many');
            const clean = String(name || '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 40);
            const item = { id: crypto.randomBytes(8).toString('hex'), name: clean || String(items.length + 1), kind, ext };
            fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(path.join(dir, item.id + '.' + ext), buf);
            items.push(item);
            save();
            return publicItem(item);
        },
        remove(id) {
            const item = items.find(a => a.id === id);
            if (!item) return false;
            items = items.filter(a => a !== item);
            save();
            try { fs.unlinkSync(path.join(dir, item.id + '.' + item.ext)); } catch (e) { /* уже нет */ }
            return true;
        },
        /** Файл по имени из адреса → {body, mime} | null. Имя ищется в списке, а не на диске — чужой путь не подставить. */
        file(name) {
            const item = items.find(a => a.id + '.' + a.ext === name);
            if (!item) return null;
            try { return { body: fs.readFileSync(path.join(dir, name)), mime: MIME[item.ext] }; } catch (e) { return null; }
        }
    };
}

module.exports = { create };
