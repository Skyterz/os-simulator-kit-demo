/*
 * Shared by every page: language, theme, header, step player, announcements and downloads.
 * Everything the user types reaches the page through text nodes or .value, never as HTML.
 */
(function () {
  'use strict';

  const { config } = OSKit;
  const query = new URLSearchParams(location.search);
  const languages = OSKit.languages = {};
  const root = document.documentElement;
  const THEMES = ['system', 'light', 'dark'];
  const PAGES = [
    ['cpu', 'cpu-scheduling.html'], ['translation', 'address-translation.html'], ['paging', 'page-replacement.html'],
    ['disk', 'disk-scheduling.html'], ['allocation', 'file-allocation.html'], ['raid', 'raid.html']
  ];

  /* Storage can be blocked, for example in private windows or third-party iframes. The kit works without it. */
  const store = {
    get(key) { try { return localStorage.getItem('oskit.' + key); } catch (e) { return null; } },
    set(key, value) { try { localStorage.setItem('oskit.' + key, value); } catch (e) { /* not saved */ } }
  };
  const pick = (options, ...candidates) => candidates.find(c => options.includes(c));

  let theme = pick(THEMES, query.get('theme'), store.get('theme'), config.theme) || 'system';
  let language = config.languages[0];

  function applyTheme() {
    if (theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', theme);
  }
  applyTheme();
  if (query.get('embed') === '1') root.classList.add('is-embedded');

  /* Text */
  function t(key, params) {
    const own = languages[language] && languages[language].messages[key];
    const fallback = languages[config.languages[0]];
    const text = own !== undefined ? own : fallback && fallback.messages[key];
    if (text === undefined) return key;
    return text.replace(/\{(\w+)\}/g, (match, name) => (params && name in params ? params[name] : match));
  }
  const number = value => new Intl.NumberFormat(languages[language].locale, { maximumFractionDigits: 2, useGrouping: false }).format(value);
  const list = items => (items.length ? items.join(', ') : t('common.none'));

  function el(tag, attributes, ...children) {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attributes || {})) {
      if (typeof value === 'function') node.addEventListener(name, value);
      else if (value === true) node.setAttribute(name, '');
      else if (value !== false && value != null) node.setAttribute(name, value);
    }
    node.append(...children.flat().filter(c => c != null));
    return node;
  }

  function svg(tag, attributes, ...children) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attributes || {})) if (value != null) node.setAttribute(name, value);
    node.append(...children.flat());
    return node;
  }

  const ICONS = {
    first: 'M3 3h2v12H3zM15 3v12L6 9z', previous: 'M13 3v12L4 9z', next: 'M5 3l9 6-9 6z',
    play: 'M4 2l12 7-12 7z', pause: 'M4 3h4v12H4zM10 3h4v12h-4z'
  };
  const icon = name => svg('svg', { viewBox: '0 0 18 18', 'aria-hidden': 'true' }, svg('path', { d: ICONS[name] }));

  /* One polite live region. The delay keeps typing from flooding screen readers. */
  let live, liveTimer;
  function announce(text) {
    clearTimeout(liveTimer);
    liveTimer = setTimeout(() => { live.textContent = text; }, 500);
  }

  function downloadCSV(name, rows) {
    /* The byte order mark lets Excel read accents. */
    const url = URL.createObjectURL(new Blob(['\ufeff' + OSKit.rules.toCSV(rows)], { type: 'text/csv;charset=utf-8' }));
    const link = el('a', { href: url, download: name + '.csv' });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /*
   * Step player. onStep(index, fromUser) runs on every change; index goes from 0 (nothing done) to count.
   * Pages open with everything solved, so Play at the end starts over.
   */
  function player(container, onStep) {
    let index = 0, count = 0, timer = null;
    const counter = el('span', { class: 'player-count' });
    const button = (name, action) => el('button', { type: 'button', class: 'icon', click: action }, icon(name));
    const first = button('first', () => user(0));
    const previous = button('previous', () => user(index - 1));
    const play = el('button', { type: 'button', class: 'primary play', click: toggle });
    const next = button('next', () => user(index + 1));
    container.replaceChildren(el('div', { class: 'player-buttons' }, first, previous, play, next), counter);

    function user(to) { stop(); go(to, true); }
    function go(to, fromUser) {
      index = Math.max(0, Math.min(count, to));
      render();
      onStep(index, fromUser);
    }
    function stop() { clearInterval(timer); timer = null; render(); }
    function toggle() {
      if (timer) { stop(); return; }
      go(index >= count ? 0 : index + 1, true);
      timer = setInterval(() => {
        go(index + 1, true);
        if (index >= count) stop();
      }, 1400);
      render();
    }
    function render() {
      [[first, 'first'], [previous, 'previous'], [next, 'next']].forEach(([node, name]) => {
        node.setAttribute('aria-label', t('player.' + name));
        node.title = t('player.' + name);
      });
      /* aria-disabled keeps the focus on the button when the last step is reached. */
      first.setAttribute('aria-disabled', index === 0);
      previous.setAttribute('aria-disabled', index === 0);
      next.setAttribute('aria-disabled', index === count);
      play.replaceChildren(icon(timer ? 'pause' : 'play'), t(timer ? 'player.pause' : 'player.play'));
      counter.textContent = t('player.count', { index, count });
    }
    return {
      load(total) { stop(); count = total; go(total, false); },
      go: to => user(to),
      stop, render
    };
  }

  /* Header and static text */
  function buildHeader() {
    const header = document.querySelector('.kit-header');
    const here = document.body.dataset.page;
    const nav = el('nav', { class: 'kit-nav', id: 'kit-nav' },
      el('ul', null, PAGES.map(([id, href]) => el('li', null,
        el('a', { href, 'data-i18n': 'nav.' + id, 'aria-current': id === here ? 'page' : null }))),
        config.help ? el('li', null, el('a', { class: 'kit-help', 'data-i18n': 'header.help' })) : null));
    const menu = el('button', {
      type: 'button', class: 'kit-menu', 'data-i18n': 'header.simulators', 'aria-expanded': 'false', 'aria-controls': 'kit-nav',
      click() { menu.setAttribute('aria-expanded', nav.classList.toggle('is-open')); }
    });
    const languageSelect = el('select', {
      'data-i18n-label': 'header.language',
      change() { language = languageSelect.value; store.set('language', language); refresh(); }
    }, Object.keys(languages).map(code => el('option', { value: code, lang: code }, languages[code].name)));
    languageSelect.value = language;
    const themeSelect = el('select', {
      'data-i18n-label': 'header.theme',
      change() { theme = themeSelect.value; store.set('theme', theme); applyTheme(); }
    }, THEMES.map(id => el('option', { value: id, 'data-i18n': 'theme.' + id })));
    themeSelect.value = theme;
    header.append(el('div', { class: 'kit-header-inner' },
      el('a', { class: 'kit-name', href: 'index.html', 'data-i18n': 'kit.name' }),
      nav, menu, el('div', { class: 'kit-settings' }, languageSelect, themeSelect)));
  }

  function translatePage() {
    root.lang = language;
    document.querySelectorAll('[data-i18n]').forEach(node => { node.textContent = t(node.dataset.i18n); });
    document.querySelectorAll('[data-i18n-label]').forEach(node => { node.setAttribute('aria-label', t(node.dataset.i18nLabel)); });
    document.querySelector('.kit-nav').setAttribute('aria-label', t('header.simulators'));
    if (config.help) document.querySelector('.kit-help').href = config.help[language] || config.help[config.languages[0]];
  }

  let page = null;
  function refresh() {
    translatePage();
    if (page) page.render();
  }

  /* A language file that is missing or broken is skipped instead of stopping the page. */
  const base = document.currentScript.src.replace(/ui\/kit\.js.*$/, 'lang/');
  const loaded = Promise.all(config.languages.map(code => new Promise(resolve => {
    document.head.append(el('script', { src: base + code + '.js', load: resolve, error: resolve }));
  })));

  /* Each page calls start(create). create() runs once and returns {render}, which runs again on a language change. */
  function start(create) {
    document.addEventListener('DOMContentLoaded', () => loaded.then(() => {
      const available = Object.keys(languages);
      language = pick(available, query.get('lang'), store.get('language'), config.languages[0]) || available[0];
      live = el('div', { class: 'sr-only', 'aria-live': 'polite' });
      document.body.append(live);
      buildHeader();
      translatePage();
      page = create();
      refresh();
    }));
  }

  /* ---- Pieces used by more than one page ---- */

  const button = (text, click, className) => el('button', { type: 'button', click, class: className }, text);

  /* options: [[value, text], ...] */
  function radios(container, name, legend, options, current, onChange) {
    container.replaceChildren(el('legend', { class: 'sr-only' }, legend), ...options.map(([value, text]) =>
      el('label', null, el('input', { type: 'radio', name, value, checked: value === current, change: () => onChange(value) }), el('span', null, text))));
  }
  const modes = (current, onChange) =>
    radios(document.getElementById('modes'), 'mode', t('mode.label'), [['simulate', t('mode.simulate')], ['practice', t('mode.practice')]], current, onChange);

  function tools(actions) {
    document.getElementById('tools').replaceChildren(
      ...(actions.example ? [button(t('tool.example'), actions.example), button(t('tool.reset'), actions.reset)] : []),
      button(t('tool.csv'), actions.csv), button(t('tool.print'), () => window.print()));
  }

  /*
   * errors: [{id, label, error, params}]. Marks each field and lists the messages.
   * Empty fields are not mistakes yet: the page asks for them in the drawing area. Returns true if any was listed.
   */
  function showErrors(errors) {
    document.querySelectorAll('.sheet input[aria-invalid]').forEach(node => node.removeAttribute('aria-invalid'));
    const wrong = errors.filter(e => e.error !== 'empty' && e.error !== 'emptyList');
    const lines = wrong.map(e => {
      const field = document.getElementById(e.id);
      if (field) field.setAttribute('aria-invalid', 'true');
      return `${e.label}: ${t('error.' + e.error, e.params)}`;
    });
    const box = document.getElementById('errors');
    box.replaceChildren(...lines.map(line => el('li', null, line)));
    box.hidden = !lines.length;
    if (lines.length) announce(lines.join(' '));
    return lines.length > 0;
  }

  /* The list of every step. A click jumps to that step. */
  function stepList(texts, onPick) {
    document.getElementById('steps').replaceChildren(...texts.map((text, i) => el('li', null,
      el('button', { type: 'button', click: () => onPick(i + 1) }, el('span', null, String(i + 1)), el('span', null, text)))));
  }
  function markStep(k) {
    document.getElementById('steps').querySelectorAll('button').forEach((node, i) => {
      if (i === k - 1) node.setAttribute('aria-current', 'step');
      else node.removeAttribute('aria-current');
    });
  }

  /*
   * Table that compares every algorithm. metrics: [{key, label, best}] where best lists the winning ids.
   * rows: [{id, name, chart, values: [text, ...]}]
   */
  function compareTable(container, current, [nameLabel, chartLabel], metrics, rows) {
    container.replaceChildren(
      el('thead', null, el('tr', null, el('th', { scope: 'col' }, nameLabel), el('th', { scope: 'col', class: 'chart' }, chartLabel),
        metrics.map(m => el('th', { scope: 'col' }, m.label)))),
      el('tbody', null, rows.map(row => el('tr', { 'aria-current': row.id === current ? 'true' : null },
        el('th', { scope: 'row' }, row.name),
        el('td', { class: 'chart' }, row.chart),
        metrics.map((m, i) => {
          const best = m.best.includes(row.id);
          return el('td', { class: best ? 'best' : null }, row.values[i], best ? el('small', null, t('common.lowest')) : null);
        })))));
  }
  /* The ids whose value is the lowest. */
  function lowest(items, value) {
    const min = Math.min(...items.map(value));
    return items.filter(item => value(item) - min < 1e-9).map(item => item.id);
  }

  /*
   * Practice bar. exercise holds {checked, revealed, message}; actions are check(), toggle() and fresh().
   */
  function practiceBar(exercise, actions) {
    const bar = document.getElementById('practice-bar');
    bar.hidden = !exercise;
    if (!exercise) return;
    bar.replaceChildren(
      exercise.revealed ? '' : button(t('practice.check'), actions.check, 'primary'),
      button(t(exercise.revealed ? 'practice.hide' : 'practice.show'), () => {
        actions.toggle();
        bar.querySelector(exercise.revealed ? 'button' : 'button:nth-of-type(2)').focus();
      }),
      button(t('practice.new'), () => { actions.fresh(); announce(t('practice.ready')); }),
      el('p', { class: 'narration', id: 'practice-message' }, t('practice.hint')));
  }
  function practiceScore(grades) {
    const correct = grades.filter(g => g === 'correct').length;
    const missing = grades.filter(g => g === 'empty').length;
    const message = correct === grades.length ? t('practice.perfect')
      : t('practice.score', { correct, total: grades.length }) + (missing ? ' ' + t('practice.missing', { missing }) : '');
    document.getElementById('practice-message').textContent = message;
    announce(message);
  }

  /* An answer field with its mark. grade is null until the answers are checked, and is cleared by editing. */
  function answerBox(id, label, value, grade, onInput, attributes) {
    const box = el('input', {
      type: 'text', autocomplete: 'off', id: 'answer-' + id, inputmode: 'decimal', maxlength: 12,
      'aria-label': grade ? `${label}. ${t('practice.' + grade)}` : label,
      'aria-invalid': grade && grade !== 'correct' ? 'true' : null,
      input() {
        onInput(box.value);
        box.parentNode.className = 'mark';
        box.removeAttribute('aria-invalid');
        box.setAttribute('aria-label', label);
      },
      ...attributes
    });
    box.value = value || '';
    return el('span', { class: 'mark' + (grade ? (grade === 'correct' ? ' correct' : ' wrong') : '') }, box);
  }

  OSKit.kit = {
    t, number, list, el, svg, announce, downloadCSV, player, start,
    button, radios, modes, tools, showErrors, stepList, markStep, compareTable, lowest, practiceBar, practiceScore, answerBox
  };
})();
