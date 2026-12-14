/**
 * ALL · Lista de avisos — frases curtas com um ícone de cor, do mais grave ao tudo certo.
 *
 * Colunas:
 *   1ª coluna de texto ... a frase
 *   "Nível" .............. (opcional) alerta | atencao | ok  (sem ela: "atencao")
 *   "Computador",
 *   "Colaborador" ......... (opcionais, não aparecem) clicar no aviso usa o clique configurado na primeira
 *                          dessas colunas que tiver valor (ex.: filtro cruzado do painel)
 * Em "Exibição": coluna da frase, quantidade de avisos, ícone, texto quando não há avisos e tamanho.
 */
import type { VisualizationProps } from "metabase/visualizations/types";

import {
  AMARELO,
  ESTILO_RAIZ,
  LARANJA,
  SemDados,
  VERDE,
  achaColuna,
  clica,
  colunaDe,
  dadosDe,
  definicao,
  numeroDe,
  opcaoColuna,
  opcaoNumero,
  opcaoSim,
  opcaoTamanho,
  opcaoTexto,
  primeiraClicavel,
  semAcento,
  simDe,
  textoDe,
} from "./shared";

const DEFINICAO = definicao({
  identifier: "custom:all-avisos",
  iconName: "warning",
  nome: "ALL · Lista de avisos",
  largura: 12,
  altura: 6,
  settings: {
    "all.coluna_frase": opcaoColuna("Coluna da frase"),
    "all.maximo_itens": opcaoNumero("Máximo de avisos", undefined, "Todos"),
    "all.icone": opcaoSim("Mostrar ícone"),
    "all.vazio": opcaoTexto("Texto quando não há avisos", "Nada fora do normal."),
    "all.tamanho": opcaoTamanho(),
  },
});

// Computador primeiro: um aviso de computador sem contato filtra pelo computador; os demais, pela pessoa.
const COLUNAS_DO_CLIQUE = ["Computador", "Colaborador"];

const NIVEIS: Record<string, { cor: string; simbolo: string; ordem: number }> = {
  alerta: { cor: LARANJA, simbolo: "!", ordem: 0 },
  atencao: { cor: AMARELO, simbolo: "!", ordem: 1 },
  ok: { cor: VERDE, simbolo: "✓", ordem: 2 },
};

export function AllAvisos(props: VisualizationProps) {
  const { rows, cols } = dadosDe(props);
  const iNivel = achaColuna(cols, ["Nível", "Nivel"]);
  const ocultas = new Set(COLUNAS_DO_CLIQUE.map((n) => achaColuna(cols, [n])));
  let iMsg = cols.findIndex((_c, i) => i !== iNivel && !ocultas.has(i));
  if (iMsg < 0) {
    iMsg = 0;
  }
  iMsg = colunaDe(props, "all.coluna_frase", cols, iMsg);
  const limite = numeroDe(props, "all.maximo_itens");
  const comIcone = simDe(props, "all.icone");
  const grande = textoDe(props, "all.tamanho", "normal") === "grande";
  const itens = rows
    .map((r, i) => {
      const chave = iNivel >= 0 ? semAcento(r[iNivel]) : "atencao";
      return { i, texto: String(r[iMsg] ?? ""), nivel: NIVEIS[chave] ?? NIVEIS.atencao };
    })
    .filter((x) => x.texto)
    .sort((a, b) => a.nivel.ordem - b.nivel.ordem || a.i - b.i);
  if (!itens.length) {
    return <SemDados texto={textoDe(props, "all.vazio", "Nada fora do normal.")} />;
  }
  return (
    <div style={{ ...ESTILO_RAIZ, display: "flex", flexDirection: "column", gap: 8 }}>
      {(limite != null && limite > 0 ? itens.slice(0, Math.floor(limite)) : itens).map((x) => {
        const iClique = primeiraClicavel(props, x.i, COLUNAS_DO_CLIQUE);
        return (
        <div
          key={x.i}
          onClick={(e) => iClique >= 0 && clica(props, x.i, iClique, e)}
          title={iClique >= 0 ? "Clique para filtrar a página" : undefined}
          style={{
            cursor: iClique >= 0 ? "pointer" : "default",
            display: "flex",
            gap: 10,
            alignItems: "flex-start",
            padding: "10px 12px",
            borderRadius: 10,
            background: "var(--mb-color-background-secondary)",
            borderLeft: `4px solid ${x.nivel.cor}`,
          }}
        >
          <span
            style={{
              display: comIcone ? "flex" : "none",
              width: 22,
              height: 22,
              borderRadius: "50%",
              background: x.nivel.cor,
              color: "#fff",
              fontWeight: 800,
              fontSize: 13,
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            {x.nivel.simbolo}
          </span>
          <span style={{ lineHeight: 1.4, fontSize: grande ? 18 : undefined }}>{x.texto}</span>
        </div>
        );
      })}
    </div>
  );
}

Object.assign(AllAvisos, DEFINICAO);
