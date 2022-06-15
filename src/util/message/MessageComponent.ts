export abstract class MessageComponent {
  readonly payload: string;

  constructor(payload: string) {
    this.payload = payload;
  }

  toString(): string {
    return this.payload;
  }
}
