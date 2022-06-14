import Education from '../../../resources/Education.js'

export class EducationPhases {
  static phases: any[];

  static generate(): number {
    this.phases = Education;

    let counter = 0;
    for (const [i, phase] of this.phases.entries()) {
      this.phases[i].levels = [];
      if (phase.stages) {
        for (const stage of phase.stages) {
          if (phase.terms) {
            for (const term of phase.terms) {
              counter ++;
              this.phases[i].levels.push(stage + term);
            }
          } else {
            counter ++;
            this.phases[i].levels.push(stage);
          }
        }
      }
    }
    return counter;
  }

  static get(id: number) {
    for (const phase of this.phases) {
      if (phase.id === id) {
        return phase;
      }
    }
  }
}
