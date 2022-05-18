import Ranks from '../../../resources/Ranks.js'

export class RankSet {
  public static ranks: string[] = [];

  static generate() {
    for (const rank of Ranks) {
      if (rank.subRanks) {
        for (const subRank of rank.subRanks) {
          for (let i = rank.min ?? 1; i <= rank.max; i ++) {
            this.ranks.push(rank.name + subRank + ' ' + i + ' ' + rank.suffix);
          }
        }
      } else {
        if (rank.max) {
          for (let i = rank.min ?? 1; i <= rank.max; i ++) {
            this.ranks.push(rank.name + ' ' + i + ' ' + rank.suffix);
          }
        } else {
          this.ranks.push(rank.name);
        }
      }
    }
  }
}
