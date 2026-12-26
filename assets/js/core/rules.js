/* Shared helpers with no DOM access: input validation, CSV, seeded random, grading. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.OSKit = root.OSKit || {}).rules = factory();
})(this, function () {
  'use strict';

  const MAX_SHOWN = 40;
  const shorten = text => (text.length > MAX_SHOWN ? text.slice(0, MAX_SHOWN) + '…' : text);

  /* Returns {value} or {error, params}. `error` is a key of the "errors" block in the language files. */
  function parseInteger(input, min, max) {
    const text = String(input == null ? '' : input).trim();
    const params = { value: shorten(text), min, max };
    if (text === '') return { error: 'empty', params };
    if (/^[+-]?\d+[.,]\d+$/.test(text)) return { error: 'decimal', params };
    if (/^-\d+$/.test(text)) {
      const negative = Number(text);
      if (min >= 0 && negative < 0) return { error: 'negative', params };
    }
    if (!/^[+-]?\d+$/.test(text)) return { error: 'notNumber', params };
    const value = Number(text);
    if (value < min || value > max) return { error: 'range', params };
    return { value: value === 0 ? 0 : value };
  }

  /* Whole numbers separated by commas, semicolons or spaces. Returns {values} or {error, params}. */
  function parseList(input, min, max, maxItems) {
    const text = String(input == null ? '' : input);
    if (text.trim() === '') return { error: 'emptyList', params: {} };
    /* A length check first, so that a huge paste is never split. */
    if (text.length > maxItems * 12) return { error: 'tooMany', params: { max: maxItems } };
    const tokens = text.split(/[\s,;]+/).filter(Boolean);
    if (!tokens.length) return { error: 'emptyList', params: {} };
    if (tokens.length > maxItems) return { error: 'tooMany', params: { max: maxItems } };
    const values = [];
    for (const token of tokens) {
      const parsed = parseInteger(token, min, max);
      if (parsed.error) return parsed;
      values.push(parsed.value);
    }
    return { values };
  }

  /* Numbers are written as they are. Text that a spreadsheet could run as a formula gets a leading apostrophe. */
  function csvCell(cell) {
    if (typeof cell === 'number') return String(cell);
    let text = String(cell == null ? '' : cell);
    if (/^[\s]*[=+\-@]/.test(text) || /^[\t\r]/.test(text)) text = "'" + text;
    return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  }
  const toCSV = rows => rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';

  /* mulberry32: the same seed always gives the same sequence. */
  function random(seed) {
    let state = seed >>> 0;
    return function () {
      state = (state + 0x6D2B79F5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const randomInt = (rng, min, max) => min + Math.floor(rng() * (max - min + 1));
  function shuffle(list, rng) {
    const copy = list.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = randomInt(rng, 0, i);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  /* 'correct' | 'wrong' | 'empty' | 'invalid'. Accepts a decimal point or a decimal comma. */
  function grade(answer, expected, tolerance) {
    const text = String(answer == null ? '' : answer).trim().replace(',', '.');
    if (text === '') return 'empty';
    if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(text)) return 'invalid';
    return Math.abs(Number(text) - expected) <= (tolerance || 0) + 1e-9 ? 'correct' : 'wrong';
  }

  return { parseInteger, parseList, toCSV, random, randomInt, shuffle, grade };
});
