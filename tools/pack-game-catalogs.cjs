'use strict';

// Keep the authored tables readable. Their distribution copies store related values
// together so transport compression sees names, descriptions and numbers side by side.
const assignments = {
  'officers-data.js': /(window\.SENGOKU_OFFICERS\s*=\s*)(\[[\s\S]*?\])\s*;/g,
  'kamon.js': /(const (?:catalog|sources)\s*=\s*)(\[[\s\S]*?\])\s*;/g,
  'engine.js': /(const EXTRA_FACILITIES\s*=\s*)(\[[\s\S]*?\])\s*;/g
};

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const byteCount = value => Buffer.byteLength(JSON.stringify(value));

function commonKeys(values) {
  if (!values.length || !values.every(isRecord)) return null;
  const keys = Object.keys(values[0]);
  if (!keys.length || keys.includes('__proto__')) return null;
  const shape = JSON.stringify(keys);
  return values.every(value => JSON.stringify(Object.keys(value)) === shape) ? keys : null;
}

function packStringColumns(columns) {
  return '[' + columns.map(values => {
    const literal = JSON.stringify(values);
    // Store only delimiter-safe string columns this way. Empty entries and
    // Unicode remain exact; numeric and nested values retain their JSON form.
    if (!Array.isArray(values) || !values.length ||
        !values.every(value => typeof value === 'string' && !value.includes('|'))) return literal;
    let packed = JSON.stringify(values.join('|')) + '.split("|")';
    let prefix = values[0];
    for (const value of values) {
      let length = 0;
      while (length < prefix.length && prefix[length] === value[length]) length++;
      prefix = prefix.slice(0, length);
      if (!prefix) break;
    }
    if (prefix) {
      const prefixed = JSON.stringify(values.map(value => value.slice(prefix.length)).join('|')) +
        '.split("|").map(value=>' + JSON.stringify(prefix) + '+value)';
      if (Buffer.byteLength(prefixed) < Buffer.byteLength(packed)) packed = prefixed;
    }
    return Buffer.byteLength(packed) < Buffer.byteLength(literal) ? packed : literal;
  }).join(',') + ']';
}

function packRows(rows) {
  const keys = commonKeys(rows);
  // A small exceptional record is cheaper as a literal, and must not make the
  // preceding common roster lose its compression. Never invent absent keys.
  if (!keys || rows.length < 3) return JSON.stringify(rows);
  const columns = [];
  const dictionaries = [];
  const scalarColumns = new Map();
  const fields = [];
  for (const key of keys) {
    const values = rows.map(row => row[key]);
    // Only immutable scalar values may share columns. Each row's nested data
    // must retain its own identity even when it contains the same values.
    const scalar = values.every(value => value === null || typeof value !== 'object');
    if (scalar && values.every(value => Object.is(value, values[0]))) {
      fields.push(JSON.stringify(key) + ':' + JSON.stringify(values[0]));
      continue;
    }
    const signature = scalar ? JSON.stringify(values) : null;
    let access = scalarColumns.get(signature);
    if (!access) {
      const element = 'columns[' + columns.length + '][i]';
      let stored = values;
      access = element;
      if (values.every(value => typeof value === 'string')) {
        const unique = [...new Set(values)];
        const lookup = new Map(unique.map((value, index) => [value, index]));
        const indices = values.map(value => lookup.get(value));
        if (byteCount(unique) + byteCount(indices) + 24 < byteCount(values)) {
          access = 'dictionaries[' + dictionaries.length + '][' + element + ']';
          dictionaries.push(unique);
          stored = indices;
        }
      } else {
        const nestedKeys = commonKeys(values);
        if (nestedKeys) {
          stored = values.map(value => Object.values(value));
          access = '{' + nestedKeys.map((name, index) =>
            JSON.stringify(name) + ':' + element + '[' + index + ']').join(',') + '}';
        }
      }
      columns.push(stored);
      if (scalar) scalarColumns.set(signature, access);
    }
    fields.push(JSON.stringify(key) + ':' + access);
  }
  const each = columns.length ? 'columns[0].map(' : 'Array.from({length:' + rows.length + '},';
  const packed = '(function(){const dictionaries=' + packStringColumns(dictionaries) +
    ',columns=' + packStringColumns(columns) + ';return ' + each + '(value,i)=>({' +
    fields.join(',') + '}));})()';
  return Buffer.byteLength(packed) < byteCount(rows) ? packed : JSON.stringify(rows);
}

function packMixedRows(rows) {
  const groups = [];
  let group = [], previousShape;
  for (const row of rows) {
    const shape = isRecord(row) ? JSON.stringify(Object.keys(row)) : null;
    if (group.length && shape !== previousShape) {
      groups.push(packRows(group));
      group = [];
    }
    group.push(row);
    previousShape = shape;
  }
  if (group.length) groups.push(packRows(group));
  if (!groups.length) return '[]';
  // Consecutive groups keep roster order without an index map or global helper.
  return groups.length === 1 ? groups[0] : groups[0] + '.concat(' + groups.slice(1).join(',') + ')';
}

function packGameCatalog(file, source) {
  const assignment = assignments[file];
  if (!assignment) return source;
  return source.replace(assignment, (original, prefix, literal) => {
    let rows;
    try { rows = JSON.parse(literal); } catch { return original; }
    if (!Array.isArray(rows)) return original;
    const packed = packMixedRows(rows);
    return Buffer.byteLength(packed) < byteCount(rows) ? prefix + packed + ';' : original;
  });
}
module.exports = {packGameCatalog};
