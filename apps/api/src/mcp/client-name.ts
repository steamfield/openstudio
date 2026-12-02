/** Client identity is filled in by the transport and tooling lane. */
export function clientName(_request: Request): string {
  return 'An agent';
}
