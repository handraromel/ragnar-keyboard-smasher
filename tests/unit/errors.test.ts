// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reportError, resetErrorState, setErrorSink } from '../../src/core/errors';

describe('reportError', () => {
  const toast = vi.fn();
  const fatal = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    toast.mockClear();
    fatal.mockClear();
    resetErrorState();
    setErrorSink({ toast, fatal });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('always logs, even without a user message', () => {
    reportError(new Error('quiet'));
    expect(console.error).toHaveBeenCalledOnce();
    expect(toast).not.toHaveBeenCalled();
  });

  it('forwards the log to main on desktop', () => {
    const log = vi.fn();
    vi.stubGlobal('ragnarShell', { log });
    reportError(new Error('x'));
    expect(log).toHaveBeenCalledWith('error', expect.stringContaining('x'));
    vi.unstubAllGlobals();
  });

  it('shows the user message as a toast', () => {
    reportError(new Error('x'), { userMessage: 'Something went wrong' });
    expect(toast).toHaveBeenCalledWith('Something went wrong');
  });

  it('dedupes the same message and rate-limits to one toast per 3 s', () => {
    reportError('a', { userMessage: 'one' });
    reportError('a', { userMessage: 'one' });
    reportError('b', { userMessage: 'two' });
    expect(toast).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(3001);
    reportError('b', { userMessage: 'two' });
    expect(toast).toHaveBeenCalledTimes(2);
  });

  it('fatal uses the fatal sink and bypasses the rate limit', () => {
    reportError('a', { userMessage: 'one' });
    reportError('b', { userMessage: 'broken', fatal: true });
    expect(fatal).toHaveBeenCalledWith('broken');
  });

  it('a throwing sink never throws out of reportError', () => {
    setErrorSink({
      toast: () => {
        throw new Error('sink down');
      },
    });
    expect(() => {
      reportError('a', { userMessage: 'one' });
    }).not.toThrow();
  });
});
