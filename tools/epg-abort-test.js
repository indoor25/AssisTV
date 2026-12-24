/**
 * Обрыв соединения во время загрузки EPG должен дать обычную ошибку сборки, а не уронить весь аддон.
 * Запуск: node tools/epg-abort-test.js
 */
const http = require('http');
const zlib = require('zlib');
const crypto = require('crypto');
const { loadEpg } = require('../ha-addon/epg_builder/build.js');

// случайные названия — чтобы gzip не сжал файл в один кусок
let xml = '<?xml version="1.0"?><tv><channel id="1"><display-name>Test</display-name></channel>';
for (let i = 0; i < 20000; i++) xml += `<channel id="c${i}"><display-name>${crypto.randomBytes(40).toString('hex')}</display-name></channel>`;
xml += '</tv>';
const plain = Buffer.from(xml);
const gz = zlib.gzipSync(plain);

const server = http.createServer((req, res) => {
    const body = req.url.includes('gz') ? gz : plain;
    res.writeHead(200, { 'Content-Length': body.length });
    if (req.url.includes('ok')) return res.end(body);
    res.write(body.subarray(0, body.length >> 1), () => setTimeout(() => res.destroy(), 100));
});

let failed = 0;
const check = (name, ok, extra) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`); if (!ok) failed++; };

const timer = setTimeout(() => { console.log('FAIL загрузка зависла'); process.exit(1); }, 20000);
server.listen(0, '127.0.0.1', async () => {
    const base = `http://127.0.0.1:${server.address().port}/`;
    const load = p => loadEpg({ epgUrls: [base + p], log: () => {} }).then(epg => ({ epg }), err => ({ err }));
    for (const p of ['cut.gz', 'cut.xml']) {
        const r = await load(p);
        check(`${p}: обрыв — ошибка загрузки, процесс жив`, !!r.err, r.err && r.err.message);
    }
    for (const p of ['ok.gz', 'ok.xml']) {
        const r = await load(p);
        const n = r.epg ? Object.keys(r.epg.epgChannels).length : 0;
        check(`${p}: целый файл разобран`, n === 20001, r.err ? r.err.message : `${n} каналов`);
    }
    clearTimeout(timer);
    server.close();
    server.closeAllConnections();
    process.exitCode = failed ? 1 : 0;
});
