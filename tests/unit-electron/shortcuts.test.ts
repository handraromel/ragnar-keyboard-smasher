import { describe, expect, it } from 'vitest';
import { isBlockedShortcut, type KeyInput } from '../../electron/shortcuts';

const input = (over: Partial<KeyInput>): KeyInput => ({
  type: 'keyDown',
  key: '',
  code: '',
  control: false,
  shift: false,
  alt: false,
  meta: false,
  ...over,
});

describe('isBlockedShortcut', () => {
  it.each([
    ['Ctrl+R', { key: 'r', code: 'KeyR', control: true }],
    ['Ctrl+Shift+R', { key: 'R', code: 'KeyR', control: true, shift: true }],
    ['F5', { key: 'F5', code: 'F5' }],
    ['F12', { key: 'F12', code: 'F12' }],
    ['Ctrl+Shift+I', { key: 'I', code: 'KeyI', control: true, shift: true }],
    ['Ctrl++', { key: '+', code: 'Equal', control: true, shift: true }],
    ['Ctrl+=', { key: '=', code: 'Equal', control: true }],
    ['Ctrl+-', { key: '-', code: 'Minus', control: true }],
    ['Ctrl+0', { key: '0', code: 'Digit0', control: true }],
    ['Meta+R', { key: 'r', code: 'KeyR', meta: true }],
  ])('blocks %s', (_name, over) => {
    expect(isBlockedShortcut(input(over))).toBe(true);
  });

  it.each([
    ['plain letters', { key: 'r', code: 'KeyR' }],
    ['digits', { key: '0', code: 'Digit0' }],
    ['plus and minus', { key: '-', code: 'Minus' }],
    ['Shift+I (a capital letter)', { key: 'I', code: 'KeyI', shift: true }],
    ['Ctrl+A', { key: 'a', code: 'KeyA', control: true }],
    ['Esc', { key: 'Escape', code: 'Escape' }],
    ['Space, Tab, arrows', { key: ' ', code: 'Space' }],
    ['F1', { key: 'F1', code: 'F1' }],
    ['Alt+Left', { key: 'ArrowLeft', code: 'ArrowLeft', alt: true }],
    ['Ctrl+W', { key: 'w', code: 'KeyW', control: true }],
  ])('lets %s through', (_name, over) => {
    expect(isBlockedShortcut(input(over))).toBe(false);
  });

  it('only looks at key events', () => {
    expect(isBlockedShortcut(input({ type: 'char', key: 'r', code: 'KeyR', control: true }))).toBe(
      false,
    );
    expect(isBlockedShortcut(input({ type: 'keyUp', key: 'F5', code: 'F5' }))).toBe(true);
  });
});
