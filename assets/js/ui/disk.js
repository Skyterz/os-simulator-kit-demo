/* Disk scheduling page. The algorithms are in core/disk.js. */
OSKit.kit.start(function () {
  'use strict';

  const { t, el, svg, announce, lowest, answerBox } = OSKit.kit;
  const { disk, rules, kit } = OSKit;
  const $ = id => document.getElementById(id);
  const FIELDS = ['last', 'head', 'requests'];
  const EXAMPLE = { last: '199', head: '50', requests: '82, 170, 43, 140, 24, 16, 190' };
  const usesDirection = id => id !== 'fcfs' && id !== 'sstf';

  let mode = 'simulate';
  let algorithm = 'scan';
  let direction = 'up';
  let text = { ...EXAMPLE };
  let practice = null;
  let input = null;    /* {last, head, requests, direction}, or null */
  let result = null;
  let shown = 0;       /* moves on screen */

  const isPractice = () => mode === 'practice';
  const isHidden = () => isPractice() && !practice.revealed;
  const name = id => t('disk.name.' + id);
  const solve = id => disk.schedule(id, input.requests, input.head, input.last, input.direction);
  const player = kit.player($('player'), draw);

  function render() {
    $('intro').textContent = t(isPractice() ? 'disk.introPractice' : 'disk.intro');
    kit.tools({ example: !isPractice() && (() => setText(EXAMPLE)), reset: () => setText({ last: EXAMPLE.last, head: '', requests: '' }), csv: exportCSV });
    kit.modes(mode, value => {
      mode = value;
      if (isPractice() && !practice) newExercise();
      render();
    });
    kit.radios($('algorithms'), 'algorithm', t('common.algorithm'), disk.IDS.map(id => [id, name(id)]), algorithm, value => {
      algorithm = value;
      if (practice) Object.assign(practice, { answers: {}, checked: false, revealed: false });
      renderPracticeBar();
      update();
    });
    kit.radios($('direction'), 'direction', t('disk.direction'), [['up', t('disk.up')], ['down', t('disk.down')]], isPractice() ? practice.direction : direction, value => {
      direction = value;
      update();
    });
    $('direction').disabled = isPractice();
    const sample = child => svg('svg', { width: 30, height: 14, 'aria-hidden': 'true' }, child);
    $('legend').replaceChildren(
      el('span', null, sample(svg('circle', { class: 'stop', cx: 15, cy: 7, r: 5 })), t('disk.request')),
      el('span', null, sample(svg('rect', { class: 'stop edge', x: 10, y: 2, width: 10, height: 10 })), t('disk.edge')),
      el('span', null, sample(svg('line', { class: 'move jump', x1: 1, y1: 7, x2: 29, y2: 7 })), t('disk.jump')));
    fillFields();
    renderPracticeBar();
    update();
  }

  function fillFields() {
    const shownText = isPractice() ? { last: practice.last, head: practice.head, requests: practice.requests.join(', ') } : text;
    FIELDS.forEach(id => { $(id).value = shownText[id]; $(id).readOnly = isPractice(); });
  }
  function setText(value) { text = { ...value }; fillFields(); update(); }
  FIELDS.forEach(id => $(id).addEventListener('input', () => { text[id] = $(id).value; update(); }));

  function update() {
    $('rule').textContent = t('disk.rule.' + algorithm);
    $('direction').hidden = !usesDirection(algorithm);
    let errors = [];
    if (isPractice()) input = practice;
    else {
      const checked = disk.validate(text);
      errors = checked.errors;
      input = errors.length ? null : { ...checked, direction };
    }
    const listed = kit.showErrors(errors.map(e => ({ ...e, id: e.field, label: t('disk.field.' + e.field) })));
    if (!input && !listed) announce(t('disk.blank'));
    result = input && solve(algorithm);

    const visible = Boolean(result) && !isHidden();
    ['player-bar', 'compare-section', 'steps-section', 'legend'].forEach(id => { $(id).hidden = !visible; });
    if (!visible) { player.stop(); draw(0); return; }
    renderComparison();
    kit.stepList(result.stops.slice(1).map((_, i) => describe(i + 1)), player.go);
    player.load(result.stops.length - 1);
  }

  function describe(i) {
    const stop = result.stops[i];
    const from = result.stops[i - 1].at;
    const parts = [t('disk.step.move', { from, to: stop.at, distance: stop.distance })];
    if (stop.jump) parts.push(t('disk.step.jump'));
    else if (stop.kind === 'edge') parts.push(t('disk.step.edge'));
    else if (stop.distance === 0) parts.push(t('disk.step.same'));
    else if (usesDirection(algorithm)) parts.push(t(stop.at > from ? 'disk.step.up' : 'disk.step.down'));
    else parts.push(t('disk.step.' + algorithm));
    return parts.join(' ');
  }

  function draw(k, fromUser) {
    shown = k;
    renderWorksheet();
    if (!result || isHidden()) return;
    const words = !fromUser ? t('disk.summary', { name: name(algorithm), total: result.total, count: input.requests.length })
      : k ? describe(k) : t('disk.start', { head: input.head });
    $('narration').textContent = words;
    announce(words);
    kit.markStep(fromUser ? k : 0);
  }

  /* Cylinder numbers on the axis: round steps, plus the last cylinder. */
  function ticks(last) {
    let step = 1;
    for (let power = 1; last / step > 8; power *= 10) step = [1, 2, 5].map(n => n * power).find(n => last / n <= 8) || step;
    const marks = [];
    for (let v = 0; v < last - step * 0.5; v += step) marks.push(v);
    return marks.concat(last);
  }

  function renderWorksheet() {
    const visible = result && !isHidden();
    $('answers').hidden = !isHidden();
    if (isHidden()) renderAnswers();
    $('worksheet').hidden = isHidden();
    const stops = visible ? result.stops : [];
    const row = 38;
    const cell = (i, value) => (i <= shown ? String(value) : '');
    const className = i => (visible && shown < stops.length - 1 && i === shown ? 'now' : null);
    let running = 0;

    $('order').replaceChildren(
      el('thead', null, el('tr', null, el('th', { scope: 'col' }, t('disk.stop')), el('th', { scope: 'col' }, t('disk.cylinder')))),
      el('tbody', null, stops.map((s, i) => el('tr', { class: className(i) }, el('td', null, i ? String(i) : t('disk.first')), el('td', { class: 'pid' }, cell(i, s.at))))));
    $('results').replaceChildren(
      el('thead', null, el('tr', null, el('th', { scope: 'col', class: 'pid' }, t('disk.cylinder')), el('th', { scope: 'col' }, t('disk.move')), el('th', { scope: 'col' }, t('disk.running')))),
      el('tbody', null, stops.map((s, i) => {
        running += s.distance;
        return el('tr', { class: className(i) }, el('th', { scope: 'row', class: 'pid' }, cell(i, s.at)), el('td', null, i ? cell(i, s.distance) : ''), el('td', null, cell(i, running)));
      })),
      visible ? el('tfoot', null, el('tr', null, el('td', { class: 'pid' }), el('th', { scope: 'row' }, t('disk.total')), el('td', null, shown === stops.length - 1 ? String(result.total) : '–'))) : '');

    const box = $('plot');
    if (!visible) {
      box.replaceChildren(el('p', { class: 'blank' }, el('span', null, t('disk.blank'))));
      return;
    }
    const { last } = input;
    const x = at => at / last * 100 + '%';
    const y = i => (i + 0.5) * row;
    const marks = ticks(last);
    const drawn = stops.slice(0, shown + 1);
    const height = stops.length * row;
    box.replaceChildren(
      el('div', { class: 'axis' }, marks.map(v => el('span', { class: 'tick', style: `left:${x(v)}` }, String(v)))),
      svg('svg', { class: 'path', height, role: 'img', 'aria-label': t('disk.path', { stops: drawn.map(s => s.at).join(', ') }) },
        marks.map(v => svg('line', { class: 'gridline', x1: x(v), x2: x(v), y1: 0, y2: height })),
        drawn.slice(1).map((s, i) => svg('line', { class: 'move' + (s.jump ? ' jump' : ''), x1: x(drawn[i].at), y1: y(i), x2: x(s.at), y2: y(i + 1) })),
        drawn.map((s, i) => (s.kind === 'edge'
          ? svg('rect', { class: 'stop edge', x: x(s.at), y: y(i), width: 10, height: 10, transform: 'translate(-5 -5)' })
          : svg('circle', { class: 'stop ' + s.kind, cx: x(s.at), cy: y(i), r: 5 }))),
        drawn.map((s, i) => svg('text', { class: 'stop-label', x: x(s.at), y: y(i) + 5, dx: s.at / last > 0.8 ? -12 : 12, 'text-anchor': s.at / last > 0.8 ? 'end' : 'start' }, String(s.at)))));
  }

  function renderComparison() {
    const all = disk.IDS.map(id => ({ id, r: solve(id) }));
    const longest = Math.max(1, ...all.map(a => a.r.total));
    kit.compareTable($('compare'), algorithm, [t('common.algorithm'), t('disk.orderOfService')], [{ label: t('disk.totalLong'), best: lowest(all, a => a.r.total) }],
      all.map(({ id, r }) => ({
        id, name: name(id),
        chart: el('div', { class: 'bar-row' }, el('div', { class: 'bar', style: `width:${r.total / longest * 100}%` }), el('small', null, r.stops.map(s => s.at).join(' → '))),
        values: [String(r.total)]
      })));
    $('conclusion').textContent = t(input.direction === 'up' ? 'disk.noteUp' : 'disk.noteDown');
  }

  /* ---- Practice ---- */

  function newExercise() {
    practice = { ...disk.exercise(Math.random), answers: {}, checked: false, revealed: false };
  }
  const grades = () => ({ order: disk.gradeOrder(practice.answers.order, result.stops), total: rules.grade(practice.answers.total, result.total) });

  function renderAnswers() {
    const graded = practice.checked ? grades() : null;
    const field = (key, label, grade, attributes) => el('div', { class: 'answer-field' }, el('label', { for: 'answer-' + key }, label),
      answerBox(key, label, practice.answers[key], grade, value => { practice.answers[key] = value; }, attributes));
    $('answers').replaceChildren(
      field('order', t('disk.orderOfService'), graded && graded.order.grade, { inputmode: 'text', maxlength: 200 }),
      field('total', t('disk.totalLong'), graded && graded.total, { inputmode: 'numeric' }));
  }
  function renderPracticeBar() {
    kit.practiceBar(isPractice() && practice, {
      check() {
        practice.checked = true;
        renderAnswers();
        const { order, total } = grades();
        kit.practiceScore([order.grade, total]);
        if (order.grade === 'wrong') {
          const message = $('practice-message').textContent + ' ' + t('disk.prefix', { right: order.right, count: input.requests.length });
          $('practice-message').textContent = message;
          announce(message);
        }
      },
      toggle() { practice.revealed = !practice.revealed; renderPracticeBar(); update(); },
      fresh() { newExercise(); render(); }
    });
    if (isPractice()) $('practice-message').textContent = t('disk.practiceHint');
  }

  function exportCSV() {
    const values = input || text;
    const table = [[t('name.disk')], [t('common.algorithm'), name(algorithm)],
      ...FIELDS.slice(0, 2).map(f => [t('disk.field.' + f), values[f]]),
      [t('disk.field.requests'), ...(input ? input.requests : [text.requests])]];
    if (usesDirection(algorithm)) table.push([t('disk.direction'), t('disk.' + (input || { direction }).direction)]);
    if (isHidden()) table.push([], [t('disk.orderOfService'), practice.answers.order], [t('disk.totalLong'), practice.answers.total]);
    else if (result) {
      let running = 0;
      table.push([], [t('disk.stop'), t('disk.cylinder'), t('disk.move'), t('disk.running')]);
      result.stops.forEach((s, i) => { running += s.distance; table.push([i, s.at, s.distance, running]); });
      table.push([], [t('common.algorithm'), t('disk.totalLong')]);
      disk.IDS.forEach(id => table.push([name(id), solve(id).total]));
    }
    kit.downloadCSV('disk-scheduling', table);
  }

  return { render };
});
