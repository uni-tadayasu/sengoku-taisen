'use strict';

// Keep a conservative subset of the production cascade for the static title.
// A selector is excluded only when one of its required class/id/type names is
// absent from the title vocabulary. Conditional rules retain source order,
// specificity and declarations. This is not a generic purge of the game CSS:
// the complete stylesheet remains available for every gameplay screen.
const {splitTop} = require('./index-css-selectors.cjs');
const GROUP = /^@(?:media|supports|layer|container|document|-moz-document|scope|starting-style)\b/i;

function closing(text, start, open, close) {
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === '\\') { i++; continue; }
    if (text[i] === '"' || text[i] === "'") {
      const quote = text[i++];
      for (; i < text.length && text[i] !== quote; i++) if (text[i] === '\\') i++;
      continue;
    }
    if (text[i] === '/' && text[i + 1] === '*') { i = text.indexOf('*/', i + 2); if (i < 0) return -1; i++; continue; }
    if (text[i] === open) depth++;
    else if (text[i] === close && --depth === 0) return i;
  }
  return -1;
}

function vocabulary(html) {
  const source = html.slice(0, html.indexOf('<div id="app"'))
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
  const names = {classes: new Set(), ids: new Set(), tags: new Set(['html', 'body'])};
  for (const tag of source.match(/<[a-z][^>]*>/gi) || []) {
    names.tags.add(/^<([\w-]+)/.exec(tag)[1].toLowerCase());
    for (const [, attr, value] of tag.matchAll(/\s(class|id)=["']([^"']*)["']/g)) {
      const set = attr === 'class' ? names.classes : names.ids;
      for (const name of value.split(/\s+/)) if (name) set.add(name);
    }
  }
  // The initial decoration and error/progress rows are created by the small
  // loader. They must remain styled without starting any game module.
  for (const name of ['ambient-atmosphere', 'ambient-packet', 'ambient-packet-east', 'ambient-packet-west', 'ambient-packet-north',
    'sengoku-touch-locked', 'sengoku-tablet-portrait', 'sengoku-tablet-landscape', 'sengoku-short-viewport', 'sengoku-compact-input',
    'entry-load-feedback', 'entry-load-meter', 'entry-load-retry', 'entry-load-error', 'is-loading']) names.classes.add(name);
  names.ids.add('entry-load-feedback');
  return names;
}

function possible(selector, names) {
  // The gameplay DOM is deliberately absent from the title vocabulary, but
  // its pre-entry hiding rule is part of the title contract. Admit only this
  // guard, not #app generally: otherwise gameplay styling leaks into the
  // critical sheet. The guard stops matching when the title is left.
  if (/^html:not\(\.sengoku-game-ready\)\s+body\.at-title\s+#app$/.test(selector.trim())) return true;
  // Unknown escaping or namespace syntax is kept; conservative output is
  // preferable to dropping a valid browser selector.
  if (selector.includes('\\') || selector.includes('|') || selector.includes('/*')) return true;
  let typeAllowed = true;
  for (let i = 0; i < selector.length;) {
    const c = selector[i];
    if (/\s|[>+~]/.test(c)) { typeAllowed = true; i++; continue; }
    if (c === '[') { const end = closing(selector, i, '[', ']'); if (end < 0) return true; i = end + 1; typeAllowed = false; continue; }
    if (c === '.') {
      const token = /^\.([-\w]+)/.exec(selector.slice(i)); if (!token) return true;
      if (!names.classes.has(token[1])) return false;
      i += token[0].length; typeAllowed = false; continue;
    }
    if (c === '#') {
      const token = /^#([-\w]+)/.exec(selector.slice(i)); if (!token) return true;
      if (!names.ids.has(token[1])) return false;
      i += token[0].length; typeAllowed = false; continue;
    }
    if (c === ':') {
      const token = /^::?([-\w]+)/.exec(selector.slice(i)); if (!token) return true;
      i += token[0].length;
      if (selector[i] === '(') {
        const end = closing(selector, i, '(', ')'); if (end < 0) return true;
        // Positive alternatives need only one possible branch. Negative or
        // relational pseudo-classes do not require their argument to occur.
        if (['is', 'where', 'matches', '-webkit-any'].includes(token[1]) &&
            !splitTop(selector.slice(i + 1, end)).some(value => possible(value, names))) return false;
        i = end + 1;
      }
      typeAllowed = false; continue;
    }
    if (typeAllowed && /[a-zA-Z]/.test(c)) {
      const token = /^[\w-]+/.exec(selector.slice(i))[0];
      if (!names.tags.has(token.toLowerCase())) return false;
      i += token.length; typeAllowed = false; continue;
    }
    typeAllowed = false; i++;
  }
  return true;
}

function extractTitleCss(css, html) {
  const names = vocabulary(html);
  function visit(source) {
    let out = '', start = 0;
    for (let i = 0; i < source.length;) {
      if (source[i] === '"' || source[i] === "'") {
        const quote = source[i++]; for (; i < source.length && source[i] !== quote; i++) if (source[i] === '\\') i++;
        i++; continue;
      }
      if (source[i] === '/' && source[i + 1] === '*') { const end = source.indexOf('*/', i + 2); i = end < 0 ? source.length : end + 2; continue; }
      if (source[i] === '(' || source[i] === '[') { const end = closing(source, i, source[i], source[i] === '(' ? ')' : ']'); i = end < 0 ? source.length : end + 1; continue; }
      if (source[i] === ';') { out += source.slice(start, i + 1); start = ++i; continue; }
      if (source[i] !== '{') { i++; continue; }
      const end = closing(source, i, '{', '}');
      if (end < 0) throw Error('Unbalanced title stylesheet');
      const prelude = source.slice(start, i), leading = /^(?:\s|\/\*[\s\S]*?\*\/)*/.exec(prelude)[0], head = prelude.slice(leading.length);
      if (GROUP.test(head)) {
        const inner = visit(source.slice(i + 1, end));
        if (inner.trim()) out += prelude + '{' + inner + '}';
      } else if (head.startsWith('@')) {
        // Font declarations and animation names can be referenced indirectly
        // via inherited custom properties; retain them without guessing.
        out += source.slice(start, end + 1);
      } else {
        const selectors = splitTop(head).filter(selector => possible(selector, names));
        if (selectors.length) out += leading + selectors.join(',') + source.slice(i, end + 1);
      }
      start = i = end + 1;
    }
    return out + source.slice(start);
  }
  return visit(css);
}

// The launch screen displays only shipped text until the complete stylesheet
// is installed. Keep the matching portions of our locally generated font
// descriptors. Font files, family order and the gameplay cascade stay intact.
function compactTitleFontRanges(css, titleText) {
  const source = css + titleText;
  const glyphs = new Set(Array.from(source, ch => ch.codePointAt(0)));
  for (const match of source.matchAll(/&#(\d+);|&#x([0-9a-f]+);|\\u\{([0-9a-f]+)\}|\\u([0-9a-f]{4})|\\([0-9a-f]{1,6})/gi)) {
    glyphs.add(match[1] ? Number(match[1]) : parseInt(match.slice(2).find(Boolean), 16));
  }
  const points = [...glyphs].sort((a, b) => a - b);
  return css.replace(/@font-face\{[^{}]*\}/gi, face => {
    if (!face.includes('assets/fonts/soft-brush/')) return face;
    const ranges = /unicode-range:([^;}]+)/i.exec(face);
    if (!ranges) return face;
    const kept = ranges[1].split(',').filter(range => {
      const bounds = /^U\+([0-9a-f]+)(?:-([0-9a-f]+))?$/i.exec(range.trim());
      if (!bounds) return true;
      const first = parseInt(bounds[1], 16), last = parseInt(bounds[2] || bounds[1], 16);
      return points.some(point => point >= first && point <= last);
    });
    return kept.length ? face.replace(ranges[0], 'unicode-range:' + kept.join(',')) : '';
  });
}

module.exports = {extractTitleCss, vocabulary, possible, compactTitleFontRanges};
