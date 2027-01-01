// Keep game-only fallbacks local. The UI and classic workers run in separate realms.
export function lastItem<T>(list: readonly T[] | undefined): T | undefined {
  return list?.[list.length - 1];
}

// Only used for save records, histories and shuffles, all JSON game data.
export function cloneData<T>(value: T): T {
  return typeof structuredClone === 'function' ? structuredClone(value) : JSON.parse(JSON.stringify(value));
}

export function replaceChildren(element: Element, ...nodes: Node[]) {
  if (element.replaceChildren) element.replaceChildren(...nodes);
  else {
    element.textContent = '';
    element.append(...nodes);
  }
}

export function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, x => x.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}
