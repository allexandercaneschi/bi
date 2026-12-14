/**
 * ALL · Indicador — um número (ou uma frase curta) em destaque.
 *
 * Colunas (só a primeira linha é usada):
 *   1ª coluna ........ o valor ("6h 18min", 68, "Ana usou o computador...")
 *   "Rótulo" ......... (opcional) texto acima do valor; sem ele, usa o nome da 1ª coluna
 *   "Detalhe" ........ (opcional) frase curta abaixo do valor
 *   "Cor" ............ (opcional) verde | amarelo | laranja | cinza | azul | roxo | #hex
 *   "Sufixo" ......... (opcional) texto logo após o valor (ex.: "%")
 * Em "Exibição" dá para escolher a coluna do valor e trocar rótulo, detalhe, prefixo, sufixo, cor,
 * casas decimais, alinhamento, faixa colorida e tamanho (o que ficar vazio vem da consulta).
 */
import type { VisualizationProps } from "metabase/visualizations/types";

import {
  AZUL,
  CORES_OPCOES,
  ESTILO_RAIZ,
  SemDados,
  achaColuna,
  colunaDe,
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
  identifier: "custom:all-indicador",
  iconName: "gauge",
  nome: "ALL · Indicador",
  largura: 6,
  altura: 3,
  settings: {
    "all.coluna_valor": opcaoColuna("Coluna do valor"),
    "all.rotulo": opcaoTexto("Rótulo", "", "O da consulta"),
    "all.detalhe": opcaoTexto("Detalhe", "", "O da consulta"),
    "all.prefixo": opcaoTexto("Prefixo", "", "Ex.: R$ "),
    "all.sufixo": opcaoTexto("Sufixo", "", "O da consulta"),
    "all.casas": opcaoNumero("Casas decimais", 1, "1"),
    "all.cor": opcaoLista("Cor", [["auto", "A da consulta"], ...CORES_OPCOES], "auto"),
    "all.alinhamento": opcaoLista(
      "Alinhamento",
      [
        ["esquerda", "À esquerda"],
        ["centro", "Centralizado"],
      ],
      "esquerda",
    ),
    "all.faixa": opcaoSim("Mostrar faixa colorida"),
    "all.tamanho": opcaoTamanho(),
  },
});

export function AllIndicador(props: VisualizationProps) {
  const { rows, cols } = dadosDe(props);
  if (!rows.length || !cols.length) {
    return <SemDados />;
  }
  const row = rows[0];
  const iRotulo = achaColuna(cols, ["Rótulo", "Rotulo"]);
  const iDetalhe = achaColuna(cols, ["Detalhe"]);
  const iCor = achaColuna(cols, ["Cor"]);
  const iSufixo = achaColuna(cols, ["Sufixo"]);

  const iValor = colunaDe(props, "all.coluna_valor", cols, 0);
  const casas = Math.min(6, Math.max(0, Math.round(numeroDe(props, "all.casas") ?? 1)));
  const sufixo = textoDe(props, "all.sufixo") || (iSufixo >= 0 ? String(row[iSufixo] ?? "") : "");
  const valor = textoDe(props, "all.prefixo") + formataNumero(row[iValor], casas) + sufixo;
  const rotulo = textoDe(props, "all.rotulo") || (iRotulo >= 0 ? String(row[iRotulo] ?? "") : "");
  const detalhe =
    textoDe(props, "all.detalhe") || (iDetalhe >= 0 ? String(row[iDetalhe] ?? "") : "");
  const escolhida = textoDe(props, "all.cor", "auto");
  const cor =
    escolhida !== "auto" ? corDe(escolhida, AZUL) : iCor >= 0 ? corDe(row[iCor], AZUL) : AZUL;
  const frase = valor.length > 24;
  const centro = textoDe(props, "all.alinhamento", "esquerda") === "centro";
  const grande = textoDe(props, "all.tamanho", "normal") === "grande";

  return (
    <div
      style={{
        ...ESTILO_RAIZ,
        display: "flex",
        alignItems: "stretch",
        gap: 12,
        overflow: "hidden",
      }}
    >
      {simDe(props, "all.faixa") && (
        <div
          style={{
            width: 6,
            borderRadius: 3,
            background: cor,
            flexShrink: 0,
          }}
        />
      )}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          minWidth: 0,
          flex: 1,
          textAlign: centro ? "center" : "left",
        }}
      >
        {rotulo && (
          <div
            style={{
              fontSize: grande ? 18 : 13,
              color: "var(--mb-color-text-secondary)",
              fontWeight: 600,
              marginBottom: 4,
            }}
          >
            {rotulo}
          </div>
        )}
        <div
          style={{
            fontSize: frase
              ? `clamp(15px, min(16cqh, 4.2cqw), ${grande ? 34 : 24}px)`
              : `clamp(22px, min(${grande ? 40 : 30}cqh, 14cqw), ${grande ? 96 : 56}px)`,
            fontWeight: frase ? 600 : 800,
            lineHeight: frase ? 1.35 : 1.05,
            letterSpacing: frase ? 0 : "-0.02em",
            overflowWrap: "anywhere",
          }}
        >
          {valor}
        </div>
        {detalhe && (
          <div
            style={{
              fontSize: grande ? 17 : 13,
              color: "var(--mb-color-text-secondary)",
              marginTop: 6,
              lineHeight: 1.35,
            }}
          >
            {detalhe}
          </div>
        )}
      </div>
    </div>
  );
}

Object.assign(AllIndicador, DEFINICAO);
