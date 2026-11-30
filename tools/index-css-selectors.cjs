'use strict';

// Style engines file each rule under the id, class, attribute or tag of its
// rightmost compound selector, and only test rules filed under what an
// element actually has. A rightmost `:is(.a, .b, ...)` list names none of
// these, so the rule lands in the "every element" list and is tested on every
// element at every style recalculation. The game stylesheet had about 550 such
// selectors, which made most of the selector matching work on each screen.
//
// This distribution pass rewrites those selectors into equivalent forms that
// can be filed under a specific key. Matching, specificity, rule order, media
// and declarations stay exactly the same:
//
// 1. An argument that is a plain compound selector (tag, #id, .class, [attr],
//    common pseudo-classes) with the list's specificity is substituted
//    directly:  `p :is(.a, .b)` -> `p .a, p .b`.
// 2. Any other argument of `:is(L)` becomes `:where(arg):is(*, max)`, where
//    `max` is a plain argument with the list's maximum specificity. `:where()`
//    adds no specificity and matches exactly `arg`; `:is(*, max)` always
//    matches and restores the original specificity of the list.
//    Both keep forgiving parsing: an argument a browser cannot parse still
//    matches nothing, as it did inside the original list. Engines file a
//    single-argument `:where()` under its own rightmost compound.
// 3. `:where(L)` becomes one `:where(arg)` per argument (no specificity).
//
// Selectors whose rightmost compound already has a key, lists whose arguments
// have no key of their own, and anything this parser does not fully
// understand are left unchanged.

function skipString(s, i) {
  const quote = s[i++];
  while (i < s.length) {
    if (s[i] === '\\') { i += 2; continue; }
    if (s[i] === quote) return i + 1;
    i++;
  }
  return i;
}
function skipComment(s, i) {
  const end = s.indexOf('*/', i + 2);
  return end < 0 ? s.length : end + 2;
}
// Index after the bracket that closes s[i] ('(' or '['), honouring nesting,
// strings and escapes.
function closing(s, i) {
  let depth = 0;
  for (; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') { i++; continue; }
    if (c === '"' || c === "'") { i = skipString(s, i) - 1; continue; }
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') { depth--; if (!depth) return i + 1; }
  }
  return -1;
}
function splitTop(s, separator = ',') {
  const parts = [];
  let depth = 0, start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') { i++; continue; }
    if (c === '"' || c === "'") { i = skipString(s, i) - 1; continue; }
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (!depth && c === separator) { parts.push(s.slice(start, i)); start = i + 1; }
  }
  parts.push(s.slice(start));
  return parts;
}
const COMBINATOR = new Set([' ', '\n', '\t', '\r', '\f', '>', '+', '~']);
// Split a complex selector into [prefix, rightmost compound].
function rightmost(selector) {
  let depth = 0, last = 0;
  for (let i = 0; i < selector.length; i++) {
    const c = selector[i];
    if (c === '\\') { i++; continue; }
    if (c === '"' || c === "'") { i = skipString(selector, i) - 1; continue; }
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (!depth && COMBINATOR.has(c)) last = i + 1;
  }
  return [selector.slice(0, last), selector.slice(last)];
}

const IDENT = /^-?(?:[_a-zA-Z -￿]|\\[^\n])(?:[-\w -￿]|\\[^\n])*/;
const LEGACY_PSEUDO_ELEMENTS = new Set(['before', 'after', 'first-line', 'first-letter']);
// Tokenize one compound selector into its simple selectors. Returns null for
// anything unexpected so the caller leaves the selector unchanged.
function tokens(compound) {
  const list = [];
  let i = 0;
  if (compound[0] === '*') { list.push({kind: 'universal', text: '*'}); i = 1; }
  else {
    const tag = IDENT.exec(compound);
    if (tag) { list.push({kind: 'type', text: tag[0]}); i = tag[0].length; }
  }
  while (i < compound.length) {
    const c = compound[i];
    if (c === '#' || c === '.') {
      const name = IDENT.exec(compound.slice(i + 1));
      if (!name) return null;
      list.push({kind: c === '#' ? 'id' : 'class', text: c + name[0]});
      i += 1 + name[0].length;
    } else if (c === '[') {
      const end = closing(compound, i);
      if (end < 0) return null;
      list.push({kind: 'attribute', text: compound.slice(i, end)});
      i = end;
    } else if (c === ':') {
      const element = compound[i + 1] === ':';
      const start = i;
      i += element ? 2 : 1;
      const name = IDENT.exec(compound.slice(i));
      if (!name) return null;
      i += name[0].length;
      let argument = null;
      if (compound[i] === '(') {
        const end = closing(compound, i);
        if (end < 0) return null;
        argument = compound.slice(i + 1, end - 1);
        i = end;
      }
      const lower = name[0].toLowerCase();
      list.push({
        kind: element || (!argument && LEGACY_PSEUDO_ELEMENTS.has(lower)) ? 'pseudo-element' : 'pseudo-class',
        name: lower, argument, text: compound.slice(start, i)
      });
    } else return null;
  }
  return list;
}

function addSpecificity(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function compare(a, b) { return a[0] - b[0] || a[1] - b[1] || a[2] - b[2]; }
function maxSpecificity(list) {
  let best = [0, 0, 0];
  for (const selector of splitTop(list)) {
    const value = specificity(selector.trim());
    if (!value) return null;
    if (compare(value, best) > 0) best = value;
  }
  return best;
}
function compoundSpecificity(compound) {
  const list = tokens(compound);
  if (!list) return null;
  let total = [0, 0, 0];
  for (const token of list) {
    if (token.kind === 'id') total = addSpecificity(total, [1, 0, 0]);
    else if (token.kind === 'class' || token.kind === 'attribute') total = addSpecificity(total, [0, 1, 0]);
    else if (token.kind === 'type' || token.kind === 'pseudo-element') total = addSpecificity(total, [0, 0, 1]);
    else if (token.kind === 'pseudo-class') {
      if (token.name === 'where') continue;
      if (token.name === 'is' || token.name === 'not' || token.name === 'has' || token.name === 'matches' || token.name === '-webkit-any') {
        const inner = maxSpecificity(token.argument);
        if (!inner) return null;
        total = addSpecificity(total, inner);
      } else if (/^nth-(last-)?(child|of-type)$/.test(token.name) && /\bof\b/.test(token.argument || '')) {
        return null; // `of S` lists are rare; leave such selectors unchanged.
      } else total = addSpecificity(total, [0, 1, 0]);
    }
  }
  return total;
}
function compounds(selector) {
  const parts = [];
  let rest = selector.trim();
  while (rest) {
    const [prefix, last] = rightmost(rest);
    if (!last) return null;
    parts.unshift(last);
    rest = prefix.replace(/[\s>+~]+$/, '');
  }
  return parts;
}
function specificity(selector) {
  const list = compounds(selector);
  if (!list || !list.length) return null;
  let total = [0, 0, 0];
  for (const compound of list) {
    const value = compoundSpecificity(compound);
    if (!value) return null;
    total = addSpecificity(total, value);
  }
  return total;
}

// True when an engine can file this compound under an id, class, attribute or
// tag: directly, or through a single-argument :is()/:where() with such a key.
function keyed(compound) {
  const list = tokens(compound);
  if (!list) return false;
  return list.some(token => token.kind === 'id' || token.kind === 'class' || token.kind === 'attribute' || token.kind === 'type' ||
    (token.kind === 'pseudo-class' && (token.name === 'is' || token.name === 'where') && splitTop(token.argument).length === 1 && argumentKeyed(token.argument)));
}
function argumentKeyed(selector) {
  const [, last] = rightmost(selector.trim());
  return Boolean(last) && keyed(last);
}

// Pseudo-classes every target browser parses inside an ordinary selector
// list. Direct substitution leaves forgiving :is() parsing, so anything else
// uses the :where() form instead.
const PLAIN_PSEUDO = new Set(['hover', 'focus', 'focus-within', 'active', 'disabled', 'enabled', 'checked', 'first-child', 'last-child', 'only-child', 'first-of-type', 'last-of-type', 'only-of-type', 'empty', 'link', 'visited', 'required', 'optional', 'invalid', 'valid', 'read-only', 'read-write', 'placeholder-shown', 'root', 'target', 'indeterminate', 'default']);
const ATTRIBUTE = /^\[\s*[-\w]+\s*(?:[~|^$*]?=\s*(?:"[^"\\\n]*"|'[^'\\\n]*'|-?[_a-zA-Z][-\w]*)\s*(?:[iIsS]\s*)?)?\]$/;
function plain(compound, allowNot = true) {
  const list = tokens(compound);
  if (!list || !list.length) return false;
  return list.every(token => {
    if (token.kind === 'type') return /^[a-zA-Z][-\w]*$/.test(token.text);
    if (token.kind === 'id' || token.kind === 'class') return /^[#.]-?[_a-zA-Z][-\w]*$/.test(token.text);
    if (token.kind === 'attribute') return ATTRIBUTE.test(token.text);
    if (token.kind !== 'pseudo-class') return false;
    if (token.argument === null) return PLAIN_PSEUDO.has(token.name);
    if (token.name === 'not' && allowNot) return splitTop(token.argument).every(part => plain(part.trim(), false));
    if (/^nth-(last-)?(child|of-type)$/.test(token.name)) return /^\s*(?:odd|even|[-+]?\d*n?(?:\s*[-+]\s*\d+)?)\s*$/.test(token.argument);
    return false;
  });
}

// Rewrite one complex selector into one or more equivalent selectors.
function indexSelector(selector, stats) {
  const text = selector.trim();
  const [prefix, compound] = rightmost(text);
  const list = tokens(compound);
  if (!list || keyed(compound)) return [selector];
  for (let index = 0; index < list.length; index++) {
    const token = list[index];
    if (token.kind !== 'pseudo-class' || (token.name !== 'is' && token.name !== 'where')) continue;
    const args = splitTop(token.argument).map(arg => arg.trim());
    if (args.length < 2 || args.some(arg => !arg || !argumentKeyed(arg))) continue;
    const before = list.slice(0, index).map(item => item.text).join('');
    const after = list.slice(index + 1).map(item => item.text).join('');
    const where = token.name === 'where';
    const scores = args.map(specificity);
    if (scores.some(score => !score)) { stats.unparsed++; return [selector]; }
    const top = scores.reduce((best, score) => compare(score, best) > 0 ? score : best, [0, 0, 0]);
    const plainArgs = args.map(arg => plain(arg));
    // The anchor restores the list's specificity, so every target browser must
    // parse it: plain compounds joined by ordinary combinators.
    const anchor = where ? null : args.find((arg, i) => compare(scores[i], top) === 0 && (compounds(arg) || []).every(part => plain(part)));
    if (!where && !anchor) { stats.unanchored++; return [selector]; }
    const result = args.map((arg, i) => {
      if (!where && plainArgs[i] && compare(scores[i], top) === 0) {
        // A type selector must start the compound; `*` adds nothing.
        const head = before.replace(/^\*/, '');
        const type = /^[a-zA-Z][-\w]*/.exec(arg);
        return type ? prefix + type[0] + head + arg.slice(type[0].length) + after : prefix + head + arg + after;
      }
      if (where) return prefix + before + ':where(' + arg + ')' + after;
      if (compare(scores[i], top) === 0) return prefix + before + ':is(' + arg + ')' + after;
      return prefix + before + ':where(' + arg + '):is(*,' + anchor + ')' + after;
    });
    stats.selectors++;
    stats.added += result.length - 1;
    return result;
  }
  return [selector];
}

// Visit every style rule, recursing into conditional group rules. Keyframes,
// font faces and other at-rule blocks are copied unchanged.
const GROUP = /^@(?:media|supports|layer|container|document|-moz-document|scope|starting-style)\b/i;
function walk(css, rewrite) {
  let out = '', i = 0;
  while (i < css.length) {
    let j = i, depth = 0;
    while (j < css.length) {
      const c = css[j];
      if (c === '"' || c === "'") { j = skipString(css, j); continue; }
      if (c === '/' && css[j + 1] === '*') { j = skipComment(css, j); continue; }
      if (c === '\\') { j += 2; continue; }
      if (c === '(' || c === '[') depth++;
      else if (c === ')' || c === ']') depth--;
      else if (!depth && (c === '{' || c === ';' || c === '}')) break;
      j++;
    }
    const prelude = css.slice(i, j);
    if (j >= css.length) { out += prelude; break; }
    if (css[j] !== '{') { out += prelude + css[j]; i = j + 1; continue; }
    let end = j, level = 0;
    while (end < css.length) {
      const c = css[end];
      if (c === '"' || c === "'") { end = skipString(css, end); continue; }
      if (c === '/' && css[end + 1] === '*') { end = skipComment(css, end); continue; }
      if (c === '\\') { end += 2; continue; }
      if (c === '{') level++;
      else if (c === '}' && --level === 0) { end++; break; }
      end++;
    }
    const head = prelude.replace(/^(?:\s|\/\*[\s\S]*?\*\/)*/, '');
    if (head.startsWith('@')) out += GROUP.test(head) ? prelude + '{' + walk(css.slice(j + 1, end - 1), rewrite) + '}' : prelude + css.slice(j, end);
    else out += rewrite(prelude) + css.slice(j, end);
    i = end;
  }
  return out;
}

function indexCssSelectors(css) {
  const stats = {selectors: 0, added: 0, unparsed: 0, unanchored: 0};
  const output = walk(css, prelude => {
    // Keep leading (license) comments; leave a selector containing a comment
    // untouched rather than guessing its scope.
    const leading = /^(?:\s|\/\*[\s\S]*?\*\/)*/.exec(prelude)[0];
    if (prelude.slice(leading.length).includes('/*')) return prelude;
    const selectors = splitTop(prelude.slice(leading.length));
    const rewritten = [];
    let changed = false;
    for (const selector of selectors) {
      const result = indexSelector(selector, stats);
      if (result.length !== 1 || result[0] !== selector) changed = true;
      rewritten.push(...result);
    }
    return changed ? leading + rewritten.join(',') : prelude;
  });
  return {css: output, stats};
}

module.exports = {indexCssSelectors, specificity, splitTop, rightmost, keyed, plain, walk};
