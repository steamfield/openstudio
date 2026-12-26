/** Where a one-shot command prints. Each call is one line without its newline. */
export interface LineOutput {
  stdout(line: string): void;
  stderr(line: string): void;
}
