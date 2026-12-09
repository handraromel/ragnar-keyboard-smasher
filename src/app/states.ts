/** App state machine types and transition table (§6.3). */
export type AppState = 'Menu' | 'Locking' | 'Locked' | 'Unlocking';

/** Why play ended. Both reasons take the same path: `AppController.returnToMenu`. */
export type ReturnReason = 'esc-hold' | 'inactivity';

/**
 * Allowed moves. `Menu → Locked` exists only to adopt the main process's lock after a renderer
 * reload (§7.2). `Unlocking → Locked` is a failed unlock: errors never unlock the app.
 */
export const TRANSITIONS: Readonly<Record<AppState, readonly AppState[]>> = {
  Menu: ['Locking', 'Locked'],
  Locking: ['Locked', 'Menu'],
  Locked: ['Unlocking'],
  Unlocking: ['Menu', 'Locked'],
};

export function canTransition(from: AppState, to: AppState): boolean {
  return TRANSITIONS[from].includes(to);
}
