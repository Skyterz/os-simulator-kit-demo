/* Address translation and page replacement. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rules.js'));
  else (root.OSKit = root.OSKit || {}).paging = factory(root.OSKit.rules);
})(this, function (rules) {
  'use strict';

  const LIMITS = {
    pageSize: { min: 1, max: 1048576 },
    address: { min: 0, max: 4294967295 },
    pages: { min: 1, max: 32 },
    frame: { min: 0, max: 1048575 },
    frames: { min: 1, max: 10 },
    reference: { min: 0, max: 999 },
    references: 60
  };
  const IDS = ['fifo', 'lru', 'opt'];

  /* table[page] is a frame number, or null when the page is not in memory. */
  function translate(address, pageSize, table) {
    const page = Math.floor(address / pageSize);
    const offset = address % pageSize;
    const inTable = page < table.length;
    const frame = inTable && table[page] !== null ? table[page] : null;
    return {
      address, pageSize, page, offset, frame,
      physical: frame === null ? null : frame * pageSize + offset,
      fault: frame !== null ? null : inTable ? 'notPresent' : 'outOfTable'
    };
  }

  /*
   * steps: [{page, slots, slot, fault, evicted}]. A page keeps its slot until it is replaced.
   * OPT replaces the page whose next use is furthest away; ties go to the page loaded first.
   */
  function replace(id, references, frameCount) {
    const slots = Array(frameCount).fill(null);
    const loadedAt = Array(frameCount).fill(-1);
    const usedAt = Array(frameCount).fill(-1);
    let faults = 0;

    const nextUse = (page, from) => {
      const next = references.indexOf(page, from + 1);
      return next < 0 ? Infinity : next;
    };
    const victim = i => slots.map((page, slot) => slot).sort((a, b) => {
      if (id === 'lru') return usedAt[a] - usedAt[b];
      if (id === 'opt') {
        const na = nextUse(slots[a], i), nb = nextUse(slots[b], i);
        if (na !== nb) return nb > na ? 1 : -1;
      }
      return loadedAt[a] - loadedAt[b];
    })[0];

    const steps = references.map((page, i) => {
      let slot = slots.indexOf(page);
      const fault = slot < 0;
      let evicted = null;
      if (fault) {
        faults++;
        slot = slots.indexOf(null);
        if (slot < 0) { slot = victim(i); evicted = slots[slot]; }
        slots[slot] = page;
        loadedAt[slot] = i;
      }
      usedAt[slot] = i;
      return { page, slots: slots.slice(), slot, fault, evicted };
    });
    return { steps, faults, hits: references.length - faults, rate: faults / references.length };
  }

  function validate(referencesText, framesText) {
    const errors = [];
    const references = rules.parseList(referencesText, LIMITS.reference.min, LIMITS.reference.max, LIMITS.references);
    if (references.error) errors.push({ field: 'references', ...references });
    const frames = rules.parseInteger(framesText, LIMITS.frames.min, LIMITS.frames.max);
    if (frames.error) errors.push({ field: 'frames', ...frames });
    return { errors, references: references.values, frames: frames.value };
  }

  /*
   * Grades one column of the frame table. The order of the frames does not matter,
   * and a blank is right for each frame that is still empty.
   */
  function gradeColumn(answers, slots) {
    const pages = slots.filter(page => page !== null);
    let blanks = slots.length - pages.length;
    return answers.map(answer => {
      const text = String(answer == null ? '' : answer).trim();
      if (text === '') return blanks-- > 0 ? 'correct' : 'empty';
      if (!/^\d+$/.test(text)) return 'invalid';
      const i = pages.indexOf(Number(text));
      if (i < 0) return 'wrong';
      pages.splice(i, 1);
      return 'correct';
    });
  }

  function exercise(rng) {
    const pages = rules.randomInt(rng, 4, 6);
    const length = rules.randomInt(rng, 10, 12);
    const references = [];
    while (references.length < length) {
      const page = rules.randomInt(rng, 1, pages);
      if (page !== references[references.length - 1]) references.push(page);
    }
    return { references, frames: rules.randomInt(rng, 3, 4) };
  }

  return { LIMITS, IDS, translate, replace, validate, gradeColumn, exercise };
});
