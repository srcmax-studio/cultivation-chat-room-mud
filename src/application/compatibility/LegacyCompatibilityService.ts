import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
export interface LegacyEducationConversion {
  courseIds: string[];
  stage: "ENROLLED" | "COURSEWORK";
}
export class LegacyCompatibilityService {
  constructor(private readonly catalog: ContentCatalog) {}
  currency(legacyId: string): string | undefined {
    return this.catalog.findLegacyAlias("CURRENCY", legacyId)?.targetId;
  }
  item(legacyId: string): string | undefined {
    return this.catalog.findLegacyAlias("ITEM", legacyId)?.targetId;
  }
  education(phase: number, term: number): LegacyEducationConversion {
    const courses: string[] = [];
    for (let value = 0; value <= phase; value += 1) {
      const course = this.catalog.findLegacyAlias(
        "EDUCATION",
        String(value),
      )?.targetId;
      if (course) courses.push(course);
    }
    return {
      courseIds: [...new Set(courses)].slice(0, Math.max(1, term + 1)),
      stage: courses.length ? "COURSEWORK" : "ENROLLED",
    };
  }
}
