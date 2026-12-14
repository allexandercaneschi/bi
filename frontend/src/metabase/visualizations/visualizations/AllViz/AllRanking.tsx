/**
 * ALL · Ranking de barras — lista do maior para o menor, com barra proporcional e o valor escrito.
 *
 * Colunas:
 *   1ª coluna ............ rótulo (ex.: programa ou site)
 *   "Tipo" ............... (opcional) dá a cor (Produtivo verde, Neutro cinza, Fora do trabalho laranja...)
 *   1ª coluna numérica ... tamanho da barra
 *   "Tempo" .............. (opcional) texto mostrado à direita no lugar do número
 * Clicar numa linha usa o clique configurado na coluna do nome.
 * Escala da barra: valores em percentual (ex.: "90% · ana" à direita) vão de 0 a 100%; os demais, até o maior.
 * As colunas, a escala, a cor, o limite de linhas, a legenda e o tamanho podem ser mudados em "Exibição".
 */
import type { VisualizationProps } from "metabase/visualizations/types";

import {
  AZUL,
  CORES_OPCOES,
  ESTILO_RAIZ,
  SemDados,
  achaColuna,
  clica,
  clicavel,
  colunaDe,
  colunaNumerica,
  corDe,
  dadosDe,
  definicao,
  formataNumero,
  numeroDe,
  opcaoColuna,
  opcaoLista,
  opcaoNumero,
  opcaoSim,
  opcaoTamanho,
  opcaoTexto,
  simDe,
  textoDe,
} from "./shared";

const DEFINICAO = definicao({
  identifier: "custom:all-ranking",
  iconName: "list",
  nome: "ALL · Ranking de barras",
  largura: 12,
  altura: 8,
  settings: {
    "all.coluna_rotulo": opcaoColuna("Coluna do nome"),
    "all.coluna_valor": opcaoColuna("Coluna do valor (barra)"),
    "all.coluna_cor": opcaoColuna("Coluna que define a cor"),
    "all.coluna_texto": opcaoColuna("Coluna do texto à direita"),
    "all.escala": opcaoLista(
      "Escala da barra",
      [
        ["auto", "Automática (percentual: 0 a 100%)"],
        ["fixa", "Máximo fixo"],
        ["maior", "Pelo maior valor"],
      ],
      "auto",
    ),
    "all.maximo": {
      ...opcaoNumero("Máximo fixo", 100, "100"),
      getHidden: (_series: unknown, settings: any) => settings["all.escala"] !== "fixa",
    },
    "all.sufixo": opcaoTexto("Sufixo do valor", "", "Ex.: %"),
    "all.cor": opcaoLista("Cor da barra (sem coluna de cor)", CORES_OPCOES, "azul"),
    "all.linhas": opcaoNumero("Máximo de linhas", undefined, "Todas"),
    "all.legenda": opcaoSim("Mostrar legenda das cores"),
    "all.tamanho": opcaoTamanho(),
  },
});

/**
 * O valor é um percentual? Vale quando o nome da coluna ou o sufixo tem "%" (mesmo que passe de 100: a barra
 * enche), ou quando o texto à direita repete o valor com "%". Linhas sem texto não entram na conta.
 */
function ehPercentual(
  rows: any[][],
  iValor: number,
  iTexto: number,
  nomeColuna: string,
  sufixo: string,
): boolean {
  const valores = rows.map((r) => Number(r[iValor]) || 0);
  if (!valores.every((v) => v >= 0)) {
    return false;
  }
  if (nomeColuna.includes("%") || sufixo.trim() === "%") {
    return true;
  }
  if (iTexto < 0 || !valores.every((v) => v <= 100)) {
    return false;
  }
  const textos = rows
    .map((r, i) => ({ texto: String(r[iTexto] ?? "").trim(), valor: valores[i] }))
    .filter((x) => x.texto);
  return (
    textos.length > 0 &&
    textos.every((x) => {
      const achado = /^(\d+(?:[.,]\d+)?)\s*%/.exec(x.texto);
      return achado != null && Math.abs(Number(achado[1].replace(",", ".")) - x.valor) <= 1;
    })
  );
}

export function AllRanking(props: VisualizationProps) {
  const { rows: todas, cols } = dadosDe(props);
  const iNome = colunaDe(props, "all.coluna_rotulo", cols, 0);
  // A coluna do nome nunca é a da cor, mesmo que se chame "Tipo" ou "Categoria".
  const nomes = ["Tipo", "Categoria"];
  const iTipo = colunaDe(
    props,
    "all.coluna_cor",
    cols,
    cols.findIndex((c, i) => i !== iNome && achaColuna([c], nomes) === 0),
  );
  const iTexto = colunaDe(props, "all.coluna_texto", cols, achaColuna(cols, ["Tempo", "Texto"]));
  const iValor = colunaDe(
    props,
    "all.coluna_valor",
    cols,
    cols.findIndex(
      (_c, i) => i !== iNome && i !== iTipo && i !== iTexto && colunaNumerica(cols, todas, i),
    ),
  );
  const limite = numeroDe(props, "all.linhas");
  const rows = limite != null && limite > 0 ? todas.slice(0, Math.floor(limite)) : todas;
  if (!rows.length || iValor < 0) {
    return <SemDados />;
  }
  const sufixo = textoDe(props, "all.sufixo");
  const escala = textoDe(props, "all.escala", "auto");
  const maiorValor = Math.max(...rows.map((r) => Number(r[iValor]) || 0), 0) || 1;
  const percentual =
    escala === "auto" &&
    ehPercentual(todas, iValor, iTexto, String(cols[iValor].display_name ?? ""), sufixo);
  const fixo = numeroDe(props, "all.maximo");
  const maximo =
    escala === "fixa" ? (fixo != null && fixo > 0 ? fixo : 100) : percentual ? 100 : maiorValor;
  const corPadrao = corDe(textoDe(props, "all.cor", "azul"), AZUL);
  const grande = textoDe(props, "all.tamanho", "normal") === "grande";
  const bolinha = grande ? 12 : 9;
  const tipos = iTipo >= 0 ? Array.from(new Set(rows.map((r) => String(r[iTipo] ?? "")))) : [];

  return (
    <div
      style={{ ...ESTILO_RAIZ, display: "flex", flexDirection: "column", gap: grande ? 13 : 9 }}
    >
      {rows.map((r, ri) => {
        const cor = iTipo >= 0 ? corDe(r[iTipo], corPadrao) : corPadrao;
        const v = Number(r[iValor]) || 0;
        const podeClicar = clicavel(props, ri, iNome);
        return (
          <div
            key={ri}
            onClick={(e) => clica(props, ri, iNome, e)}
            title={`${r[iNome]}${iTipo >= 0 ? ` (${r[iTipo]})` : ""}`}
            style={{ cursor: podeClicar ? "pointer" : "default" }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 10,
                fontSize: grande ? 18 : 13,
                marginBottom: 3,
              }}
            >
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 7,
                  minWidth: 0,
                  fontWeight: 600,
                }}
              >
                <span
                  style={{
                    width: bolinha,
                    height: bolinha,
                    borderRadius: "50%",
                    background: cor,
                    flexShrink: 0,
                  }}
                />
                <span
                  style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
                >
                  {String(r[iNome] ?? "")}
                </span>
              </span>
              <span style={{ whiteSpace: "nowrap", color: "var(--mb-color-text-secondary)" }}>
                {iTexto >= 0 ? String(r[iTexto] ?? "") : `${formataNumero(v)}${sufixo}`}
              </span>
            </div>
            <div
              style={{
                height: grande ? 12 : 8,
                borderRadius: grande ? 6 : 4,
                background: "var(--mb-color-background-tertiary)",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${Math.min(100, Math.max(2, (100 * v) / maximo))}%`,
                  height: "100%",
                  borderRadius: grande ? 6 : 4,
                  background: cor,
                }}
              />
            </div>
          </div>
        );
      })}
      {simDe(props, "all.legenda") && tipos.length > 1 && (
        <div
          style={{
            display: "flex",
            gap: 14,
            flexWrap: "wrap",
            fontSize: 12,
            color: "var(--mb-color-text-secondary)",
            marginTop: 4,
          }}
        >
          {tipos.map((t) => (
            <span key={t} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <span
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: "50%",
                  background: corDe(t, corPadrao),
                }}
              />
              {t}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

Object.assign(AllRanking, DEFINICAO);
