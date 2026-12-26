/* RAID capacity and fault tolerance. Capacity is in GB. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.OSKit = root.OSKit || {}).raid = factory();
})(this, function () {
  'use strict';

  const LIMITS = { disks: { min: 2, max: 32 }, size: { min: 1, max: 1000000 } };

  /*
   * dataDisks: disks' worth of usable space with n disks.
   * survives: [failures always survived, failures survived in the best case].
   */
  const LEVELS = {
    0: { minDisks: 2, dataDisks: n => n, survives: () => [0, 0] },
    1: { minDisks: 2, dataDisks: () => 1, survives: n => [n - 1, n - 1] },
    5: { minDisks: 3, dataDisks: n => n - 1, survives: () => [1, 1] },
    6: { minDisks: 4, dataDisks: n => n - 2, survives: () => [2, 2] },
    10: { minDisks: 4, evenDisks: true, dataDisks: n => n / 2, survives: n => [1, n / 2] }
  };
  const IDS = Object.keys(LEVELS);

  /* disks and size must already be whole numbers inside LIMITS. */
  function calculate(level, disks, size) {
    const rule = LEVELS[level];
    if (disks < rule.minDisks) return { error: 'raidMinimum', params: { level, min: rule.minDisks } };
    if (rule.evenDisks && disks % 2) return { error: 'raidEven', params: { level } };
    const raw = disks * size;
    const usable = rule.dataDisks(disks) * size;
    const [guaranteed, best] = rule.survives(disks);
    return { level: String(level), disks, size, raw, usable, redundant: raw - usable, efficiency: usable / raw, guaranteed, best };
  }

  /*
   * The first `rows` stripes as [[{kind, label}, ...one per disk], ...].
   * kind: 'data' | 'mirror' | 'parity'. Parity moves one disk to the left on every stripe.
   */
  function layout(level, disks, rows) {
    let block = 0;
    return Array.from({ length: rows }, (_, row) => {
      const last = disks - 1 - (row % disks);
      const parity = Number(level) === 5 ? { [last]: 'P' }
        : Number(level) === 6 ? { [(last + disks - 1) % disks]: 'P', [last]: 'Q' } : {};
      return Array.from({ length: disks }, (__, disk) => {
        if (parity[disk]) return { kind: 'parity', label: parity[disk] };
        const copy = (Number(level) === 1 && disk > 0) || (Number(level) === 10 && disk % 2 === 1);
        if (!copy) block++;
        return { kind: copy ? 'mirror' : 'data', label: String(block) };
      });
    });
  }

  return { LIMITS, LEVELS, IDS, calculate, layout };
});
