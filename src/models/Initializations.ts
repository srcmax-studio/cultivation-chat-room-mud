import {User} from "./User.js";
import { Proposal } from './Proposal.js'
import { GoldTransaction } from './GoldTransaction.js'
import { Company } from './Company.js'

export function initModels() {
  for (const model of [
    User, Proposal, GoldTransaction, Company
  ]) {
    model.onInit();
  }
}
