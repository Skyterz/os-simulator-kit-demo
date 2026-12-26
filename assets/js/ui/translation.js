/* Address translation page. The calculation is in core/paging.js. */
OSKit.kit.start(function () {
  'use strict';

  const { t, el, announce } = OSKit.kit;
  const { paging, rules, kit } = OSKit;
  const $ = id => document.getElementById(id);
  const { LIMITS } = paging;
  const EXAMPLE = { pageSize: '4096', address: '5000', frames: ['5', '8', '12', '', '9', '1'] };
  const copy = data => ({ ...data, frames: data.frames.slice() });

  let text = copy(EXAMPLE);
  let result = null;

  function render() {
    $('intro').textContent = t('translation.intro');
    kit.tools({
      example: () => setText(EXAMPLE),
      reset: () => setText({ pageSize: EXAMPLE.pageSize, address: '', frames: ['', '', '', ''] }),
      csv: exportCSV
    });
    ['pageSize', 'address'].forEach(id => { $(id).value = text[id]; });
    renderTable();
    update();
  }
  function setText(value) { text = copy(value); render(); }
  ['pageSize', 'address'].forEach(id => $(id).addEventListener('input', () => { text[id] = $(id).value; update(); }));

  function renderTable() {
    const { max } = LIMITS.pages;
    const full = text.frames.length >= max;
    $('page-table').replaceChildren(
      el('thead', null, el('tr', null, el('th', { scope: 'col' }, t('translation.page')), el('th', { scope: 'col' }, t('translation.frame')), el('td'))),
      el('tbody', null, text.frames.map((frame, page) => {
        const label = t('translation.frameOf', { page });
        const box = el('input', {
          type: 'text', inputmode: 'numeric', autocomplete: 'off', maxlength: 60, id: 'frame-' + page,
          'aria-label': label, 'aria-describedby': 'errors', placeholder: t('translation.absent'),
          input() { text.frames[page] = box.value; update(); }
        });
        box.value = frame;
        /* Only the last page can go, because pages are numbered without gaps. */
        const isLast = page > 0 && page === text.frames.length - 1;
        return el('tr', { id: 'row-' + page }, el('th', { scope: 'row', class: 'pid' }, String(page)), el('td', null, box),
          el('td', null, isLast ? el('button', { type: 'button', class: 'remove', 'aria-label': t('translation.remove', { page }), title: t('translation.remove', { page }), click: () => resize(-1) }, '×') : null));
      })),
      el('tfoot', null, el('tr', null, el('td', { colspan: 3 }, el('button', { type: 'button', disabled: full, click: () => resize(1) }, full ? t('translation.full', { max }) : t('translation.add'))))));
  }
  function resize(change) {
    if (change > 0) text.frames.push(''); else text.frames.pop();
    renderTable();
    update();
    $('frame-' + (text.frames.length - 1)).focus();
  }

  function update() {
    const errors = [];
    const read = (id, value, limits, label) => {
      const parsed = rules.parseInteger(value, limits.min, limits.max);
      if (parsed.error) errors.push({ id, label, ...parsed });
      return parsed.value;
    };
    const pageSize = read('pageSize', text.pageSize, LIMITS.pageSize, t('translation.field.pageSize'));
    const address = read('address', text.address, LIMITS.address, t('translation.field.address'));
    /* A blank frame is a valid entry: the page is not in memory. */
    const table = text.frames.map((frame, page) => (frame.trim() === '' ? null : read('frame-' + page, frame, LIMITS.frame, t('translation.frameOf', { page }))));
    const listed = kit.showErrors(errors);
    result = errors.length ? null : paging.translate(address, pageSize, table);
    if (!result && !listed) announce(t('translation.blank'));

    document.querySelectorAll('#page-table tr[aria-current]').forEach(row => row.removeAttribute('aria-current'));
    const row = result && $('row-' + result.page);
    if (row) row.setAttribute('aria-current', 'true');
    renderWorking();
  }

  const isPowerOfTwo = n => Math.log2(n) % 1 === 0;

  /* One page or frame drawn as a strip. The mark is at the same place in both, because the offset does not change. */
  function strip(name, start, size, offset, value) {
    const at = size > 1 ? offset / (size - 1) * 100 : 0;
    const side = at > 60 ? 'before' : 'after';
    return el('div', { class: 'strip-row' }, el('span', { class: 'strip-name' }, name),
      el('div', { class: 'memory' },
        el('div', { class: 'offset', style: `width:${at}%` }),
        el('div', { class: 'marker ' + side, style: `left:${at}%` }, el('b', null, String(value))),
        el('span', { class: 'from' }, String(start)), el('span', { class: 'to' }, String(start + size - 1))));
  }
  const step = (title, sum, ...rest) => el('li', null, el('h2', null, title), sum ? el('p', { class: 'sum' }, sum) : null, ...rest);

  function renderWorking() {
    if (!result) {
      $('working').replaceChildren(el('p', { class: 'empty' }, t('translation.blank')));
      return;
    }
    const { address, pageSize, page, offset, frame, physical, fault } = result;
    let binary = null;
    if (isPowerOfTwo(pageSize) && pageSize > 1) {
      const bits = Math.log2(pageSize);
      binary = el('p', { class: 'binary' }, t('translation.binary') + ' ', el('b', null, page.toString(2)), ' ', el('span', null, offset.toString(2).padStart(bits, '0')));
    }
    const steps = [step(t('translation.step1'), t('translation.sum1', { address, pageSize, page, offset }), binary, strip(t('translation.pageN', { page }), page * pageSize, pageSize, offset, address))];
    let words;
    if (fault) {
      words = t('translation.' + fault, { page, last: text.frames.length - 1 });
      steps.push(step(t('translation.step2'), null, el('p', { class: 'fault' }, words)));
    } else {
      words = t('translation.result', { address, physical });
      steps.push(
        step(t('translation.step2'), t('translation.sum2', { page, frame })),
        step(t('translation.step3'), t('translation.sum3', { frame, pageSize, offset, physical }), strip(t('translation.frameN', { frame }), frame * pageSize, pageSize, offset, physical)));
    }
    $('working').replaceChildren(el('ol', null, steps), fault ? '' : el('p', { class: 'answer' }, t('translation.physical'), ' ', el('b', null, String(physical))));
    announce(words);
  }

  function exportCSV() {
    const table = [[t('name.translation')], [t('translation.field.pageSize'), result ? result.pageSize : text.pageSize], [t('translation.field.address'), result ? result.address : text.address]];
    if (result) {
      table.push([t('translation.page'), result.page], [t('translation.offset'), result.offset], [t('translation.frame'), result.frame === null ? t('translation.absent') : result.frame],
        [t('translation.physical'), result.physical === null ? t('translation.fault') : result.physical]);
    }
    table.push([], [t('translation.page'), t('translation.frame')], ...text.frames.map((frame, page) => [page, frame.trim() === '' ? t('translation.absent') : result ? Number(frame) : frame]));
    kit.downloadCSV('address-translation', table);
  }

  return { render };
});
