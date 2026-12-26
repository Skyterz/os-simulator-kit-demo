/* File allocation page. The methods are in core/allocation.js. */
OSKit.kit.start(function () {
  'use strict';

  const { t, el, announce, button } = OSKit.kit;
  const { allocation, rules, kit } = OSKit;
  const $ = id => document.getElementById(id);
  const FIELDS = ['blocks', 'files', 'seed'];
  const EXAMPLE = { blocks: '48', files: '6', seed: '25' };

  let method = 'contiguous';
  let compacted = false;
  let selected = 'F1';
  let text = { ...EXAMPLE };
  let input = null;
  let results = null;   /* one result per method, or null */

  const name = id => t('allocation.name.' + id);

  function render() {
    $('intro').textContent = t('allocation.intro');
    kit.tools({ example: () => setText(EXAMPLE), reset: () => setText({ blocks: '', files: '', seed: '' }), csv: exportCSV });
    kit.radios($('algorithms'), 'algorithm', t('allocation.method'), allocation.IDS.map(id => [id, name(id)]), method, value => { method = value; draw(); });
    FIELDS.forEach(id => { $(id).value = text[id]; });
    update();
  }
  function setText(value) {
    text = { ...value };
    compacted = false;
    selected = 'F1';
    render();
  }
  FIELDS.forEach(id => $(id).addEventListener('input', () => { text[id] = $(id).value; compacted = false; update(); }));

  function update() {
    const checked = allocation.validate(text);
    const listed = kit.showErrors(checked.errors.map(e => ({ ...e, id: e.field, label: t('allocation.field.' + e.field) })));
    input = checked.errors.length ? null : checked;
    results = null;
    if (input) {
      const start = allocation.scenario(input.blocks, input.files, input.seed);
      results = Object.fromEntries(allocation.IDS.map(id => [id, allocation.allocate(id, start.disk, start.files)]));
      if (compacted) results.contiguous = allocation.compact(results.contiguous);
      if (!start.files.some(f => f.name === selected)) selected = 'F1';
    } else if (!listed) announce(t('allocation.blank'));
    draw();
  }

  function draw() {
    $('rule').textContent = t('allocation.rule.' + method);
    $('actions').replaceChildren(
      button(t('allocation.newSeed'), () => setText({ ...text, seed: String(rules.randomInt(Math.random, 1, 9999)) })),
      method === 'contiguous' && results ? button(t(compacted ? 'allocation.undo' : 'allocation.compact'), () => {
        compacted = !compacted;
        update();
        $('actions').lastChild.focus();
      }, compacted ? null : 'primary') : '');
    $('compare-section').hidden = $('legend').hidden = !results;
    if (!results) {
      $('disk').replaceChildren(el('p', { class: 'empty' }, t('allocation.blank')));
      $('files-table').replaceChildren();
      return;
    }
    const result = results[method];
    renderDisk(result);
    renderFiles(result);
    renderComparison();
    announce(summary(result));
  }

  const summary = r => t('allocation.summary', { placed: r.files.filter(f => f.blocks).length, total: r.files.length, free: r.free, runs: r.runs, largest: r.largest });

  function renderDisk(result) {
    $('disk').replaceChildren(
      el('div', { class: 'blocks', role: 'img', 'aria-label': summary(result) }, result.disk.map((block, i) => {
        const kind = block ? block.type : 'free';
        const title = t('allocation.block.' + kind, { n: i, file: block && block.file });
        return el('div', { class: `block ${kind}${block && block.file === selected ? ' selected' : ''}`, title },
          el('span', null, String(i)), block && block.file ? el('b', null, block.file + (kind === 'index' ? ' i' : '')) : null);
      })),
      el('p', { class: 'note' }, summary(result)));
    const sample = (className, content) => el('span', { class: 'block ' + className }, content ? el('b', null, content) : null);
    $('legend').replaceChildren(
      el('span', null, sample('data selected', selected), t('allocation.selected')),
      el('span', null, sample('data', 'F'), t('allocation.others')),
      method === 'indexed' ? el('span', null, sample('index', 'F i'), t('allocation.index')) : '',
      el('span', null, sample('other'), t('allocation.taken')),
      el('span', null, sample('free'), t('allocation.free')));
  }

  function where(f) {
    if (!f.blocks) return t('allocation.' + f.reason);
    if (method === 'contiguous') return t('allocation.start', { start: f.blocks[0], length: f.size });
    if (method === 'linked') return f.blocks.join(' → ') + ' → ' + t('allocation.end');
    return t('allocation.indexAt', { index: f.index, blocks: f.blocks.join(', ') });
  }
  function renderFiles(result) {
    $('files-table').replaceChildren(
      el('thead', null, el('tr', null, ['file', 'size', 'where'].map(k => el('th', { scope: 'col' }, t('allocation.' + k))))),
      el('tbody', null, result.files.map(f => el('tr', { class: f.blocks ? null : 'failed' },
        el('th', { scope: 'row' }, el('button', {
          type: 'button', 'aria-pressed': String(f.file === selected), title: t('allocation.show', { file: f.file }),
          click() { selected = f.file; draw(); [...$('files-table').querySelectorAll('button')].find(b => b.textContent === f.file).focus(); }
        }, f.file)),
        el('td', null, String(f.size)), el('td', { class: 'where' }, where(f))))));
  }

  function renderComparison() {
    const metrics = ['placed', 'freeBlocks', 'largest'].map(k => ({ label: t('allocation.metric.' + k), best: [] }));
    kit.compareTable($('compare'), method, [t('allocation.method'), t('allocation.map')], metrics, allocation.IDS.map(id => {
      const r = results[id];
      return {
        id, name: name(id) + (id === 'contiguous' && compacted ? ' ' + t('allocation.compacted') : ''),
        chart: el('div', { class: 'map', 'aria-hidden': 'true' }, r.disk.map(b => el('i', { class: b ? 'used' : '' }))),
        values: [`${r.files.filter(f => f.blocks).length} / ${r.files.length}`, String(r.free), String(r.largest)]
      };
    }));
  }

  function exportCSV() {
    const values = input || text;
    const table = [[t('name.allocation')], ...FIELDS.map(f => [t('allocation.field.' + f), values[f]])];
    if (results) {
      allocation.IDS.forEach(id => {
        const r = results[id];
        table.push([], [name(id) + (id === 'contiguous' && compacted ? ' ' + t('allocation.compacted') : '')], [t('allocation.file'), t('allocation.size'), t('allocation.index'), t('allocation.blockList')]);
        r.files.forEach(f => table.push([f.file, f.size, f.index, f.blocks ? f.blocks.join(' ') : t('allocation.' + f.reason)]));
        table.push([t('allocation.metric.freeBlocks'), r.free], [t('allocation.metric.largest'), r.largest]);
      });
    }
    kit.downloadCSV('file-allocation', table);
  }

  return { render };
});
