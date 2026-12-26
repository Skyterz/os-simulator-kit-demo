/*
 * CPU scheduling. A process is {pid, at, bt, priority}; times are whole numbers.
 * Every algorithm returns the same shape:
 *   steps: [{pid, start, end, remaining, outcome, by, arrived, queue}]   pid is null while the CPU is idle
 *          outcome: 'done' | 'quantum' | 'preempted' | 'idle'            by: pid that caused the preemption
 *          arrived: pids that arrived during the step                    queue: ready queue when the step ends
 *   table: [{pid, at, bt, priority, ft, tr, te}] in input order
 *   avgTR, avgTE, switches, total
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rules.js'));
  else (root.OSKit = root.OSKit || {}).cpu = factory(root.OSKit.rules);
})(this, function (rules) {
  'use strict';

  const LIMITS = {
    processes: { min: 1, max: 12 },
    at: { min: 0, max: 500 },
    bt: { min: 1, max: 99 },
    priority: { min: 0, max: 99 },
    quantum: { min: 1, max: 99 }
  };

  /* Ties: arrival time first, then the order in which the processes were entered. */
  const byArrival = (a, b) => a.at - b.at || a.index - b.index;

  const ALGORITHMS = {
    fcfs: { compare: byArrival },
    sjf: { compare: (a, b) => a.bt - b.bt || byArrival(a, b) },
    srtf: { compare: (a, b) => a.rem - b.rem || byArrival(a, b), preemptive: true },
    rr: { usesQuantum: true },
    priority: { compare: (a, b) => a.priority - b.priority || byArrival(a, b), usesPriority: true },
    priorityP: { compare: (a, b) => a.priority - b.priority || byArrival(a, b), usesPriority: true, preemptive: true }
  };
  const IDS = Object.keys(ALGORITHMS);

  function run(id, processes, quantum) {
    const { compare, preemptive } = ALGORITHMS[id];
    const pending = processes.map((p, index) => ({ ...p, index, rem: p.bt })).sort(byArrival);
    const all = pending.slice();
    const queue = [];
    const steps = [];
    let t = 0;

    const admit = () => {
      const arrived = [];
      while (pending.length && pending[0].at <= t) {
        const p = pending.shift();
        queue.push(p);
        arrived.push(p.pid);
      }
      if (compare) queue.sort(compare);
      return arrived;
    };
    const pids = () => queue.map(p => p.pid);

    admit();
    while (queue.length || pending.length) {
      const start = t;
      if (!queue.length) {
        t = pending[0].at;
        const arrived = admit();
        steps.push({ pid: null, start, end: t, remaining: 0, outcome: 'idle', by: null, arrived, queue: pids() });
        continue;
      }

      const p = queue.shift();
      const arrived = [];
      let outcome = 'done';
      let by = null;

      if (id === 'rr') {
        const slice = Math.min(quantum, p.rem);
        t += slice;
        p.rem -= slice;
        /* Arrivals at this instant join the queue before the process that used up its quantum. */
        arrived.push(...admit());
        if (p.rem > 0) { outcome = 'quantum'; queue.push(p); }
      } else {
        while (p.rem > 0) {
          const next = pending.length ? pending[0].at : Infinity;
          const slice = Math.min(p.rem, next - t);
          t += slice;
          p.rem -= slice;
          arrived.push(...admit());
          if (preemptive && p.rem > 0 && queue.length && compare(queue[0], p) < 0) {
            outcome = 'preempted';
            by = queue[0].pid;
            queue.push(p);
            queue.sort(compare);
            break;
          }
        }
      }
      if (p.rem === 0) p.ft = t;
      steps.push({ pid: p.pid, start, end: t, remaining: p.rem, outcome, by, arrived, queue: pids() });
    }
    return summarize(all, steps, t);
  }

  function summarize(solved, steps, total) {
    const table = solved.slice().sort((a, b) => a.index - b.index).map(p => {
      const tr = p.ft - p.at;
      return { pid: p.pid, at: p.at, bt: p.bt, priority: p.priority, ft: p.ft, tr, te: tr - p.bt };
    });
    const mean = key => table.reduce((sum, p) => sum + p[key], 0) / table.length;
    const ran = steps.filter(s => s.pid !== null);
    const switches = ran.reduce((n, s, i) => n + (i > 0 && s.pid !== ran[i - 1].pid ? 1 : 0), 0);
    return { steps, table, avgTR: mean('tr'), avgTE: mean('te'), switches, total };
  }

  /* rows: [{at, bt, priority}] as typed. Errors point to the row and field that caused them. */
  function validate(rows, quantumText) {
    const errors = [];
    if (rows.length < LIMITS.processes.min || rows.length > LIMITS.processes.max) {
      errors.push({ row: null, field: 'processes', error: 'processCount', params: { ...LIMITS.processes } });
      return { errors, processes: [], quantum: null };
    }
    const read = (text, field, row) => {
      const parsed = rules.parseInteger(text, LIMITS[field].min, LIMITS[field].max);
      if (parsed.error) errors.push({ row, field, error: parsed.error, params: parsed.params });
      return parsed.value;
    };
    const processes = rows.map((r, i) => ({
      pid: 'P' + (i + 1),
      at: read(r.at, 'at', i),
      bt: read(r.bt, 'bt', i),
      priority: read(r.priority, 'priority', i)
    }));
    const quantum = read(quantumText, 'quantum', null);
    return { errors, processes, quantum };
  }

  function exercise(rng) {
    const count = rules.randomInt(rng, 3, 5);
    const priorities = rules.shuffle(Array.from({ length: count }, (_, i) => i + 1), rng);
    let at = 0;
    const processes = priorities.map((priority, i) => {
      if (i > 0) at += rules.randomInt(rng, 1, 3);
      return { pid: 'P' + (i + 1), at, bt: rules.randomInt(rng, 1, 8), priority };
    });
    return { processes, quantum: rules.randomInt(rng, 2, 4) };
  }

  return { LIMITS, ALGORITHMS, IDS, run, validate, exercise };
});
