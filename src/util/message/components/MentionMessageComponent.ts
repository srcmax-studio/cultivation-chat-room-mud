import { MessageComponent } from '../MessageComponent.js'

export class MentionMessageComponent extends MessageComponent {
  override toString(): string {
    return `<@${this.payload}>`;
  }
}
