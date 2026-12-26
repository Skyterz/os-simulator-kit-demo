/* CPU scheduling page. The algorithms are in core/cpu.js. */
OSKit.kit.start(function () {
  'use strict';

  const { t, number, list, el, announce, downloadCSV, answerBox, lowest } = OSKit.kit;
  const { cpu, rules, kit } = OSKit;
  const $ = id => document.getElementById(id);
  const FIELDS = ['at', 'bt', 'priority'];
  const OUTPUTS = ['ft', 'tr', 'te'];
  const EXAMPLE = { quantum: '2', rows: [['0', '4', '3'], ['1', '5', '1'], ['2', '2', '4'], ['3', '1', '2']] };

  const toRow = ([at, bt, priority]) => ({ at, bt, priority });
  let mode = 'simulate';
  let algorithm = 'rr';
  let rows = EXAMPLE.rows.map(toRow);
  let quantumText = EXAMPLE.quantum;
  let practice = null;
  let input = null;    /* validated {processes, quantum}, or null */
  let result = null;   /* output of the chosen algorithm, or null */
  let shown = 0;       /* steps on screen */

  const isPractice = () => mode === 'practice';
  const isHidden = () => isPractice() && !practice.revealed;
  const player = kit.player($('player'), draw);

  /* ---- Building the page (mode, language or number of rows changed) ---- */

  function render() {
    $('intro').textContent = t(isPractice() ? 'cpu.introPractice' : 'cpu.intro');
    kit.tools({ example: !isPractice() && loadExample, reset, csv: exportCSV });
    kit.modes(mode, setMode);
    kit.radios($('algorithms'), 'algorithm', t('common.algorithm'), cpu.IDS.map(id => [id, t('cpu.name.' + id)]), algorithm, value => {
      algorithm = value;
      /* The field is about to disappear, so a wrong quantum cannot stay behind it. */
      if (rules.parseInteger(quantumText, cpu.LIMITS.quantum.min, cpu.LIMITS.quantum.max).error) {
        quantumText = EXAMPLE.quantum;
        if (!isPractice()) $('quantum').value = quantumText;
      }
      if (practice) Object.assign(practice, { answers: {}, checked: false, revealed: false });
      renderPracticeBar();
      update();
    });
    $('quantum').readOnly = isPractice();
    $('legend').replaceChildren(
      ...[['run', 'cpu.running'], ['wait', 'cpu.waiting']].map(([kind, key]) => el('span', null, el('i', null, el('span', { class: 'seg ' + kind })), t(key))),
      el('span', null, el('i', null, el('span', { class: 'arrival' })), t('cpu.arrives')),
      el('span', null, t('cpu.abbreviations')));
    renderInputs();
    renderPracticeBar();
    update();
  }

  function renderInputs() {
    const data = isPractice() ? practice.processes : rows;
    const { max } = cpu.LIMITS.processes;
    const head = el('tr', null, el('th', { scope: 'col' }, el('span', { class: 'sr-only' }, t('cpu.process'))),
      FIELDS.map(f => el('th', { scope: 'col', id: 'head-' + f }, t('cpu.short.' + f))), el('td'));
    const body = data.map((row, i) => el('tr', null,
      el('th', { scope: 'row', class: 'pid', id: 'pid-' + i }, 'P' + (i + 1)),
      FIELDS.map(field => {
        if (isPractice()) return el('td', { class: 'given' }, String(row[field]));
        const box = el('input', {
          type: 'text', inputmode: 'numeric', autocomplete: 'off', maxlength: 60,
          id: `in-${i}-${field}`, 'aria-label': `P${i + 1}, ${t('cpu.field.' + field)}`, 'aria-describedby': 'errors',
          input() { row[field] = box.value; update(); }
        });
        box.value = row[field];
        return el('td', null, box);
      }),
      el('td', null, isPractice() || rows.length === 1 ? null
        : el('button', { type: 'button', class: 'remove', 'aria-label': t('cpu.remove', { pid: 'P' + (i + 1) }), title: t('cpu.remove', { pid: 'P' + (i + 1) }), click: () => removeRow(i) }, '×'))));
    const add = isPractice() ? null
      : el('button', { type: 'button', click: addRow, disabled: rows.length >= max }, rows.length >= max ? t('cpu.full', { max }) : t('cpu.add'));
    $('inputs').replaceChildren(el('thead', null, head), el('tbody', null, body),
      el('tfoot', null, el('tr', null, el('td', { colspan: 5 }, add))));
    $('lane-names').replaceChildren(el('div'), ...data.map((_, i) => el('div', { class: 'pid' }, 'P' + (i + 1))), el('div', { class: 'pid' }, 'CPU'));
    $('quantum').value = isPractice() ? practice.quantum : quantumText;
  }

  function addRow() {
    rows.push(toRow(['', '', '']));
    renderInputs();
    update();
    $(`in-${rows.length - 1}-at`).focus();
  }
  function removeRow(i) {
    rows.splice(i, 1);
    renderInputs();
    update();
    $(`in-${Math.min(i, rows.length - 1)}-at`).focus();
  }
  function setData(newRows, quantum) {
    rows = newRows.map(toRow);
    quantumText = quantum;
    renderInputs();
    update();
  }
  const loadExample = () => setData(EXAMPLE.rows, EXAMPLE.quantum);
  const reset = () => setData([['', '', ''], ['', '', ''], ['', '', '']], EXAMPLE.quantum);

  $('quantum').addEventListener('input', () => { quantumText = $('quantum').value; update(); });

  /* ---- Reading the data and solving ---- */

  function update() {
    $('rule').textContent = t('cpu.rule.' + algorithm);
    $('quantum-field').hidden = !cpu.ALGORITHMS[algorithm].usesQuantum;
    let errors = [];
    if (isPractice()) {
      input = practice;
    } else {
      const checked = cpu.validate(rows, quantumText);
      errors = checked.errors;
      input = errors.length ? null : checked;
    }
    const listed = kit.showErrors(errors.map(e => ({
      id: e.field === 'quantum' ? 'quantum' : `in-${e.row}-${e.field}`,
      label: (e.row === null ? '' : `P${e.row + 1}, `) + t('cpu.field.' + e.field),
      error: e.error, params: e.params
    })));
    if (!input && !listed) announce(t('cpu.blankInvalid'));
    result = input && cpu.run(algorithm, input.processes, input.quantum);

    const visible = Boolean(result) && !isHidden();
    ['player-bar', 'compare-section', 'steps-section'].forEach(id => { $(id).hidden = !visible; });
    if (!visible) {
      player.stop();
      draw(0);
      return;
    }
    renderComparison();
    kit.stepList(result.steps.map(describe), player.go);
    player.load(result.steps.length);
  }

  /* ---- Drawing step k ---- */

  function draw(k, fromUser) {
    shown = k;
    renderPlot();
    renderResults();
    if (!result || isHidden()) return;
    const last = result.steps[k - 1];
    let text;
    if (!fromUser) text = t('cpu.summary', { total: result.total, tr: number(result.avgTR), te: number(result.avgTE) });
    else if (!last) text = t('cpu.start');
    else text = describe(last);
    $('narration').textContent = text;
    announce(text);
    kit.markStep(fromUser ? k : 0);
  }

  function describe(step) {
    const p = result.table.find(row => row.pid === step.pid);
    const parts = [];
    if (!p) {
      parts.push(t('cpu.step.idle', step));
    } else {
      parts.push(t('cpu.step.run', step));
      parts.push(t('cpu.why.' + algorithm, { bt: p.bt, priority: p.priority, left: step.remaining + step.end - step.start }));
      parts.push(t('cpu.step.' + step.outcome, step));
    }
    if (step.arrived.length) parts.push(t('cpu.step.arrived', { pids: list(step.arrived) }));
    parts.push(t('cpu.step.queue', { pids: list(step.queue) }));
    return parts.join(' ');
  }

  const place = (start, end, total) => `left:${start / total * 100}%;width:${(end - start) / total * 100}%`;
  function segment(kind, start, end, total, label) {
    const name = kind === 'wait' ? t('cpu.waiting') : label || t('cpu.idle');
    return el('div', { class: 'seg ' + kind, style: place(start, end, total), title: t('cpu.span', { name, start, end }) }, label);
  }
  const cpuSegments = (steps, total) => steps.map(s => segment(s.pid ? 'run' : 'idle', s.start, s.end, total, s.pid));

  function renderPlot() {
    const processes = isPractice() ? practice.processes : rows;
    const visible = result && !isHidden();
    const total = visible ? result.total : 0;
    const steps = visible ? result.steps.slice(0, shown) : [];
    const now = steps.length ? steps[steps.length - 1].end : 0;
    const tickEvery = [1, 2, 5, 10, 20, 50, 100, 200].find(n => total / n <= 16);
    const unit = total ? `--unit:${(total <= 60 ? 1 : tickEvery) / total * 100}%` : '--unit:36px';

    const ticks = [];
    for (let v = 0; v <= total && visible; v += tickEvery) {
      if (v === total || total - v >= tickEvery * 0.6) ticks.push(v);
    }
    if (visible && ticks[ticks.length - 1] !== total) ticks.push(total);

    const lane = children => el('div', { class: 'lane' }, el('div', { class: 'track', style: unit }, children));
    const lanes = processes.map((_, i) => {
      if (!visible) return lane([]);
      const p = result.table[i];
      const own = steps.filter(s => s.pid === p.pid);
      const marks = p.at <= now ? [el('div', { class: 'arrival', style: `left:${p.at / total * 100}%`, title: t('cpu.arrivesAt', { pid: p.pid, at: p.at }) })] : [];
      let from = p.at;
      own.forEach(s => {
        if (s.start > from) marks.push(segment('wait', from, s.start, total));
        marks.push(segment('run' + (s === steps[steps.length - 1] && shown < result.steps.length ? ' now' : ''), s.start, s.end, total, p.pid));
        from = s.end;
      });
      if (now > from && now < p.ft) marks.push(segment('wait', from, now, total));
      return lane(marks);
    });

    const inner = el('div', {
      class: 'plot-inner',
      style: total ? `min-width:${total <= 40 ? total * 20 : Math.max(800, Math.min(total * 8, 4000))}px` : null
    },
      el('div', { class: 'axis' }, el('div', { class: 'track' }, ticks.map(v => el('span', { class: 'tick', style: `left:${v / total * 100}%` }, String(v))))),
      lanes, lane(cpuSegments(steps, total)));
    if (visible) {
      inner.setAttribute('role', 'img');
      inner.setAttribute('aria-label', steps.slice(0, 60).map(s => t('cpu.span', { name: s.pid || t('cpu.idle'), start: s.start, end: s.end })).join('; ') || t('cpu.start'));
      if (shown < result.steps.length) inner.append(el('div', { class: 'cursor', style: `left:${now / total * 100}%` }));
    } else {
      const blank = isPractice() ? 'cpu.blankPractice' : rows.every(r => FIELDS.every(f => !r[f].trim())) ? 'cpu.blankEmpty' : 'cpu.blankInvalid';
      inner.append(el('p', { class: 'blank' }, el('span', null, t(blank))));
    }

    const plot = $('plot');
    const scroll = plot.scrollLeft;
    plot.replaceChildren(inner);
    const x = total ? now / total * inner.offsetWidth : 0;
    plot.scrollLeft = shown && result && shown < result.steps.length && (x < scroll || x > scroll + plot.clientWidth - 40) ? x - plot.clientWidth / 2 : scroll;
    fitLabels(plot);
  }

  /* Hides the names that do not fit their segment. They stay in the tooltip and in the step list. */
  function fitLabels(container) {
    const all = [...container.querySelectorAll('.track .seg.run')];
    all.forEach(node => node.classList.remove('is-tight'));
    all.map(node => node.scrollWidth > node.clientWidth).forEach((tight, i) => all[i].classList.toggle('is-tight', tight));
  }
  const fitAll = () => fitLabels(document);
  window.addEventListener('resize', fitAll);
  window.matchMedia('print').addEventListener('change', fitAll);

  /* ---- Results, which are also the answer sheet in practice mode ---- */

  function renderResults() {
    const count = isPractice() ? practice.processes.length : rows.length;
    const steps = result ? result.steps.slice(0, shown) : [];
    const now = steps.length ? steps[steps.length - 1].end : 0;
    const finished = result && shown === result.steps.length;
    const cell = (key, value, ready, label) => el('td', null, isHidden() ? answer(key, label) : ready ? number(value) : '–');
    const body = Array.from({ length: count }, (_, i) => {
      const p = result && result.table[i];
      return el('tr', null, el('th', { scope: 'row', class: 'pid' }, 'P' + (i + 1)),
        OUTPUTS.map(f => cell(`${i}.${f}`, p && p[f], p && p.ft <= now, `P${i + 1}, ${t('cpu.field.' + f)}`)));
    });
    $('results').replaceChildren(
      el('thead', null, el('tr', null, el('th', { scope: 'col', class: 'pid' }, el('span', { class: 'sr-only' }, t('cpu.process'))),
        OUTPUTS.map(f => el('th', { scope: 'col' }, t('cpu.short.' + f))))),
      el('tbody', null, body),
      el('tfoot', null, el('tr', null, el('td', { class: 'pid' }), el('th', { scope: 'row' }, t('cpu.average')),
        cell('avgTR', result && result.avgTR, finished, t('cpu.avgTR')), cell('avgTE', result && result.avgTE, finished, t('cpu.avgTE')))));
  }

  /* Round Robin carries its quantum in the name, because the field is hidden for the other algorithms. */
  const nameOf = id => t('cpu.name.' + id) + (cpu.ALGORITHMS[id].usesQuantum ? ` (Q = ${input.quantum})` : '');

  function renderComparison() {
    const all = cpu.IDS.map(id => ({ id, r: cpu.run(id, input.processes, input.quantum) }));
    const longest = Math.max(...all.map(a => a.r.total));
    const metrics = ['avgTR', 'avgTE', 'switches'].map(key => ({ key, label: t('cpu.' + key), best: lowest(all, a => a.r[key]) }));
    kit.compareTable($('compare'), algorithm, [t('common.algorithm'), t('cpu.chart')], metrics, all.map(({ id, r }) => ({
      id, name: nameOf(id),
      chart: el('div', { class: 'track' }, cpuSegments(r.steps, longest)),
      values: metrics.map(m => number(r[m.key]))
    })));
    const best = metrics[1].best;
    $('conclusion').textContent = t('cpu.conclusion', { names: list(best.map(id => t('cpu.name.' + id))), te: number(all.find(a => a.id === best[0]).r.avgTE) });
    fitLabels($('compare'));
  }

  /* ---- Practice ---- */

  function newExercise() {
    practice = { ...cpu.exercise(Math.random), answers: {}, checked: false, revealed: false };
  }
  function setMode(value) {
    mode = value;
    if (isPractice() && !practice) newExercise();
    render();
  }

  const expected = key => {
    if (key in result) return result[key];
    const [row, field] = key.split('.');
    return result.table[row][field];
  };
  const gradeOf = key => rules.grade(practice.answers[key], expected(key), key.startsWith('avg') ? 0.01 : 0);

  const answer = (key, label) => answerBox(key, label, practice.answers[key], practice.checked ? gradeOf(key) : null, value => { practice.answers[key] = value; });

  function renderPracticeBar() {
    kit.practiceBar(isPractice() && practice, {
      check() {
        practice.checked = true;
        renderResults();
        kit.practiceScore(practice.processes.flatMap((_, i) => OUTPUTS.map(f => `${i}.${f}`)).concat('avgTR', 'avgTE').map(gradeOf));
      },
      toggle() { practice.revealed = !practice.revealed; renderPracticeBar(); update(); },
      fresh() { newExercise(); render(); }
    });
  }

  /* ---- CSV ---- */

  function exportCSV() {
    const data = isPractice() ? practice.processes : rows;
    const head = [t('cpu.process'), ...FIELDS.concat(OUTPUTS).map(f => t('cpu.short.' + f))];
    const table = [[t('name.cpu')], [t('common.algorithm'), t('cpu.name.' + algorithm)],
      ...(cpu.ALGORITHMS[algorithm].usesQuantum ? [[t('cpu.quantum'), input ? input.quantum : quantumText]] : []), [], head];
    if (!result || isHidden()) {
      data.forEach((row, i) => table.push(['P' + (i + 1), ...FIELDS.map(f => row[f]), ...OUTPUTS.map(f => (isPractice() ? practice.answers[`${i}.${f}`] : ''))]));
      if (isPractice()) table.push([t('cpu.average'), '', '', '', '', practice.answers.avgTR, practice.answers.avgTE]);
    } else {
      result.table.forEach(p => table.push([p.pid, ...FIELDS.concat(OUTPUTS).map(f => p[f])]));
      table.push([t('cpu.average'), '', '', '', '', result.avgTR, result.avgTE], [], [t('cpu.chart')], [t('cpu.process'), t('cpu.from'), t('cpu.to')]);
      result.steps.forEach(s => table.push([s.pid || t('cpu.idle'), s.start, s.end]));
      table.push([], [t('cpu.compare')], [t('common.algorithm'), t('cpu.avgTR'), t('cpu.avgTE'), t('cpu.switches')]);
      cpu.IDS.forEach(id => {
        const r = cpu.run(id, input.processes, input.quantum);
        table.push([nameOf(id), r.avgTR, r.avgTE, r.switches]);
      });
    }
    downloadCSV('cpu-scheduling', table);
  }

  return { render };
});
