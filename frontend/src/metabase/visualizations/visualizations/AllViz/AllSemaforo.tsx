/**
 * ALL · Semáforo — um quadro por item (servidor, link, rotina de backup...), pintado pela situação.
 *
 * Colunas (uma linha por item; a ordem das linhas é a ordem dos quadros):
 *   1ª coluna ............ nome do item
 *   "Cor" ................ (opcional) verde | amarelo | laranja | vermelho | cinza | azul | #hex
 *   "Situação" ........... (opcional) texto da situação; sem "Cor", a cor sai dele (Online, OK, Falhou...)
 *   "Valor" .............. (opcional) texto em destaque no quadro (ex.: "99%")
 *   "Detalhe" ............ (opcional) frase curta abaixo do nome
 * Em "Exibição": colunas, tamanho (normal ou grande, para TV), quadros por linha e o que aparece.
 * Clicar num quadro usa o clique configurado na 1ª coluna.
 */
import type { VisualizationProps } from "metabase/visualizations/types";

import {
  ESTILO_RAIZ,
  PARADO,
  SemDados,
  achaColuna,
  clica,
  clicavel,
  colunaDe,
  corDaCondicao,
  dadosDe,
  definicao,
  formataNumero,
  numeroDe,
  opcaoColuna,
  opcaoNumero,
  opcaoSim,
  opcaoTamanho,
  simDe,
  textoDe,
} from "./shared";

const DEFINICAO = definicao({
  identifier: "custom:all-semaforo",
  iconName: "grid",
  nome: "ALL · Semáforo",
  largura: 24,
  altura: 5,
  settings: {
    "all.coluna_nome": opcaoColuna("Coluna do nome"),
    "all.coluna_cor": opcaoColuna("Coluna da cor"),
    "all.coluna_situacao": opcaoColuna("Coluna da situação"),
    "all.coluna_valor": opcaoColuna("Coluna do valor"),
    "all.coluna_detalhe": opcaoColuna("Coluna do detalhe"),
    "all.tamanho": opcaoTamanho(),
    "all.por_linha": opcaoNumero("Quadros por linha", undefined, "Automático"),
    "all.mostra_situacao": opcaoSim("Mostrar situação e detalhe"),
    "all.mostra_valor": opcaoSim("Mostrar valor"),
  },
});

export function AllSemaforo(props: VisualizationProps) {
  const { rows, cols } = dadosDe(props);
  if (!rows.length || !cols.length) {
    return <SemDados texto="Nenhum item para mostrar." />;
  }
  const iNome = colunaDe(props, "all.coluna_nome", cols, 0);
  const iCor = colunaDe(props, "all.coluna_cor", cols, achaColuna(cols, ["Cor"]));
  const iSituacao = colunaDe(
    props,
    "all.coluna_situacao",
    cols,
    achaColuna(cols, ["Situação", "Status"]),
  );
  const iValor = colunaDe(props, "all.coluna_valor", cols, achaColuna(cols, ["Valor"]));
  const iDetalhe = colunaDe(props, "all.coluna_detalhe", cols, achaColuna(cols, ["Detalhe"]));
  const grande = textoDe(props, "all.tamanho", "normal") === "grande";
  const porLinha = numeroDe(props, "all.por_linha");
  const mostraSituacao = simDe(props, "all.mostra_situacao");
  const mostraValor = simDe(props, "all.mostra_valor");

  const itens = rows.map((r, i) => {
    const base = iCor >= 0 ? r[iCor] : iSituacao >= 0 ? r[iSituacao] : null;
    return {
      i,
      nome: String(r[iNome] ?? ""),
      cor: corDaCondicao(base, PARADO),
      situacao: iSituacao >= 0 ? String(r[iSituacao] ?? "") : "",
      valor: iValor >= 0 && r[iValor] != null ? formataNumero(r[iValor]) : "",
      detalhe: iDetalhe >= 0 ? String(r[iDetalhe] ?? "") : "",
    };
  });

  return (
    <div
      style={{
        ...ESTILO_RAIZ,
        display: "grid",
        gridTemplateColumns:
          porLinha != null && porLinha >= 1
            ? `repeat(${Math.min(12, Math.floor(porLinha))}, minmax(0, 1fr))`
            : `repeat(auto-fill, minmax(${grande ? 230 : 170}px, 1fr))`,
        gridAutoRows: "min-content",
        alignContent: "start",
        gap: 8,
      }}
    >
      {itens.map((x) => {
        const podeClicar = clicavel(props, x.i, iNome);
        const linha2 = [x.situacao, x.detalhe].filter(Boolean).join(" · ");
        return (
          <div
            key={x.i}
            title={[x.nome, x.valor, linha2].filter(Boolean).join(" · ")}
            onClick={(e) => clica(props, x.i, iNome, e)}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              minWidth: 0,
              padding: grande ? "12px 14px" : "8px 10px",
              borderRadius: 8,
              borderLeft: `6px solid ${x.cor}`,
              background: `color-mix(in srgb, ${x.cor} 16%, transparent)`,
              cursor: podeClicar ? "pointer" : "default",
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: grande ? 18 : 13,
                  fontWeight: 700,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {x.nome}
              </div>
              {mostraSituacao && linha2 && (
                <div
                  style={{
                    fontSize: grande ? 14 : 12,
                    color: "var(--mb-color-text-secondary)",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {linha2}
                </div>
              )}
            </div>
            {mostraValor && x.valor && (
              <div style={{ fontSize: grande ? 24 : 17, fontWeight: 800, whiteSpace: "nowrap" }}>
                {x.valor}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

Object.assign(AllSemaforo, DEFINICAO);
