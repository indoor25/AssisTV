/**
 * Регрессионный тест поиска канала по «голосовому» имени (js/channel-match.js).
 *   node tools/channel-match-test.js
 * channel-names.txt — имена каналов реального плейлиста в его порядке (порядок важен: из почти
 * равных кандидатов выбирается первый). Обновить: взять строки #EXTINF плейлиста после запятой.
 * Запускать после любой правки channel-match.js — все случаи должны быть OK.
 */
const fs = require('fs');
const path = require('path');
const M = require('../js/channel-match.js');
const channels = fs.readFileSync(path.join(__dirname, 'channel-names.txt'), 'utf8')
    .split('\n').map(s => s.trim()).filter(Boolean).map(name => ({ name }));

// [запрос, ожидаемый канал или null — не должен найти ничего]; '~a|b' — подходит любой из вариантов
const cases = [
    ['Первый канал HD', 'Первый канал HD'],
    ['первый канал', 'Первый канал'],
    ['перви канал', 'Первый канал'],
    ['перви канал hd', 'Первый канал HD'],
    ['первый канал эйч ди', 'Первый канал HD'],
    ['первый канал плюс четыре', 'Первый канал +4'],
    ['первого канала', 'Первый канал'],
    ['россия один', 'Россия 1'],
    ['росия 1', 'Россия 1'],
    ['россия двадцать четыре', 'Россия 24'],
    ['россия 24', 'Россия 24'],
    ['россия культура', 'Россия К'],
    ['дискавери', 'Discovery Channel'],
    ['дискавери ченел', 'Discovery Channel'],
    ['дискавери сайнс', 'Discovery Science PL'],
    ['вижу тв тысяча экшн', '~Viju TV1000 Action HD|Viju TV1000 Action'],
    ['виджу экшн', '~Viju TV1000 Action HD|Viju TV1000 Action'],
    ['нэшнл джиографик', '~National Geographic HD DE|National Geographic Wild'],
    ['энимал планет', '~Animal Planet|Animal Planet HD'],
    ['евроспорт', '~Eurosport 1|Eurosport 1 HD'],
    ['евроспорт два', '~Eurosport 2 HD UK|Eurosport 2 HD SE|Eurosport 2 HD orig'],
    ['тнт', 'ТНТ'],
    ['тнт четыре', 'ТНТ4'],
    ['тнт 4', 'ТНТ4'],
    ['нтв', 'НТВ'],
    ['россия один плюс четыре', 'Россия 1 +4'],
    ['первого канала плюс два', 'Первый канал +2'],
    ['матч футбол', 'Матч! Футбол 1'],
    ['viju tv1000', 'Viju TV1000'],
    ['вижу тв тысяча', '~Viju TV1000|Viju TV1000 HD'],
    ['включи пожалуйста первый канал', 'Первый канал'],
    ['спас', 'СПАС'],
    ['мульт', 'Мульт'],
    
    ['футбол', 'Футбол'],
    ['абракадабра', null],
    ['новости', null],
    ['стс', 'СТС'],
    ['рен тв', 'РЕН ТВ'],
    ['рен', 'РЕН ТВ'],
    ['пятница', 'Пятница!'],
    ['пятый канал', 'Пятый канал'],
    ['карусель', 'Карусель'],
    ['домашний', 'Домашний'],
    ['звезда', 'Звезда'],
    ['тв три', 'ТВ-3'],
    ['ю тв', 'Ю ТВ'],
    ['матч арена', 'Матч! Арена'],
    ['два на два', '2x2'],
    ['2x2', '2x2'],
    ['никелодеон', 'Nickelodeon'],
    ['картун нетворк', 'Cartoon Network HD'],
    ['мир двадцать четыре', 'Мир 24'],
    ['суббота', 'Суббота!'],
    ['дождь', 'Дождь'],
    ['хистори', '~History FHD|History HD|History 2 HD'],
    ['евроньюс', 'Euronews Россия'],
    ['перший', 'Перший UA'],
    ['один плюс один', '~1+1 Україна FHD UA|1+1 Марафон UA|1+1 International UA'],
    ['такого канала нет', null],
    ['погода', null],
    ['включи что-нибудь', null]
];

let fail = 0;
cases.forEach(([q, want]) => {
    const r = M.find(q, channels);
    const got = r.channel ? r.channel.name : null;
    const okSet = want && want[0] === '~' ? want.slice(1).split('|') : [want];
    const ok = okSet.includes(got);
    if (!ok) fail++;
    console.log((ok ? 'OK   ' : 'FAIL ') + q.padEnd(32) + ' → ' + String(got).padEnd(28) + ' ' + r.score +
        (ok ? '' : '   ждали: ' + want + '   варианты: ' + r.alternatives.join(' / ')));
});
// ── choose(): включить сразу или спросить, какой из нескольких ──
// [запросы (имя от ассистента, как услышано), ожидание]; массив — должен спросить, и эти варианты в вопросе есть
const voice = [
    ['Премьера', 'Вижу премьера'], ['TV1000 Премьера', 'Вижу премьера'], ['TV1000'], ['матч футбол'], ['матч футбол 2'],
    ['дискавери'], ['Discovery', 'дискавери'], ['евроспорт'], ['Eurosport'], ['Eurosport 1'], ['ProSieben', 'про си би'],
    ['CNN', 'си эн эн'], ['1-й'], ['такого канала нет'], ['Viju TV1000 HD orig']
];
const list = ['Первый канал', 'Viju TV1000 HD', 'Viju TV1000', 'Viju TV1000 HD orig', 'Viju TV1000 Русское HD', 'Viju TV1000 Action HD',
    'Viju+ Premiere HD', 'Viju+ Premiere HD orig', 'VF Премьера', 'Матч! Премьер', 'Матч! Футбол 1', 'Матч! Футбол 2', 'Матч! Футбол 2 HD',
    'Discovery Channel', 'Discovery Channel HD US', 'Discovery Science PL', 'Eurosport HD IN', 'Eurosport 1', 'Eurosport 1 HD DE',
    'Eurosport 2 HD', 'ProSieben HD DE', 'ProSieben Fun HD DE', 'CNN US', 'Шансон ТВ'].map(name => ({ name }));
const expect = [
    ['VF Премьера', 'Viju+ Premiere'], 'Viju+ Premiere HD', ['Viju TV1000', 'Viju TV1000 Русское'], ['Матч! Футбол 1', 'Матч! Футбол 2'],
    'Матч! Футбол 2', 'Discovery Channel', 'Discovery Channel', ['Eurosport 1', 'Eurosport 2'], ['Eurosport 1', 'Eurosport 2'], 'Eurosport 1',
    'ProSieben HD DE', 'CNN US', null, null, 'Viju TV1000 HD orig'
];
voice.forEach((q, i) => {
    const r = M.choose(q, list), want = expect[i];
    const ok = Array.isArray(want) ? !!r.options && want.every(w => r.options.includes(w)) : want ? !!r.channel && r.channel.name === want : !r.channel && !r.options;
    if (!ok) fail++;
    console.log((ok ? 'OK   ' : 'FAIL ') + q.join(' / ').padEnd(32) + ' → ' + (r.channel ? r.channel.name : r.options ? '? ' + r.options.join(' | ') : null));
});
// ответ на вопрос — вариант из него — включается без нового вопроса
const answered = M.choose('Eurosport', list, ['Eurosport', 'Eurosport 1']);
if (!answered.channel || answered.channel.name !== 'Eurosport HD IN') { fail++; console.log('FAIL ответ на вопрос', answered); }
// ассистент сам выбрал один из нескольких — всё равно спросить; после вопроса и при ясном имени — включить
const heardCases = [
    ['Матч! Футбол 1', 'матч футбол', [], null], ['Матч! Футбол 1', 'первый', ['Матч! Футбол 1', 'Матч! Футбол 2'], 'Матч! Футбол 1'],
    ['VF Премьера', 'вижу премьера', [], null], ['CNN US', 'си эн эн', [], 'CNN US'], ['Discovery Channel', 'дискавери', [], 'Discovery Channel'],
    ['Viju TV1000 Action HD', 'вижу тв тысяча экшн', [], 'Viju TV1000 Action HD'], ['Матч! Футбол 2', '', [], 'Матч! Футбол 2']
];
heardCases.forEach(([name, heard, offered, want]) => {
    const r = M.chooseHeard(name, heard, list, offered);
    const ok = want ? !!r.channel && r.channel.name === want : !!r.options && r.options.length > 1;
    if (!ok) fail++;
    console.log((ok ? 'OK   ' : 'FAIL ') + `${name} / «${heard}»`.padEnd(42) + ' → ' + (r.channel ? r.channel.name : '? ' + (r.options || []).join(' | ')));
});
const total = cases.length + voice.length + 1 + heardCases.length;
console.log(`\n${total - fail}/${total}`);
process.exitCode = fail ? 1 : 0;
