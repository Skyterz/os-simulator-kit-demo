/* Page replacement page. The algorithms are in core/paging.js. */
OSKit.kit.start(function () {
  'use strict';

  const { t, number, el, announce, lowest, answerBox } = OSKit.kit;
  const { paging, rules, kit } = OSKit;
  const $ = id => document.getElementById(id);
  const EXAMPLE = { references: '1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5', frames: '3' };

  let mode = 'simulate';
  let algorithm = 'lru';
  let text = { ...EXAMPLE };
  let practice = null;
  let input = null;    /* {references, frames}, or null */
  let result = null;
  let shown = 0;

  const isPractice = () => mode === 'practice';
  const isHidden = () => isPractice() && !practice.revealed;
  const name = id => t('paging.name.' + id);
  const player = kit.player($('player'), draw);

  function render() {
    $('intro').textContent = t(isPractice() ? 'paging.introPractice' : 'paging.intro');
    kit.tools({ example: !isPractice() && (() => setText(EXAMPLE)), reset: () => setText({ references: '', frames: EXAMPLE.frames }), csv: exportCSV });
    kit.modes(mode, value => {
      mode = value;
      if (isPractice() && !practice) newExercise();
      render();
    });
    kit.radios($('algorithms'), 'algorithm', t('common.algorithm'), paging.IDS.map(id => [id, name(id)]), algorithm, value => {
      algorithm = value;
      if (practice) Object.assign(practice, { answers: {}, checked: false, revealed: false });
      renderPracticeBar();
      update();
    });
    $('legend').replaceChildren(
      el('span', null, el('b', { class: 'cell load' }, '7'), t('paging.loaded')),
      el('span', null, el('b', { class: 'cell hit' }, '7'), t('paging.found')),
      el('span', null, t('paging.marks')));
    fillFields();
    renderPracticeBar();
    update();
  }

  function fillFields() {
    const shownText = isPractice() ? { references: practice.references.join(', '), frames: String(practice.frames) } : text;
    ['references', 'frames'].forEach(id => { $(id).value = shownText[id]; $(id).readOnly = isPractice(); });
  }
  function setText(value) { text = { ...value }; fillFields(); update(); }
  ['references', 'frames'].forEach(id => $(id).addEventListener('input', () => { text[id] = $(id).value; update(); }));

  function update() {
    $('rule').textContent = t('paging.rule.' + algorithm);
    let errors = [];
    if (isPractice()) input = practice;
    else {
      const checked = paging.validate(text.references, text.frames);
      errors = checked.errors;
      input = errors.length ? null : checked;
    }
    const listed = kit.showErrors(errors.map(e => ({ ...e, id: e.field, label: t('paging.field.' + e.field) })));
    if (!input && !listed) announce(t('paging.blank'));
    result = input && paging.replace(algorithm, input.references, input.frames);

    const visible = Boolean(result) && !isHidden();
    ['player-bar', 'compare-section', 'steps-section'].forEach(id => { $(id).hidden = !visible; });
    $('results').hidden = !result;
    $('legend').hidden = !visible;
    if (!visible) { player.stop(); draw(0); return; }
    renderComparison();
    kit.stepList(result.steps.map(describe), player.go);
    player.load(result.steps.length);
  }

  function describe(step) {
    const params = { page: step.page, frame: step.slot + 1, evicted: step.evicted };
    return t(!step.fault ? 'paging.step.hit' : step.evicted === null ? 'paging.step.free' : 'paging.step.' + algorithm, params);
  }

  function draw(k, fromUser) {
    shown = k;
    renderTable();
    renderResults();
    if (!result || isHidden()) return;
    const last = result.steps[k - 1];
    const summary = t('paging.summary', { faults: result.faults, total: result.steps.length });
    const words = !fromUser ? summary : last ? describe(last) : t('paging.start');
    $('narration').textContent = words;
    announce(words);
    kit.markStep(fromUser ? k : 0);
  }

  function renderTable() {
    const table = $('frames-table');
    if (!result) {
      table.replaceChildren(el('tbody', null, el('tr', null, el('td', { class: 'empty' }, t('paging.blank')))));
      table.removeAttribute('style');
      return;
    }
    const { references, frames } = input;
    const steps = isHidden() ? [] : result.steps;
    const now = c => (!isHidden() && shown < steps.length && c === shown - 1 ? ' now' : '');
    table.style.minWidth = 92 + references.length * 46 + 'px';
    const cell = (r, c) => {
      if (isHidden()) return el('td', null, answer(r, c));
      const step = steps[c];
      if (c >= shown || step.slots[r] === null) return el('td', { class: now(c) });
      const kind = step.slot !== r ? '' : step.fault ? ' load' : ' hit';
      return el('td', { class: now(c) }, el('b', { class: 'cell' + kind }, String(step.slots[r])));
    };
    table.replaceChildren(
      el('thead', null, el('tr', null, el('th', { scope: 'row' }, t('paging.reference')), references.map((page, c) => el('th', { scope: 'col', class: now(c) }, String(page))))),
      el('tbody', null, Array.from({ length: frames }, (_, r) => el('tr', null, el('th', { scope: 'row' }, t('paging.frame', { n: r + 1 })), references.map((_page, c) => cell(r, c))))),
      isHidden() ? '' : el('tfoot', null, el('tr', null, el('th', { scope: 'row' }, t('paging.outcome')), references.map((_page, c) => el('td', { class: (c < shown && steps[c].fault ? 'fault' : '') + now(c) },
        c < shown ? el('span', { title: t(steps[c].fault ? 'paging.fault' : 'paging.hit') }, t(steps[c].fault ? 'paging.short.fault' : 'paging.short.hit')) : null)))));
    const current = table.querySelector('.now');
    const box = $('plot');
    if (current && (current.offsetLeft < box.scrollLeft + 92 || current.offsetLeft + 46 > box.scrollLeft + box.clientWidth)) box.scrollLeft = current.offsetLeft - box.clientWidth / 2;
  }

  function renderResults() {
    const rows = [];
    if (isHidden()) {
      rows.push([t('paging.faults'), answerBox('total', t('paging.faults'), practice.answers.total, practice.checked ? totalGrade() : null, v => { practice.answers.total = v; })]);
    } else if (result) {
      const done = result.steps.slice(0, shown);
      const faults = done.filter(s => s.fault).length;
      rows.push([t('paging.faults'), String(faults)], [t('paging.hits'), String(shown - faults)], [t('paging.rate'), shown ? number(faults / shown * 100) + ' %' : '–']);
    }
    $('results').replaceChildren(el('tbody', null, rows.map(([label, value]) => el('tr', null, el('th', { scope: 'row' }, label), el('td', null, value)))));
  }

  function renderComparison() {
    const all = paging.IDS.map(id => ({ id, r: paging.replace(id, input.references, input.frames) }));
    const best = lowest(all, a => a.r.faults);
    kit.compareTable($('compare'), algorithm, [t('common.algorithm'), t('paging.strip')], [{ label: t('paging.faults'), best }, { label: t('paging.rate'), best: [] }],
      all.map(({ id, r }) => ({
        id, name: name(id),
        chart: el('div', { class: 'strip', role: 'img', 'aria-label': r.steps.map(s => t(s.fault ? 'paging.fault' : 'paging.hit')).join(', ') },
          r.steps.map(s => el('span', { class: s.fault ? 'fault' : '' }, t(s.fault ? 'paging.short.fault' : 'paging.short.hit')))),
        values: [String(r.faults), number(r.rate * 100) + ' %']
      })));
  }

  /* ---- Practice ---- */

  function newExercise() {
    practice = { ...paging.exercise(Math.random), answers: {}, checked: false, revealed: false };
  }
  const columnGrades = c => paging.gradeColumn(Array.from({ length: practice.frames }, (_, r) => practice.answers[`${r}.${c}`]), result.steps[c].slots);
  const totalGrade = () => rules.grade(practice.answers.total, result.faults);

  function answer(r, c) {
    const key = `${r}.${c}`;
    /* A blank that is right, because the frame is still empty, needs no mark. */
    let grade = practice.checked ? columnGrades(c)[r] : null;
    if (grade === 'correct' && !(practice.answers[key] || '').trim()) grade = null;
    return answerBox(key, t('paging.answer', { n: c + 1, page: practice.references[c], frame: r + 1 }), practice.answers[key], grade,
      value => { practice.answers[key] = value; }, { inputmode: 'numeric', maxlength: 3 });
  }
  function renderPracticeBar() {
    kit.practiceBar(isPractice() && practice, {
      check() {
        practice.checked = true;
        renderTable();
        renderResults();
        kit.practiceScore(practice.references.flatMap((_, c) => columnGrades(c)).concat(totalGrade()));
      },
      toggle() { practice.revealed = !practice.revealed; renderPracticeBar(); update(); },
      fresh() { newExercise(); render(); }
    });
    if (isPractice()) $('practice-message').textContent = t('paging.practiceHint');
  }

  function exportCSV() {
    const table = [[t('name.paging')], [t('common.algorithm'), name(algorithm)]];
    if (!result) table.push([t('paging.field.references'), text.references], [t('paging.field.frames'), text.frames]);
    else {
      const { references, frames } = input;
      table.push([t('paging.field.frames'), frames], [], [t('paging.reference'), ...references]);
      for (let r = 0; r < frames; r++) {
        table.push([t('paging.frame', { n: r + 1 }), ...references.map((_, c) => (isHidden() ? practice.answers[`${r}.${c}`] : result.steps[c].slots[r]))]);
      }
      if (!isHidden()) {
        table.push([t('paging.outcome'), ...result.steps.map(s => t(s.fault ? 'paging.fault' : 'paging.hit'))], [],
          [t('common.algorithm'), t('paging.faults'), t('paging.hits')]);
        paging.IDS.forEach(id => { const r = paging.replace(id, references, frames); table.push([name(id), r.faults, r.hits]); });
      }
    }
    kit.downloadCSV('page-replacement', table);
  }

  return { render };
});
