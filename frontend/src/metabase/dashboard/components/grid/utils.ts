import _ from "underscore";

import {
  getMobileSettings,
  placeOnPhone,
} from "metabase/dashboard/all-mobile-layout";
import type { BaseDashboardCard } from "metabase-types/api";

type DashcardLayout = {
  dashcard: BaseDashboardCard;
  i: string;
  h: number;
  minH: number;
  minW: number;
  w: number;
  x: number;
  y: number;
};

/**
 * Fork ALL: grade de celular com 4 colunas e células quadradas. Usa a posição
 * salva em cada cartão e, onde não há, uma posição automática. `useSaved: false`
 * devolve só a automática (serve de base para "Voltar ao automático").
 */
export function generateMobileLayout(
  desktopLayout: DashcardLayout[],
  {
    isPhonePreview = false,
    useSaved = true,
  }: { isPhonePreview?: boolean; useSaved?: boolean } = {},
) {
  // na prévia o cartão oculto continua na tela, para poder voltar
  const shown = desktopLayout.filter(
    (item) => isPhonePreview || !getMobileSettings(item.dashcard).hidden,
  );

  return placeOnPhone(
    shown.map((item) => ({
      item,
      i: item.i,
      dashcard: item.dashcard,
      display: item.dashcard.card.display,
      desktopHeight: item.h,
    })),
    { useSaved },
  ).map(({ item, x, y, w, h }) => ({
    ...item,
    x,
    y,
    w,
    h,
    minW: 1,
    minH: 1,
  }));
}

type GenerateGridBackgroundOptions = {
  cellSize: { width: number; height: number };
  margin: number[];
  cols: number;
  gridWidth: number;
  cellStrokeColor: string;
};

export function generateGridBackground({
  cellSize,
  margin,
  cols,
  gridWidth,
  cellStrokeColor,
}: GenerateGridBackgroundOptions) {
  const XMLNS = "http://www.w3.org/2000/svg";
  const [horizontalMargin, verticalMargin] = margin;
  const rowHeight = cellSize.height + verticalMargin;

  const y = 0;
  const w = cellSize.width;
  const h = cellSize.height;

  const rectangles = _(cols).times((i) => {
    const x = i * (cellSize.width + horizontalMargin);
    return `<rect stroke='${cellStrokeColor}' stroke-width='1' fill='none' x='${x}' y='${y}' width='${w}' height='${h}'/>`;
  });

  const svg = [
    `<svg xmlns='${XMLNS}' width='${gridWidth}' height='${rowHeight}'>`,
    ...rectangles,
    `</svg>`,
  ].join("");

  return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
}
