/* RAID page. The calculation is in core/raid.js. */
OSKit.kit.start(function () {
  'use strict';

  const { t, number, el, announce } = OSKit.kit;
  const { raid, rules, kit } = OSKit;
  const $ = id => document.getElementById(id);
  const EXAMPLE = { disks: '4', size: '1000' };
  const STRIPES = 4;

  let level = '5';
  let text = { ...EXAMPLE };
  let input = null;

  const name = id => 'RAID ' + id;
  const gb = value => t('raid.gb', { value: number(value) });
  const percent = value => number(value * 100) + ' %';
  const survives = r => (r.guaranteed === r.best ? String(r.best) : t('raid.upTo', { guaranteed: r.guaranteed, best: r.best }));

  function render() {
    $('intro').textContent = t('raid.intro');
    kit.tools({ example: () => setText(EXAMPLE), reset: () => setText({ disks: '', size: '' }), csv: exportCSV });
    kit.radios($('algorithms'), 'algorithm', t('raid.level'), raid.IDS.map(id => [id, name(id)]), level, value => { level = value; update(); });
    ['disks', 'size'].forEach(id => { $(id).value = text[id]; });
    update();
  }
  function setText(value) { text = { ...value }; render(); }
  ['disks', 'size'].forEach(id => $(id).addEventListener('input', () => { text[id] = $(id).value; update(); }));

  function update() {
    $('rule').textContent = t('raid.rule.' + level);
    const errors = [];
    const read = id => {
      const parsed = rules.parseInteger(text[id], raid.LIMITS[id].min, raid.LIMITS[id].max);
      if (parsed.error) errors.push({ id, label: t('raid.field.' + id), ...parsed });
      return parsed.value;
    };
    const disks = read('disks');
    const size = read('size');
    input = errors.length ? null : { disks, size };
    const result = input && raid.calculate(level, disks, size);
    if (result && result.error) errors.push({ id: 'disks', label: t('raid.field.disks'), ...result });
    const listed = kit.showErrors(errors);
    const visible = result && !result.error;

    $('compare-section').hidden = !input;
    $('legend').hidden = $('results').hidden = !visible;
    if (input) renderComparison();
    if (!visible) {
      $('plot').replaceChildren(el('p', { class: 'empty' }, t('raid.blank')));
      if (!listed) announce(t('raid.blank'));
      return;
    }
    renderLayout(disks);
    const rows = [
      ['raid.usable', gb(result.usable)], ['raid.raw', gb(result.raw)], ['raid.redundant', gb(result.redundant)],
      ['raid.efficiency', percent(result.efficiency)], ['raid.survives', survives(result)]
    ];
    $('results').replaceChildren(el('tbody', null, rows.map(([key, value]) => el('tr', null, el('th', { scope: 'row' }, t(key)), el('td', null, value)))));
    announce(t('raid.summary', { name: name(level), usable: gb(result.usable), efficiency: percent(result.efficiency), failures: survives(result) }));
  }

  function renderLayout(disks) {
    const stripes = raid.layout(level, disks, STRIPES);
    const paired = level === '10';
    const kinds = [...new Set(stripes.flat().map(c => c.kind))];
    $('legend').replaceChildren(...kinds.map(kind => el('span', null, el('i', { class: 'chunk ' + kind }), t('raid.' + kind))));
    $('plot').replaceChildren(el('table', { class: 'stripes' + (paired ? ' paired' : ''), style: `min-width:${disks * 74 + 90}px` },
      el('thead', null, el('tr', null, el('td'), stripes[0].map((_, i) => el('th', { scope: 'col' }, t('raid.disk', { n: i + 1 }))))),
      el('tbody', null, stripes.map((row, r) => el('tr', null, el('th', { scope: 'row' }, t('raid.stripe', { n: r + 1 })),
        row.map(c => el('td', null, el('span', { class: 'chunk ' + c.kind, title: t('raid.' + c.kind) }, el('b', null, c.label)))))))));
  }

  function renderComparison() {
    const raw = input.disks * input.size;
    kit.compareTable($('compare'), level, [t('raid.level'), t('raid.capacity')],
      ['usable', 'efficiency', 'survives'].map(key => ({ label: t('raid.' + key), best: [] })),
      raid.IDS.map(id => {
        const r = raid.calculate(id, input.disks, input.size);
        if (r.error) return { id, name: name(id), chart: el('span', { class: 'unavailable' }, t('error.' + r.error, r.params)), values: ['–', '–', '–'] };
        return {
          id, name: name(id),
          chart: el('div', { class: 'capacity', 'aria-hidden': 'true' }, el('i', { class: 'chunk data', style: `width:${r.usable / raw * 100}%` }), r.redundant ? el('i', { class: 'chunk parity' }) : null),
          values: [gb(r.usable), percent(r.efficiency), survives(r)]
        };
      }));
  }

  function exportCSV() {
    const table = [[t('name.raid')], [t('raid.field.disks'), input ? input.disks : text.disks], [t('raid.field.size'), input ? input.size : text.size], [],
      [t('raid.level'), t('raid.usableGB'), t('raid.rawGB'), t('raid.efficiency'), t('raid.guaranteed'), t('raid.best')]];
    raid.IDS.forEach(id => {
      if (!input) return;
      const r = raid.calculate(id, input.disks, input.size);
      table.push(r.error ? [name(id), t('error.' + r.error, r.params)] : [name(id), r.usable, r.raw, r.efficiency, r.guaranteed, r.best]);
    });
    kit.downloadCSV('raid', table);
  }

  return { render };
});
