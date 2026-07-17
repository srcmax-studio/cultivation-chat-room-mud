export interface AccessGateway {
  readonly name: string;
  listen(): Promise<void>;
  close(): Promise<void>;
  connectionCount(): number;
}
