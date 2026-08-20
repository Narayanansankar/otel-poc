/** Checkout-flow HTTP only — skip health, stock, ledger, and UI polls. */

export function shouldTraceIncoming(method: string, path: string): boolean {
  if (method.toUpperCase() !== 'POST') return false;
  const p = path.split('?')[0];
  return p === '/checkout' || /^\/checkouts\/[^/]+\/resume$/.test(p);
}

export function shouldTraceOutgoing(method: string, path: string): boolean {
  if (method.toUpperCase() !== 'POST') return false;
  const p = path.split('?')[0];
  return (
    /\/reserve\/?$/.test(p) ||
    /\/charge\/?$/.test(p) ||
    /\/notify\/?$/.test(p) ||
    /\/mint\/?$/.test(p) ||
    /\/rpc(\/|$)/.test(p)
  );
}
