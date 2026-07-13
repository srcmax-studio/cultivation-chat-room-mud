export interface LiveMessagePublisher {
  onlineCharacterIds(): string[];
  publish(characterIds: readonly string[], message: string): void;
}
