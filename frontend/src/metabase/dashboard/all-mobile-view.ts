// Fork ALL: tabelas do painel como cartões no celular.
//
// Numa tela estreita (app Android e navegador de celular) uma tabela larga
// obriga a arrastar para o lado. Se o cartão do painel tiver, nas próprias
// visualization_settings, a chave "all.mobileView", a tabela é mostrada como
// uma lista de cartões (um por linha). A versão de computador não é afetada.
//
//   modo "cartoes": um cartão por linha, tudo visível (título, etiqueta, valores
//                   em 2 colunas e, se houver, blocos como "Wan 1", "Wan 2").
//   modo "lista":   uma linha por item com sinal (verde, amarelo, vermelho);
//                   tocar na linha mostra o restante.
//
// Este arquivo não depende do React nem do Metabase, para poder ser testado só.

export const MOBILE_VIEW_KEY = "all.mobileView";

export type Nivel = "vermelho" | "amarelo" | "verde" | "neutro";

export type RegraSinal = {
  /** Nome da coluna, como aparece na tabela. */
  coluna: string;
  nivel: "vermelho" | "amarelo";
  /** Vale quando o número é maior ou igual a este valor. */
  maiorOuIgual?: number;
  /** Vale quando o número é menor ou igual a este valor. */
  menorOuIgual?: number;
  /** Vale quando o texto da célula contém uma destas palavras (sem acento). */
  contem?: string[];
};

export type MobileView = {
  modo: "cartoes" | "lista";
  /** Onde vale: só no celular (padrão) ou em todas as telas. */
  onde?: "celular" | "todas";
  /** Coluna do título do cartão (padrão: a primeira). */
  titulo?: string;
  /** Coluna do texto pequeno abaixo do título (só no modo lista). */
  subtitulo?: string;
  /** Coluna mostrada como etiqueta colorida à direita do título. */
  etiqueta?: string;
  /** Regras do sinal; sem regras valem as automáticas (ver nivelAutomatico). */
  sinal?: RegraSinal[];
  /** Colunas que não aparecem no celular. */
  esconder?: string[];
};

export function getMobileView(
  dashcard: { visualization_settings?: object | null } | undefined,
): MobileView | null {
  const settings = dashcard?.visualization_settings as
    | Record<string, unknown>
    | undefined;
  const view = settings?.[MOBILE_VIEW_KEY] as Partial<MobileView> | undefined;
  if (!view || (view.modo !== "cartoes" && view.modo !== "lista")) {
    return null;
  }
  return view as MobileView;
}

/** A tabela vira lista/cartões nesta tela? */
export function valeNestaTela(view: MobileView | null, isMobile: boolean) {
  return view != null && (isMobile || view.onde === "todas");
}

export function semAcento(texto: unknown): string {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();
}

const piorQue = (a: Nivel, b: Nivel): Nivel => {
  const ordem: Nivel[] = ["neutro", "verde", "amarelo", "vermelho"];
  return ordem.indexOf(a) >= ordem.indexOf(b) ? a : b;
};

const ehNumero = (valor: unknown): valor is number =>
  typeof valor === "number" && Number.isFinite(valor);

const COLUNA_DE_PERCENTUAL = /%|\buso\b|ocupa|cpu|mem|disco/;
const COLUNA_DE_SITUACAO = /status|situa|disponib/;
const SITUACAO_RUIM =
  /^(offline|indispon|desligad|falh|erro|critic|sem resposta|down|parado)/;
const SEM_INFORMACAO = /^(sem dados|sem informacao|nao informado|n\/?d|-+)$/;
const SITUACAO_ATENCAO = /(aten|aviso|alert|parcial|lent|manuten|atrasad)/;

export function ehColunaDeSituacao(titulo: string): boolean {
  return COLUNA_DE_SITUACAO.test(semAcento(titulo));
}

export function ehColunaDePercentual(titulo: string): boolean {
  return COLUNA_DE_PERCENTUAL.test(semAcento(titulo));
}

/**
 * Sinal automático de uma célula (quando o cartão não define regras):
 * colunas de percentual (CPU, Memória, Disco, Uso...) com 90 ou mais = vermelho e
 * 80 ou mais = amarelo; colunas de situação (Status, Disponibilidade...) com
 * "Offline", "Indisponível", "Falhou"... = vermelho e "Atenção", "Aviso"... = amarelo.
 * Texto "Sem dados" (ou "-", "N/D") em qualquer coluna = neutro (cinza), nem bom nem ruim.
 */
export function nivelAutomatico(titulo: string, valor: unknown): Nivel {
  if (typeof valor === "string" && SEM_INFORMACAO.test(semAcento(valor))) {
    return "neutro";
  }
  if (ehNumero(valor) && ehColunaDePercentual(titulo)) {
    if (valor >= 90) {
      return "vermelho";
    }
    if (valor >= 80) {
      return "amarelo";
    }
    return "verde";
  }
  if (typeof valor === "string" && ehColunaDeSituacao(titulo)) {
    const s = semAcento(valor);
    if (SITUACAO_RUIM.test(s)) {
      return "vermelho";
    }
    if (SITUACAO_ATENCAO.test(s)) {
      return "amarelo";
    }
  }
  return "verde";
}

function valeRegra(regra: RegraSinal, valor: unknown): boolean {
  if (ehNumero(valor)) {
    if (regra.maiorOuIgual != null && valor >= regra.maiorOuIgual) {
      return true;
    }
    if (regra.menorOuIgual != null && valor <= regra.menorOuIgual) {
      return true;
    }
  }
  if (regra.contem && typeof valor === "string") {
    const s = semAcento(valor);
    return regra.contem.some((palavra) => s.includes(semAcento(palavra)));
  }
  return false;
}

/** Sinal de uma célula: usa as regras do cartão (a pior que valer) ou, sem regras, as automáticas. */
export function nivelDaCelula(
  titulo: string,
  valor: unknown,
  regras?: RegraSinal[],
): Nivel {
  if (!regras || regras.length === 0) {
    return nivelAutomatico(titulo, valor);
  }
  let nivel: Nivel = "verde";
  for (const regra of regras) {
    if (semAcento(regra.coluna) === semAcento(titulo) && valeRegra(regra, valor)) {
      nivel = piorQue(nivel, regra.nivel);
    }
  }
  return nivel;
}

/** Sinal da linha inteira: o pior entre as colunas. */
export function nivelDaLinha(
  titulos: string[],
  valores: unknown[],
  regras?: RegraSinal[],
): Nivel {
  let nivel: Nivel = "verde";
  titulos.forEach((titulo, i) => {
    nivel = piorQue(nivel, nivelDaCelula(titulo, valores[i], regras));
  });
  return nivel;
}

export type GrupoDeColunas = {
  /** Nome do grupo, como "Wan 1". */
  nome: string;
  /** Posição (na lista de colunas visíveis) da coluna que se chama só "Wan 1", se existir. */
  principal: number | null;
  /** Posições das colunas "Wan 1 Ping (ms)", "Wan 1 Down (Mbps)"..., com o resto do nome. */
  itens: { indice: number; rotulo: string }[];
};

/**
 * Agrupa colunas do tipo "Wan 1", "Wan 1 Ping (ms)", "Wan 1 Down (Mbps)": o início "Nome N" é o grupo
 * e o resto vira o rótulo. Só vira grupo se tiver pelo menos duas colunas com o mesmo início.
 */
export function agrupaColunas(titulos: string[]): GrupoDeColunas[] {
  const porNome = new Map<string, GrupoDeColunas>();
  titulos.forEach((titulo, indice) => {
    const parte = /^(.*?\s\d+)\s+(.+)$/.exec(titulo.trim());
    if (parte) {
      const grupo = porNome.get(parte[1]) ?? {
        nome: parte[1],
        principal: null,
        itens: [],
      };
      grupo.itens.push({ indice, rotulo: parte[2] });
      porNome.set(parte[1], grupo);
    }
  });
  titulos.forEach((titulo, indice) => {
    const grupo = porNome.get(titulo.trim());
    if (grupo) {
      grupo.principal = indice;
    }
  });
  return [...porNome.values()].filter(
    (grupo) => grupo.itens.length + (grupo.principal != null ? 1 : 0) >= 2,
  );
}

export type Estrutura = {
  titulo: number;
  subtitulo: number | null;
  etiqueta: number | null;
  grupos: GrupoDeColunas[];
  /** Colunas que viram quadradinhos "rótulo e valor". */
  valores: number[];
};

const indiceDe = (titulos: string[], nome?: string): number | null => {
  if (!nome) {
    return null;
  }
  const i = titulos.findIndex((t) => semAcento(t) === semAcento(nome));
  return i >= 0 ? i : null;
};

/**
 * Decide o papel de cada coluna visível: título, subtítulo, etiqueta, blocos e quadradinhos.
 * Etiqueta automática: a primeira coluna de situação (Status, Disponibilidade...) ou, se não houver,
 * a coluna de percentual de nome "Uso...". No modo lista só há etiqueta se o cartão a pedir.
 */
export function montaEstrutura(
  titulos: string[],
  view: MobileView,
  linhas: unknown[][] = [],
): Estrutura {
  const escondidas = new Set((view.esconder ?? []).map(semAcento));
  const visiveis = titulos.map((_, i) => i).filter((i) => !escondidas.has(semAcento(titulos[i])));

  const titulo = indiceDe(titulos, view.titulo) ?? visiveis[0] ?? 0;

  let etiqueta = indiceDe(titulos, view.etiqueta);
  if (etiqueta == null && view.modo === "cartoes") {
    etiqueta =
      visiveis.find((i) => i !== titulo && ehColunaDeSituacao(titulos[i])) ??
      visiveis.find(
        (i) =>
          i !== titulo &&
          /\buso\b|ocupa/.test(semAcento(titulos[i])) &&
          linhas.some((linha) => ehNumero(linha[i])),
      ) ??
      null;
  }

  let subtitulo = indiceDe(titulos, view.subtitulo);
  if (subtitulo == null && view.modo === "lista") {
    subtitulo =
      visiveis.find(
        (i) =>
          i !== titulo &&
          i !== etiqueta &&
          !ehColunaDeSituacao(titulos[i]) &&
          linhas.some((linha) => typeof linha[i] === "string" && linha[i] !== ""),
      ) ?? null;
  }

  const usadas = new Set<number>([titulo]);
  if (etiqueta != null) {
    usadas.add(etiqueta);
  }
  if (subtitulo != null) {
    usadas.add(subtitulo);
  }

  const grupos =
    view.modo === "cartoes"
      ? agrupaColunas(visiveis.map((i) => titulos[i]))
          .map((grupo) => ({
            nome: grupo.nome,
            principal: grupo.principal != null ? visiveis[grupo.principal] : null,
            itens: grupo.itens.map((item) => ({
              indice: visiveis[item.indice],
              rotulo: item.rotulo,
            })),
          }))
          .filter((grupo) => {
            const indices = [
              ...(grupo.principal != null ? [grupo.principal] : []),
              ...grupo.itens.map((item) => item.indice),
            ];
            return !indices.some((i) => usadas.has(i));
          })
      : [];

  grupos.forEach((grupo) => {
    if (grupo.principal != null) {
      usadas.add(grupo.principal);
    }
    grupo.itens.forEach((item) => usadas.add(item.indice));
  });

  return {
    titulo,
    subtitulo,
    etiqueta,
    grupos,
    valores: visiveis.filter((i) => !usadas.has(i)),
  };
}
