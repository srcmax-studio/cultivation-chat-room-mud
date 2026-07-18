export interface CommandRolloutContext {
  hasContext(): boolean;
  run<T>(accountId: string, work: () => Promise<T>): Promise<T>;
  observe(status: string): Promise<void>;
}
