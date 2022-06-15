import { MessageComponent } from '../MessageComponent.js'

export class TextMessageComponent extends MessageComponent {
  override toString(): string {
    return this.payload;
  }
}
