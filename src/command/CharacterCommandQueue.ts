export class CharacterCommandQueue {
  private readonly tails = new Map<string, Promise<void>>()

  async run<T>(characterId: string, work: () => Promise<T>): Promise<T> {
    const previous = this.tails.get(characterId) ?? Promise.resolve()
    let release!: () => void
    const current = new Promise<void>(resolve => {
      release = resolve
    })
    const tail = previous.then(() => current)
    this.tails.set(characterId, tail)

    await previous
    try {
      return await work()
    } finally {
      release()
      if (this.tails.get(characterId) === tail) {
        this.tails.delete(characterId)
      }
    }
  }
}
