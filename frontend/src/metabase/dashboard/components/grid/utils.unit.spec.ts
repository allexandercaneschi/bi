import type { VisualizationDisplay } from "metabase-types/api";
import {
  createMockCard,
  createMockDashboardCard,
} from "metabase-types/api/mocks";

import { generateMobileLayout } from "./utils";

const createMockDashcardLayout = (
  height: number,
  display: VisualizationDisplay,
  visualization_settings: object = {},
  id = 1,
) => {
  return {
    dashcard: createMockDashboardCard({
      id,
      card: createMockCard({ display }),
      visualization_settings,
    }),
    h: height,
    w: 10,
    x: 0,
    y: 0,
    i: String(id),
    minW: 10,
    minH: 10,
  };
};

describe("generateMobileLayout", () => {
  describe("automatic size (4 columns, square cells)", () => {
    it("should use a full-width, 1-cell row for action, link and heading cards", () => {
      (["action", "link", "heading"] as VisualizationDisplay[]).forEach(
        (display) => {
          const [item] = generateMobileLayout([
            createMockDashcardLayout(10, display),
          ]);
          expect([item.w, item.h]).toEqual([4, 1]);
        },
      );
    });

    it("should use half width and 1 cell for scalar cards", () => {
      const [item] = generateMobileLayout([
        createMockDashcardLayout(10, "scalar"),
      ]);
      expect([item.w, item.h]).toEqual([2, 1]);
    });

    it("should scale text cards with the desktop height, between 1 and 3 cells", () => {
      const heights = [2, 8, 40].map(
        (h) => generateMobileLayout([createMockDashcardLayout(h, "text")])[0].h,
      );
      expect(heights).toEqual([1, 2, 3]);
    });

    it("should use full width and 2 cells for other visualization types", () => {
      (["bar", "line", "pie", "table", "area"] as VisualizationDisplay[]).forEach(
        (display) => {
          const [item] = generateMobileLayout([
            createMockDashcardLayout(10, display),
          ]);
          expect([item.w, item.h]).toEqual([4, 2]);
        },
      );
    });
  });

  describe("layout behavior", () => {
    it("should place two scalar cards side by side and wrap to the next row", () => {
      const result = generateMobileLayout([
        createMockDashcardLayout(10, "scalar", {}, 1),
        createMockDashcardLayout(10, "scalar", {}, 2),
        createMockDashcardLayout(10, "bar", {}, 3),
        createMockDashcardLayout(10, "scalar", {}, 4),
      ]);

      expect(result.map(({ x, y }) => [x, y])).toEqual([
        [0, 0],
        [2, 0],
        [0, 1],
        [0, 3],
      ]);
    });

    it("should keep minW and minH at 1 so every cell can be resized", () => {
      const result = generateMobileLayout([
        createMockDashcardLayout(10, "bar"),
      ]);
      expect(result[0].minW).toBe(1);
      expect(result[0].minH).toBe(1);
    });
  });

  describe("saved phone layout", () => {
    const saved = (x: number, y: number, w: number, h: number) => ({
      "all.mobile": { x, y, w, h },
    });

    it("should use the saved position and size", () => {
      const result = generateMobileLayout([
        createMockDashcardLayout(10, "bar", saved(2, 0, 2, 3), 1),
      ]);
      expect([result[0].x, result[0].y, result[0].w, result[0].h]).toEqual([
        2, 0, 2, 3,
      ]);
    });

    it("should ignore the saved layout with useSaved: false", () => {
      const result = generateMobileLayout(
        [createMockDashcardLayout(10, "bar", saved(2, 0, 2, 3), 1)],
        { useSaved: false },
      );
      expect([result[0].x, result[0].w, result[0].h]).toEqual([0, 4, 2]);
    });

    it("should put cards without a saved position below the saved ones", () => {
      const result = generateMobileLayout([
        createMockDashcardLayout(10, "bar", saved(0, 0, 4, 3), 1),
        createMockDashcardLayout(10, "bar", {}, 2),
      ]);
      expect(result[1].y).toBe(3);
    });

    it("should ignore old values from the previous one-column version", () => {
      const result = generateMobileLayout([
        createMockDashcardLayout(
          10,
          "bar",
          { "all.mobile": { order: 3, height: 9 } },
          1,
        ),
      ]);
      expect([result[0].w, result[0].h]).toEqual([4, 2]);
    });
  });

  describe("hidden cards", () => {
    const hidden = { "all.mobile": { hidden: true } };

    it("should leave hidden cards out of the phone layout", () => {
      const result = generateMobileLayout([
        createMockDashcardLayout(10, "bar", hidden, 1),
        createMockDashcardLayout(10, "bar", {}, 2),
      ]);
      expect(result.map((item) => item.i)).toEqual(["2"]);
    });

    it("should keep hidden cards in the editor preview", () => {
      const result = generateMobileLayout(
        [createMockDashcardLayout(10, "bar", hidden, 1)],
        { isPhonePreview: true },
      );
      expect(result).toHaveLength(1);
    });
  });
});
