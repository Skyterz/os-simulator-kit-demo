/*
 * File allocation. A disk is an array of blocks:
 *   null (free) | {type: 'other'} | {type: 'data', file} | {type: 'index', file}
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rules.js'));
  else (root.OSKit = root.OSKit || {}).allocation = factory(root.OSKit.rules);
})(this, function (rules) {
  'use strict';

  const LIMITS = {
    blocks: { min: 20, max: 200 },
    files: { min: 1, max: 12 },
    seed: { min: 0, max: 999999 }
  };
  const IDS = ['contiguous', 'linked', 'indexed'];
  const OCCUPIED = 0.3;

  /* The same blocks, files and seed always give the same scenario. */
  function scenario(blocks, fileCount, seed) {
    const rng = rules.random(seed);
    const disk = Array(blocks).fill(null);
    let left = Math.round(blocks * OCCUPIED);
    while (left > 0) {
      const length = rules.randomInt(rng, 1, 3);
      const start = rules.randomInt(rng, 0, blocks - length);
      for (let i = start; i < start + length && left > 0; i++) {
        if (disk[i] === null) { disk[i] = { type: 'other' }; left--; }
      }
    }
    const files = Array.from({ length: fileCount }, (_, i) => ({ name: 'F' + (i + 1), size: rules.randomInt(rng, 2, 6) }));
    return { disk, files };
  }

  function freeRuns(disk) {
    const runs = [];
    let start = -1;
    for (let i = 0; i <= disk.length; i++) {
      if (i < disk.length && disk[i] === null) { if (start < 0) start = i; }
      else if (start >= 0) { runs.push({ start, length: i - start }); start = -1; }
    }
    return runs;
  }
  const freeBlocks = disk => disk.reduce((list, block, i) => (block === null ? list.concat(i) : list), []);

  /* First fit. A file that does not fit says why: 'fragmented' (enough blocks, no single run) or 'full'. */
  function placeContiguous(disk, file) {
    const run = freeRuns(disk).find(r => r.length >= file.size);
    if (!run) return { file: file.name, size: file.size, reason: freeBlocks(disk).length >= file.size ? 'fragmented' : 'full' };
    const blocks = Array.from({ length: file.size }, (_, i) => run.start + i);
    blocks.forEach(b => { disk[b] = { type: 'data', file: file.name }; });
    return { file: file.name, size: file.size, blocks };
  }

  function summarize(disk, files) {
    const runs = freeRuns(disk);
    return {
      disk, files,
      free: runs.reduce((sum, r) => sum + r.length, 0),
      runs: runs.length,
      largest: Math.max(0, ...runs.map(r => r.length))
    };
  }

  function allocate(id, startDisk, files) {
    const disk = startDisk.slice();
    const placed = files.map(file => {
      if (id === 'contiguous') return placeContiguous(disk, file);
      const free = freeBlocks(disk);
      const needed = file.size + (id === 'indexed' ? 1 : 0);
      if (free.length < needed) return { file: file.name, size: file.size, reason: 'full' };
      const result = { file: file.name, size: file.size };
      if (id === 'indexed') {
        result.index = free.shift();
        disk[result.index] = { type: 'index', file: file.name };
      }
      result.blocks = free.slice(0, file.size);
      result.blocks.forEach(b => { disk[b] = { type: 'data', file: file.name }; });
      return result;
    });
    return summarize(disk, placed);
  }

  /* Slides every used block to the start, then retries the files that did not fit. Contiguous allocation only. */
  function compact(result) {
    const used = result.disk.filter(block => block !== null);
    const disk = used.concat(Array(result.disk.length - used.length).fill(null));
    const placed = result.files.map(f => {
      if (!f.blocks) return placeContiguous(disk, { name: f.file, size: f.size });
      const start = disk.findIndex(block => block && block.file === f.file);
      return { file: f.file, size: f.size, blocks: f.blocks.map((_, i) => start + i) };
    });
    return summarize(disk, placed);
  }

  function validate(text) {
    const errors = [];
    const read = field => {
      const parsed = rules.parseInteger(text[field], LIMITS[field].min, LIMITS[field].max);
      if (parsed.error) errors.push({ field, ...parsed });
      return parsed.value;
    };
    return { blocks: read('blocks'), files: read('files'), seed: read('seed'), errors };
  }

  return { LIMITS, IDS, scenario, allocate, compact, validate };
});
