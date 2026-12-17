// Fork ALL: versão de celular do painel.
//
// A tela estreita (app Android e navegador de celular) usa uma grade de 4
// colunas com células quadradas: a largura de uma coluna é igual à altura de
// uma linha, como na grade do computador. Cada cartão guarda, nas próprias
// visualization_settings, onde fica nessa grade. É salvo junto com o painel,
// sem mudança no banco, e a versão de computador não é afetada.

export const MOBILE_SETTINGS_KEY = "all.mobile";

/** Largura da grade dentro do app Android; a prévia do editor usa a mesma. */
export const PHONE_PREVIEW_WIDTH = 572;

/** Colunas da grade de celular. */
export const PHONE_COLUMNS = 4;

/** Espaço entre as células, na horizontal e na vertical. */
export const PHONE_MARGIN = 8;

/** Altura (e largura) de uma célula quadrada para a largura da grade. */
export function getPhoneCellSize(width: number) {
  return Math.max(
    1,
    Math.floor((width - (PHONE_COLUMNS - 1) * PHONE_MARGIN) / PHONE_COLUMNS),
  );
}

export type MobileSettings = {
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  hidden?: boolean;
};

export type PhoneItem = {
  i: string;
  x: number;
  y: number;
  w: number;
  h: number;
};

type Settings = Record<string, unknown>;

type DashcardLike = {
  id: number;
  visualization_settings?: object | null;
};

export function getMobileSettings(
  dashcard: { visualization_settings?: object | null } | undefined,
): MobileSettings {
  const settings = dashcard?.visualization_settings as Settings | undefined;
  return (settings?.[MOBILE_SETTINGS_KEY] as MobileSettings) ?? {};
}

const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

/** Só vale a posição salva se tiver x, y, w e h. Valores antigos são ignorados. */
export function getSavedPlacement(
  dashcard: { visualization_settings?: object | null } | undefined,
) {
  const { x, y, w, h } = getMobileSettings(dashcard);
  if (!isNumber(x) || !isNumber(y) || !isNumber(w) || !isNumber(h)) {
    return null;
  }
  const width = Math.min(PHONE_COLUMNS, Math.max(1, Math.round(w)));
  return {
    x: Math.min(PHONE_COLUMNS - width, Math.max(0, Math.round(x))),
    y: Math.max(0, Math.round(y)),
    w: width,
    h: Math.max(1, Math.round(h)),
  };
}

/** Tamanho automático (em células) de um cartão, sem nada salvo. */
export function getAutoSize(display: string, desktopHeight: number) {
  switch (display) {
    case "scalar":
      return { w: 2, h: 1 };
    case "action":
    case "link":
    case "heading":
      return { w: PHONE_COLUMNS, h: 1 };
    case "text":
      return {
        w: PHONE_COLUMNS,
        h: Math.min(3, Math.max(1, Math.ceil(desktopHeight / 4))),
      };
    default:
      return { w: PHONE_COLUMNS, h: 2 };
  }
}

function collides(a: PhoneItem, b: PhoneItem) {
  return (
    a.i !== b.i &&
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y
  );
}

/**
 * Compactação vertical igual à da react-grid-layout: cada item sobe até
 * encostar em outro ou no topo. Como a posição automática já sai compactada,
 * a grade não "corrige" nada ao montar e não gera alteração sozinha.
 */
export function compactVertical<T extends PhoneItem>(items: T[]): T[] {
  const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const placed: T[] = [];
  sorted.forEach((item) => {
    const next = { ...item, y: 0 };
    // desce só o necessário para não bater em quem já foi colocado
    while (placed.some((other) => collides(next, other))) {
      next.y += 1;
    }
    placed.push(next);
  });
  const byId = new Map(placed.map((item) => [item.i, item]));
  return items.map((item) => byId.get(item.i)!);
}

type PlacementInput<T> = {
  item: T;
  i: string;
  dashcard: { visualization_settings?: object | null };
  display: string;
  desktopHeight: number;
};

/**
 * Monta a grade de celular. Cartões com posição salva ficam onde foram
 * colocados; os sem posição (novos) entram depois, em linhas, na ordem original.
 */
export function placeOnPhone<T>(
  inputs: PlacementInput<T>[],
  { useSaved = true }: { useSaved?: boolean } = {},
): (PhoneItem & { item: T })[] {
  const saved: (PhoneItem & { item: T })[] = [];
  const unsaved: PlacementInput<T>[] = [];

  inputs.forEach((input) => {
    const placement = useSaved ? getSavedPlacement(input.dashcard) : null;
    if (placement) {
      saved.push({ item: input.item, i: input.i, ...placement });
    } else {
      unsaved.push(input);
    }
  });

  let rowTop = Math.max(0, ...saved.map((item) => item.y + item.h));
  let cursor = 0;
  let rowHeight = 0;
  const flowed = unsaved.map((input) => {
    const { w, h } = getAutoSize(input.display, input.desktopHeight);
    if (cursor + w > PHONE_COLUMNS) {
      rowTop += rowHeight;
      cursor = 0;
      rowHeight = 0;
    }
    const placed = { item: input.item, i: input.i, x: cursor, y: rowTop, w, h };
    cursor += w;
    rowHeight = Math.max(rowHeight, h);
    return placed;
  });

  const all = [...saved, ...flowed];
  const compact = compactVertical(all);
  // devolve na ordem de entrada
  const byId = new Map(compact.map((item) => [item.i, item]));
  return inputs.map((input) => byId.get(input.i)!);
}

export function withMobileSettings(
  dashcard: DashcardLike,
  mobile: MobileSettings,
): Settings {
  const settings = { ...(dashcard.visualization_settings as Settings) };
  const clean = Object.fromEntries(
    Object.entries(mobile).filter(
      ([, value]) => value !== undefined && value !== false,
    ),
  );

  if (Object.keys(clean).length > 0) {
    settings[MOBILE_SETTINGS_KEY] = clean;
  } else {
    delete settings[MOBILE_SETTINGS_KEY];
  }
  return settings;
}

/** Leva a versão de celular para um conjunto de opções que substitui o atual. */
export function keepMobileSettings<T extends object>(
  previous: object | null | undefined,
  next: T | null | undefined,
) {
  const mobile = (previous as Settings | undefined)?.[MOBILE_SETTINGS_KEY];
  return mobile ? { ...next, [MOBILE_SETTINGS_KEY]: mobile } : next;
}

const samePlacement = (a: PhoneItem, b: PhoneItem) =>
  a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

/**
 * Compara o que está na prévia de celular com o que já valia (`current`) e
 * devolve só os cartões que mudaram. Se o resultado ficou igual ao automático,
 * limpa a posição salva (sobra só "ocultar", se houver).
 */
export function getMobileChanges<T extends DashcardLike>(
  dashcards: T[],
  layout: PhoneItem[],
  current: PhoneItem[],
  auto: PhoneItem[],
) {
  const currentById = new Map(current.map((item) => [item.i, item]));
  const autoById = new Map(auto.map((item) => [item.i, item]));
  const inLayout = layout.filter((item) => currentById.has(item.i));

  if (inLayout.every((item) => samePlacement(item, currentById.get(item.i)!))) {
    return [];
  }

  const isAutomatic = inLayout.every((item) => {
    const autoItem = autoById.get(item.i);
    return autoItem !== undefined && samePlacement(item, autoItem);
  });
  const layoutById = new Map(inLayout.map((item) => [item.i, item]));

  return dashcards.flatMap((dashcard) => {
    const item = layoutById.get(String(dashcard.id));
    if (!item) {
      return [];
    }
    const before = getMobileSettings(dashcard);
    const next: MobileSettings = {
      hidden: before.hidden,
      ...(isAutomatic ? {} : { x: item.x, y: item.y, w: item.w, h: item.h }),
    };
    const changed =
      next.x !== before.x ||
      next.y !== before.y ||
      next.w !== before.w ||
      next.h !== before.h;

    return changed
      ? [
          {
            id: dashcard.id,
            attributes: {
              visualization_settings: withMobileSettings(dashcard, next),
            },
          },
        ]
      : [];
  });
}
