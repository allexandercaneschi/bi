import {
  getMobileChanges,
  keepMobileSettings,
  sortForMobile,
  withMobileSettings,
} from "./all-mobile-layout";

const card = (id: number, mobile?: object) => ({
  id,
  visualization_settings: mobile ? { "all.mobile": mobile } : {},
});

const stack = (ids: number[], heights: Record<number, number> = {}) => {
  let y = 0;
  return ids.map((id) => {
    const h = heights[id] ?? 6;
    const item = { i: String(id), y, h };
    y += h;
    return item;
  });
};

const cards = [card(1), card(2), card(3)];
const changesFor = (
  dashcards: ReturnType<typeof card>[],
  layout: ReturnType<typeof stack>,
) =>
  getMobileChanges(dashcards, layout, () => 6).map(({ id, attributes }) => [
    id,
    attributes.visualization_settings["all.mobile"],
  ]);

describe("all-mobile-layout", () => {
  it("does not change anything when the preview is just opened", () => {
    expect(changesFor(cards, stack([1, 2, 3]))).toEqual([]);
  });

  it("saves only the resized card", () => {
    expect(changesFor(cards, stack([1, 2, 3], { 2: 3 }))).toEqual([
      [2, { height: 3 }],
    ]);
  });

  it("saves the order of every card after a move", () => {
    expect(changesFor(cards, stack([3, 1, 2]))).toEqual([
      [3, { order: 0 }],
      [1, { order: 1 }],
      [2, { order: 2 }],
    ]);
  });

  it("drops the settings when back to the automatic layout", () => {
    const saved = [
      card(1, { order: 1 }),
      card(2, { order: 0, height: 3, hidden: true }),
    ];
    expect(changesFor(saved, stack([1, 2]))).toEqual([
      [1, undefined],
      [2, { hidden: true }],
    ]);
  });

  it("puts cards without an order at the end", () => {
    const sorted = sortForMobile(
      [card(9), card(1, { order: 1 }), card(2, { order: 0 })],
      (item) => item,
    );
    expect(sorted.map((item) => item.id)).toEqual([2, 1, 9]);
  });

  it("removes a card from hidden", () => {
    expect(
      withMobileSettings(card(1, { hidden: true }), { hidden: false }),
    ).toEqual({});
  });

  it("keeps the phone version when visualization settings are replaced", () => {
    expect(
      keepMobileSettings({ "all.mobile": { height: 3 } }, { "card.title": "A" }),
    ).toEqual({ "card.title": "A", "all.mobile": { height: 3 } });
    expect(keepMobileSettings({}, null)).toBeNull();
  });
});
