import fs from 'node:fs';
import path from 'node:path';
import type { LogLevel } from '../shared/ipc-contract';

export interface LoggerOptions {
  fileName?: string;
  maxBytes?: number;
  /** Total files kept, including the current one (default 3). */
  maxFiles?: number;
}

/**
 * Rotating file log (§7.6): `ragnar.log`, `ragnar.log.1`, `ragnar.log.2`, 1 MB each by default.
 * Synchronous appends (volume is tiny; a crash must not lose the last line). A write failure goes
 * to `console.error` and never recurses into the logger.
 */
export class Logger {
  readonly #dir: string;
  readonly #file: string;
  readonly #maxBytes: number;
  readonly #maxFiles: number;

  constructor(dir: string, options: LoggerOptions = {}) {
    this.#dir = dir;
    this.#file = path.join(dir, options.fileName ?? 'ragnar.log');
    this.#maxBytes = options.maxBytes ?? 1024 * 1024;
    this.#maxFiles = Math.max(1, options.maxFiles ?? 3);
  }

  get filePath(): string {
    return this.#file;
  }

  info(message: string, source = 'main'): void {
    this.log('info', message, source);
  }

  warn(message: string, source = 'main'): void {
    this.log('warn', message, source);
  }

  error(message: string, source = 'main'): void {
    this.log('error', message, source);
  }

  log(level: LogLevel, message: string, source = 'main'): void {
    const line = `${new Date().toISOString()} ${level.toUpperCase()} [${source}] ${message}\n`;
    try {
      fs.mkdirSync(this.#dir, { recursive: true });
      this.#rotateIfNeeded(Buffer.byteLength(line));
      fs.appendFileSync(this.#file, line);
    } catch (err) {
      console.error('Logger write failed:', err, '\n', line);
    }
  }

  #rotateIfNeeded(incomingBytes: number): void {
    let size: number;
    try {
      size = fs.statSync(this.#file).size;
    } catch {
      return; // no current file yet
    }
    if (size + incomingBytes <= this.#maxBytes) return;
    const oldest = this.#maxFiles - 1;
    for (let i = oldest; i >= 1; i--) {
      const from = i === 1 ? this.#file : `${this.#file}.${i - 1}`;
      const to = `${this.#file}.${i}`;
      if (!fs.existsSync(from)) continue;
      if (i === oldest) fs.rmSync(to, { force: true });
      fs.renameSync(from, to);
    }
    if (oldest === 0) fs.rmSync(this.#file, { force: true });
  }
}
