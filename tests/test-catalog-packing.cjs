'use strict';

// Distribution packing must not widen ordinary officers into noble/reward
// records, reorder them, or share a mutable nested value between two rows.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {gzipSync} = require('node:zlib');
const {packGameCatalog} = require('../tools/pack-game-catalogs.cjs');
const root = path.join(__dirname, '..');
const plain = value => JSON.parse(JSON.stringify(value));
function evaluate(source) {
  const context = {window:{}};
  vm.runInNewContext(source, context);
  return context.window;
}
function compare(rows) {
  const source = 'window.SENGOKU_OFFICERS=' + JSON.stringify(rows) + ';';
  const packed = packGameCatalog('officers-data.js', source);
  const actual = evaluate(packed).SENGOKU_OFFICERS;
  assert.deepEqual(plain(actual), rows);
  actual.forEach((row, index) => assert.deepEqual(Object.keys(row), Object.keys(rows[index])));
  return {actual, source, packed};
}

const base = Array.from({length:40}, (_, i) => ({
  id:'officer-' + i, name:'領主' + i, title:'城下町を守る領主',
  clan:i % 2 ? '織田家' : '徳川家', rank:'S',
  lead:80, valor:80, intellect:80, politics:80,
  description:'育成・配置・進軍の保存形式を保持する。',
  cost:{gold:100,rice:100}, references:['same-source']
}));
const nobles = Array.from({length:12}, (_, i) => ({...base[i], id:'noble-' + i, courtNoble:true, house:'近衛家'}));
const reward = {...base[0], id:'reward', cloisteredReward:true};
const mixed = compare([...base, ...nobles, reward, ...base.slice(0,4)]);
assert(mixed.packed.length < mixed.source.length / 2, 'A special roster row must not disable packing of ordinary officers.');
assert(!Object.hasOwn(mixed.actual[0], 'courtNoble'));
assert(!Object.hasOwn(mixed.actual[base.length], 'cloisteredReward'));
assert(!Object.hasOwn(mixed.actual[base.length + nobles.length], 'courtNoble'));
assert.equal(new Set(mixed.actual.map(row => row.cost)).size, mixed.actual.length);
assert.equal(new Set(mixed.actual.map(row => row.references)).size, mixed.actual.length);
mixed.actual[0].cost.gold = 999;
mixed.actual[0].references.push('changed');
assert.equal(mixed.actual[1].cost.gold, 100);
assert.deepEqual(plain(mixed.actual[1].references), ['same-source']);

const constants = compare(Array.from({length:20}, () => ({
  longName:'常に同じ値の列でも行数と個々のオブジェクトを保持',
  enabled:true, level:100, optional:null
})));
assert.equal(constants.actual.length,20);
assert.equal(new Set(constants.actual).size,20);
assert(constants.packed.length < constants.source.length);
compare([{id:'one'}, {id:'two',optional:null}, {id:'three'}]);
compare([]);
const escaped = ['', 'plain', 'with|delimiter', 'quote"backslash\\', '\n\r\t', '𠮷野🌸', '\ud800', 'end'];
const stringColumns = compare(Array.from({length:80}, (_, i) => ({
  id:'common-officer-prefix-' + i,
  url:'assets/kamon/unchanged-source-' + i + '.svg',
  leadingEmpty:i === 0 ? '' : '城' + i,
  trailingEmpty:i === 79 ? '' : '領主' + i,
  text:escaped[i % escaped.length],
  nested:[escaped[i % escaped.length]],
  count:i,
  active:i % 2 === 0,
  optional:null
})));
assert.match(stringColumns.packed, /\.split\("\|"\)\.map\(value=>/, 'Long shared prefixes are stored once.');
assert.equal(new Set(stringColumns.actual.map(row => row.nested)).size,80);
const short = compare([{id:'a'}, {id:'b'}, {id:'c'}]);
assert(!short.packed.includes('.split('), 'Small columns keep the cheaper literal representation.');
const untouched = "window.SENGOKU_OFFICERS=[{id:'not-json',get live(){return 1}}];";
assert.equal(packGameCatalog('officers-data.js', untouched), untouched);
assert.equal(packGameCatalog('unrelated.js', mixed.source), mixed.source);

const source = fs.readFileSync(path.join(root, 'officers-data.js'), 'utf8');
const packed = packGameCatalog('officers-data.js', source);
const before = evaluate(source), after = evaluate(packed);
assert.deepEqual(plain(after), plain(before), 'Every roster record, metadata field and rank remains identical.');
const rows = after.SENGOKU_OFFICERS;
assert.equal(rows.length,282);
assert.equal(rows.filter(row => row.courtNoble).length,24);
assert.equal(rows.filter(row => row.cloisteredReward).length,1);
assert.equal(rows.filter(row => row.secondaryReward).length,1);
rows.forEach((row,i)=>assert.deepEqual(Object.keys(row),Object.keys(before.SENGOKU_OFFICERS[i])));
assert(Buffer.byteLength(packed) < Buffer.byteLength(source) / 2);
assert(gzipSync(packed).length < gzipSync(source).length);
console.log(JSON.stringify({sourceBytes:Buffer.byteLength(source),packedBytes:Buffer.byteLength(packed),gzipSource:gzipSync(source).length,gzipPacked:gzipSync(packed).length}));
for (const file of ['kamon.js','engine.js']) {
  const source = fs.readFileSync(path.join(root,file),'utf8');
  const before = evaluate(source), after = evaluate(packGameCatalog(file,source));
  if (file === 'kamon.js') {
    assert.deepEqual(plain(after.SengokuKamon.entries()),plain(before.SengokuKamon.entries()));
    assert.deepEqual(plain(after.SengokuKamon.getSources()),plain(before.SengokuKamon.getSources()));
  } else assert.deepEqual(plain(after.SENGOKU_DATA),plain(before.SENGOKU_DATA));
}
console.log('PASS mixed roster packing, exact optional fields, original order, constant columns, Unicode/delimiter-safe strings, independent nested data and all production officer/crest/facility catalogs.');
