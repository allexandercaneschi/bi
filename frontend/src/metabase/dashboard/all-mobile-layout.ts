// Fork ALL: versão de celular do painel.
//
// Cada cartão guarda, nas próprias visualization_settings, como aparece em tela
// estreita (app Android e navegador de celular). É salvo junto com o painel,
// sem mudança no banco, e a versão de computador não é afetada.

export const MOBILE_SETTINGS_KEY = "all.mobile";

/** Largura da grade dentro do app Android; a prévia do editor usa a mesma. */
export const PHONE_PREVIEW_WIDTH = 572;

export const MOBILE_MIN_CARD_HEIGHT = 2;

export type MobileSettings = {
  order?: number;
  height?: number;
  hidden?: boolean;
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

/** Ordem escolhida para o celular; quem não tem vai para o fim, na ordem original. */
export function sortForMobile<T>(
  items: T[],
  getDashcard: (
    item: T,
  ) => { visualization_settings?: object | null } | undefined,
): T[] {
  const orderOf = (item: T) =>
    getMobileSettings(getDashcard(item)).order ?? Number.MAX_SAFE_INTEGER;
  // Array.prototype.sort é estável
  return [...items].sort((a, b) => orderOf(a) - orderOf(b));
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

/**
 * Compara o que está na prévia de celular com o que está salvo e devolve só os
 * cartões que mudaram. `dashcards` são os da aba aberta, na ordem original.
 */
export function getMobileChanges<T extends DashcardLike>(
  dashcards: T[],
  layout: { i: string; y: number; h: number }[],
  getDefaultHeight: (dashcard: T) => number,
) {
  const positions = new Map(layout.map((item) => [item.i, item]));
  const arranged = dashcards
    .filter((dashcard) => positions.has(String(dashcard.id)))
    .sort(
      (a, b) => positions.get(String(a.id))!.y - positions.get(String(b.id))!.y,
    );
  const isOriginalOrder = arranged.every(
    (dashcard, index) => dashcard === dashcards[index],
  );

  return arranged.flatMap((dashcard, index) => {
    const current = getMobileSettings(dashcard);
    const { h } = positions.get(String(dashcard.id))!;
    const next: MobileSettings = {
      order: isOriginalOrder ? undefined : index,
      height: h === getDefaultHeight(dashcard) ? undefined : h,
      hidden: current.hidden,
    };
    const changed =
      next.order !== current.order || next.height !== current.height;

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
