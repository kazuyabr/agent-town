/**
 * Minimal type declarations for node:sqlite (DatabaseSync).
 * @types/node@20 predates the module (typed from Node 22+); the runtime
 * here is Node 26 where it exists natively. Replace this file after
 * upgrading @types/node.
 */

declare module "node:sqlite" {
  export type StatementResultingChanges = {
    changes: number | bigint;
    lastInsertRowid: number | bigint;
  };

  export class StatementSync {
    run(...anonymousParameters: unknown[]): StatementResultingChanges;
    get(...anonymousParameters: unknown[]): unknown;
    all(...anonymousParameters: unknown[]): unknown[];
    iterate(...anonymousParameters: unknown[]): IterableIterator<unknown>;
  }

  export class DatabaseSync {
    constructor(location: string, options?: { open?: boolean; readOnly?: boolean });
    open(): void;
    close(): void;
    exec(sql: string): void;
    prepare(sql: string): StatementSync;
  }
}
