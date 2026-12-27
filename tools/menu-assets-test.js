// Свои картинки главного меню (ha-addon/epg_builder/menu-assets.js). node tools/menu-assets-test.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const menuAssets = require('../ha-addon/epg_builder/menu-assets.js');
let ok = 0, bad = 0;
const check = (c, m) => { c ? ok++ : (bad++, console.log('FAIL', m)); };
const fails = (fn, code) => { try { fn(); return false; } catch (e) { return e.message === code; } };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'menu-assets-'));
const PNG = Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), Buffer.alloc(20)]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(20)]);
try {
    const store = menuAssets.create(dir);
    check(store.list().length === 0, 'сначала пусто');
    const a = store.add({ kind: 'icon', name: 'мяч.png', data: 'data:image/png;base64,' + PNG.toString('base64') });
    check(a.name === 'мяч' && a.kind === 'icon' && /^\/menu-assets\/[0-9a-f]{16}\.png$/.test(a.url), 'PNG с data: — имя без расширения, адрес');
    const b = store.add({ kind: 'background', name: '', data: JPG.toString('base64') });
    check(b.url.endsWith('.jpg') && b.name === '2', 'JPEG, без имени');
    const f = store.file(a.url.split('/').pop());
    check(f && f.mime === 'image/png' && f.body.equals(PNG), 'файл отдаётся как загружен');
    check(store.file('../index.json') === null && store.file('index.json') === null, 'чужой файл не отдаётся');
    check(fails(() => store.add({ kind: 'x', data: PNG.toString('base64') }), 'bad_kind'), 'bad_kind');
    check(fails(() => store.add({ kind: 'icon', data: Buffer.from('<svg onload="x()"/>').toString('base64') }), 'bad_image'), 'SVG не принимается');
    check(fails(() => store.add({ kind: 'icon' }), 'bad_image'), 'пусто не принимается');
    check(fails(() => store.add({ kind: 'icon', data: Buffer.concat([PNG, Buffer.alloc(store.MAX_BYTES)]).toString('base64') }), 'too_large'), 'too_large');
    const again = menuAssets.create(dir);
    check(again.list().length === 2, 'список переживает перезапуск');
    check(again.remove(a.id) && !again.remove(a.id) && again.list().length === 1, 'удаление');
    check(fs.readdirSync(path.join(dir, 'menu-assets')).length === 2, 'файл удалён с диска');
    for (let i = again.list().length; i < 40; i++) again.add({ kind: 'icon', name: 'n' + i, data: PNG.toString('base64') });
    check(fails(() => again.add({ kind: 'icon', data: PNG.toString('base64') }), 'too_many'), 'too_many');
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
console.log(`${ok} ok, ${bad} ошибок`);
process.exit(bad ? 1 : 0);
