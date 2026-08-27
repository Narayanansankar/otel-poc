export function shouldTraceIncoming(method: string, path: string): boolean {
  if (method.toUpperCase() !== 'POST') return false;
  const p = path.split('?')[0];
  return (
    p === '/credential/issue' ||
    p === '/credential/issue-sync' ||
    p.endsWith('/credential/issue') ||
    p.endsWith('/credential/issue-sync')
  );
}

export function shouldTraceOutgoing(method: string, path: string): boolean {
  if (method.toUpperCase() !== 'POST') return false;
  const p = path.split('?')[0];
  return (
    /\/resolve\/?$/.test(p) ||
    /\/credential\/create\/?$/.test(p) ||
    /\/notify\/?$/.test(p) ||
    /\/wallet\/mint\/?$/.test(p)
  );
}
