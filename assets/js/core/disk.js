/* Disk head scheduling. direction is 'up' (towards the last cylinder) or 'down' (towards 0). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rules.js'));
  else (root.OSKit = root.OSKit || {}).disk = factory(root.OSKit.rules);
})(this, function (rules) {
  'use strict';

  const LIMITS = { last: { min: 1, max: 99999 }, requests: 40 };
  const IDS = ['fcfs', 'sstf', 'scan', 'look', 'cscan', 'clook'];

  /*
   * stops: [{at, kind, distance, jump}]   distance is measured from the previous stop
   * kind: 'start' | 'request' | 'edge' (end of the disk)
   * jump: true on the return of C-SCAN and C-LOOK, which serves nothing on the way but counts as movement
   */
  function schedule(id, requests, head, last, direction) {
    const stops = [{ at: head, kind: 'start', distance: 0, jump: false }];
    const go = (at, kind, jump) => stops.push({ at, kind, distance: Math.abs(at - stops[stops.length - 1].at), jump: Boolean(jump) });
    const serve = list => list.forEach(at => go(at, 'request'));

    if (id === 'fcfs') {
      serve(requests);
    } else if (id === 'sstf') {
      const pending = requests.slice();
      while (pending.length) {
        const here = stops[stops.length - 1].at;
        let closest = 0;
        pending.forEach((at, i) => {
          if (Math.abs(at - here) < Math.abs(pending[closest] - here)) closest = i;
        });
        go(pending.splice(closest, 1)[0], 'request');
      }
    } else {
      const up = direction === 'up';
      const ascending = requests.slice().sort((a, b) => a - b);
      const forward = up ? ascending : ascending.slice().reverse();
      const ahead = forward.filter(at => (up ? at >= head : at <= head));
      const behind = forward.filter(at => (up ? at < head : at > head));
      const farEnd = up ? last : 0;
      const nearEnd = up ? 0 : last;
      const position = () => stops[stops.length - 1].at;

      serve(ahead);
      if (behind.length) {
        if ((id === 'scan' || id === 'cscan') && position() !== farEnd) go(farEnd, 'edge');
        if (id === 'cscan') go(nearEnd, 'edge', true);
        if (id === 'clook') go(behind.shift(), 'request', true);
        serve(id === 'scan' || id === 'look' ? behind.reverse() : behind);
      }
    }
    return { stops, total: stops.reduce((sum, s) => sum + s.distance, 0) };
  }

  function validate(text) {
    const errors = [];
    const read = (field, max, min) => {
      const parsed = rules.parseInteger(text[field], min, max);
      if (parsed.error) errors.push({ field, ...parsed });
      return parsed.value;
    };
    const last = read('last', LIMITS.last.max, LIMITS.last.min);
    const top = last === undefined ? LIMITS.last.max : last;
    const head = read('head', top, 0);
    const requests = rules.parseList(text.requests, 0, top, LIMITS.requests);
    if (requests.error) errors.push({ field: 'requests', ...requests });
    return { errors, last, head, requests: requests.values };
  }

  /*
   * Grades an order of service. The starting cylinder and the ends of the disk may be written or left out.
   * right: how many requests are correct before the first mistake.
   */
  function gradeOrder(answer, stops) {
    const parsed = rules.parseList(answer, 0, LIMITS.last.max, LIMITS.requests + 3);
    if (parsed.error) return { grade: parsed.error === 'emptyList' ? 'empty' : 'invalid', right: 0 };
    const served = stops.filter(s => s.kind === 'request').map(s => s.at);
    const all = stops.map(s => s.at);
    const same = list => list.length === parsed.values.length && list.every((at, i) => at === parsed.values[i]);
    if ([served, all, all.slice(1), [all[0], ...served]].some(same)) return { grade: 'correct', right: served.length };
    let right = 0;
    while (right < served.length && parsed.values[right] === served[right]) right++;
    return { grade: 'wrong', right };
  }

  function exercise(rng) {
    const last = 199;
    const count = rules.randomInt(rng, 5, 7);
    const chosen = new Set();
    while (chosen.size < count + 1) chosen.add(rules.randomInt(rng, 1, last - 1));
    const [head, ...requests] = chosen;
    return { head, requests, last, direction: rng() < 0.5 ? 'up' : 'down' };
  }

  return { LIMITS, IDS, schedule, validate, gradeOrder, exercise };
});
