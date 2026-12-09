import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Logger } from '../../electron/logger';

describe('Logger', () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ragnar-log-'));
  });
  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it('creates the directory and appends one line per call with level and source', () => {
    const logger = new Logger(path.join(dir, 'nested', 'logs'));
    logger.info('hello');
    logger.error('bad', 'renderer');
    const lines = fs.readFileSync(logger.filePath, 'utf8').trim().split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^\d{4}-\d\d-\d\dT[\d:.]+Z INFO \[main\] hello$/);
    expect(lines[1]).toMatch(/ ERROR \[renderer\] bad$/);
  });

  it('rotates at the size limit and keeps at most maxFiles files', () => {
    const logger = new Logger(dir, { maxBytes: 200, maxFiles: 3 });
    for (let i = 0; i < 40; i++) logger.info(`message number ${i} ${'x'.repeat(30)}`);
    const files = fs.readdirSync(dir).sort();
    expect(files).toEqual(['ragnar.log', 'ragnar.log.1', 'ragnar.log.2']);
    for (const f of files) expect(fs.statSync(path.join(dir, f)).size).toBeLessThanOrEqual(200);
    // newest data is in the current file, older in .1 then .2
    expect(fs.readFileSync(logger.filePath, 'utf8')).toContain('message number 39');
  });

  it('with maxFiles = 1 it truncates instead of growing', () => {
    const logger = new Logger(dir, { maxBytes: 100, maxFiles: 1 });
    for (let i = 0; i < 20; i++) logger.info(`line ${i} ${'y'.repeat(20)}`);
    expect(fs.readdirSync(dir)).toEqual(['ragnar.log']);
    expect(fs.statSync(logger.filePath).size).toBeLessThanOrEqual(100);
  });

  it('a write failure goes to console.error and never throws or recurses', () => {
    const blocker = path.join(dir, 'file');
    fs.writeFileSync(blocker, 'x');
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const logger = new Logger(path.join(blocker, 'logs')); // a directory cannot be created under a file
    expect(() => {
      logger.info('still fine');
    }).not.toThrow();
    expect(spy).toHaveBeenCalledOnce();
  });
});
