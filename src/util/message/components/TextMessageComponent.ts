import { MessageComponent } from '../MessageComponent.js'
import Util from '../../Util.js'

export class TextMessageComponent extends MessageComponent {
  override toString(): string {
    return Util.removeIndentation(this.payload);
  }
}
