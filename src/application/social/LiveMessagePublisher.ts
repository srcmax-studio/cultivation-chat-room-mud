import type { AccessEvent } from "../ports/ClientConnection.js";

export interface LiveMessagePublisher {
  onlineCharacterIds(): string[];
  publish(characterIds: readonly string[], message: string | AccessEvent): void;
}
