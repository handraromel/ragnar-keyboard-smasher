/** Typed `getElementById`: a missing element is a build mistake, so it throws (boot catches it). */
export function byId<T extends HTMLElement>(id: string, type: new () => T): T {
  const el = document.getElementById(id);
  if (!(el instanceof type)) throw new Error(`Missing #${id} in index.html`);
  return el;
}
