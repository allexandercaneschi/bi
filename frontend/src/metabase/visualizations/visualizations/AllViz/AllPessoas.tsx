/**
 * ALL · Cartões de pessoas — um cartão por pessoa (ou computador), com iniciais, tempo e situação.
 *
 * Colunas (todas opcionais, menos a 1ª):
 *   1ª coluna ou "Colaborador" ........ nome. Clicar no cartão usa o clique configurado nessa coluna
 *                                        (ex.: filtro cruzado do painel).
 *   "Tempo" / "Tempo por dia" ......... número grande do cartão
 *   "Dias de uso" ..................... texto pequeno ao lado do tempo
 *   "Produtivo (%)", "Neutro (%)",
 *   "Fora do trabalho (%)" ............ mini barra colorida (neutro = 100 - os outros, se faltar)
 *   "Situação" ........................ etiqueta colorida (Em uso, Sem contato hoje...)
 *   "Computador" ...................... texto abaixo do nome; se tiver clique configurado, clicar nele
 *                                        usa o clique dessa coluna (ex.: filtro por computador)
 *   "Último uso" / "Último contato" ... texto no rodapé
 * Em "Exibição": colunas do nome e do tempo, largura do cartão e o que aparece em cada um.
 */
import type { VisualizationProps } from "metabase/visualizations/types";
import { formatValue } from "metabase/visualizations/lib/formatting";

import {
  CINZA,
  ESTILO_RAIZ,
  LARANJA,
  SemDados,
  VERDE,
  achaColuna,
  clica,
  clicavel,
  colunaDe,
  comAcento,
  corDaSituacao,
  corDoNome,
  dadosDe,
  dataHora,
  definicao,
  ehNumero,
  iniciais,
  numeroDe,
  opcaoColuna,
  opcaoNumero,
  opcaoSim,
  simDe,
  tempoRelativo,
} from "./shared";

const DEFINICAO = definicao({
  identifier: "custom:all-pessoas",
  iconName: "person",
  nome: "ALL · Cartões de pessoas",
  largura: 24,
  altura: 7,
  settings: {
    "all.coluna_nome": opcaoColuna("Coluna do nome"),
    "all.coluna_tempo": opcaoColuna("Coluna do número grande"),
    "all.largura": opcaoNumero("Largura mínima do cartão (px)", 210, "210"),
    "all.iniciais": opcaoSim("Mostrar círculo com iniciais"),
    "all.situacao": opcaoSim("Mostrar situação"),
    "all.barra": opcaoSim("Mostrar barra de produtividade"),
    "all.ultimo": opcaoSim("Mostrar último uso"),
    "all.alerta_fora": opcaoNumero("Destacar fora do trabalho a partir de (%)", 25, "25"),
  },
});

function num(v: unknown): number | null {
  return ehNumero(v) ? (v as number) : null;
}

export function AllPessoas(props: VisualizationProps) {
  const { rows, cols } = dadosDe(props);
  if (!rows.length) {
    return <SemDados />;
  }
  const iNome = colunaDe(
    props,
    "all.coluna_nome",
    cols,
    Math.max(0, achaColuna(cols, ["Colaborador", "Nome", "Pessoa"])),
  );
  const iTempo = colunaDe(
    props,
    "all.coluna_tempo",
    cols,
    achaColuna(cols, ["Tempo", "Tempo por dia", "Tempo trabalhando"]),
  );
  const largura = Math.min(600, Math.max(140, numeroDe(props, "all.largura") ?? 210));
  const alertaFora = numeroDe(props, "all.alerta_fora") ?? 25;
  const iDias = achaColuna(cols, ["Dias de uso", "Dias"]);
  const iProd = achaColuna(cols, ["Produtivo (%)", "Produtivo"]);
  const iNeutro = achaColuna(cols, ["Neutro (%)", "Neutro"]);
  const iFora = achaColuna(cols, ["Fora do trabalho (%)", "Fora do trabalho"]);
  const iSit = achaColuna(cols, ["Situação", "Situacao", "Status"]);
  const iPc = achaColuna(cols, ["Computador", "Dispositivo"]);
  const iUltimo = achaColuna(cols, ["Último uso", "Ultimo uso", "Último contato", "Ultimo contato"]);

  const formata = (v: unknown, ci: number) =>
    v == null
      ? ""
      : String(
          formatValue(v as any, {
            column: cols[ci],
            jsx: false,
          } as any) ?? "",
        );

  return (
    <div style={ESTILO_RAIZ}>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: `repeat(auto-fill, minmax(${largura}px, 1fr))`,
          gap: 10,
        }}
      >
        {rows.map((r, ri) => {
          const nome = String(r[iNome] ?? "");
          const prod = iProd >= 0 ? num(r[iProd]) : null;
          const fora = iFora >= 0 ? num(r[iFora]) : null;
          let neutro = iNeutro >= 0 ? num(r[iNeutro]) : null;
          if (neutro == null && (prod != null || fora != null)) {
            neutro = Math.max(0, 100 - (prod ?? 0) - (fora ?? 0));
          }
          const temBarra =
            simDe(props, "all.barra") && (prod != null || fora != null || neutro != null);
          const situacao =
            simDe(props, "all.situacao") && iSit >= 0 ? String(r[iSit] ?? "") : "";
          const podeClicar = clicavel(props, ri, iNome);
          const pcClicavel = iPc >= 0 && clicavel(props, ri, iPc);
          return (
            <div
              key={ri}
              onClick={(e) => clica(props, ri, iNome, e)}
              style={{
                border: "1px solid var(--mb-color-border)",
                borderRadius: 12,
                padding: "12px 14px",
                background: "var(--mb-color-background-secondary)",
                cursor: podeClicar ? "pointer" : "default",
                display: "flex",
                flexDirection: "column",
                gap: 8,
                minWidth: 0,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                <div
                  style={{
                    display: simDe(props, "all.iniciais") ? "flex" : "none",
                    width: 36,
                    height: 36,
                    borderRadius: "50%",
                    background: corDoNome(nome),
                    color: "#fff",
                    fontWeight: 700,
                    fontSize: 14,
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  {iniciais(nome)}
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    title={nome}
                    style={{
                      fontWeight: 700,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {nome}
                  </div>
                  {iPc >= 0 && r[iPc] != null && (
                    <div
                      onClick={(e) => {
                        if (pcClicavel) {
                          e.stopPropagation();
                          clica(props, ri, iPc, e);
                        }
                      }}
                      title={pcClicavel ? "Clique para filtrar por este computador" : undefined}
                      style={{
                        fontSize: 12,
                        color: pcClicavel
                          ? "var(--mb-color-brand)"
                          : "var(--mb-color-text-secondary)",
                        cursor: pcClicavel ? "pointer" : "inherit",
                        textDecoration: pcClicavel ? "underline dotted" : undefined,
                      }}
                    >
                      {String(r[iPc])}
                    </div>
                  )}
                </div>
              </div>

              {situacao && (
                <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                  <span
                    style={{
                      width: 9,
                      height: 9,
                      borderRadius: "50%",
                      background: corDaSituacao(situacao),
                      flexShrink: 0,
                      boxShadow: `0 0 0 3px color-mix(in srgb, ${corDaSituacao(situacao)} 25%, transparent)`,
                    }}
                  />
                  <span
                    style={{
                      fontSize: 13,
                      fontWeight: 700,
                      color: corDaSituacao(situacao),
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {comAcento(situacao)}
                  </span>
                </div>
              )}

              {iTempo >= 0 && (
                <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                  <span style={{ fontSize: 22, fontWeight: 800 }}>
                    {formata(r[iTempo], iTempo)}
                  </span>
                  <span style={{ fontSize: 12, color: "var(--mb-color-text-secondary)" }}>
                    {cols[iTempo].display_name.toLowerCase().includes("dia") ? "por dia" : ""}
                    {iDias >= 0 && r[iDias] != null
                      ? ` · ${r[iDias]} ${Number(r[iDias]) === 1 ? "dia" : "dias"}`
                      : ""}
                  </span>
                </div>
              )}

              {temBarra && (
                <div>
                  <div
                    style={{
                      display: "flex",
                      height: 8,
                      borderRadius: 4,
                      overflow: "hidden",
                      background: "var(--mb-color-background-tertiary)",
                    }}
                  >
                    <div style={{ width: `${prod ?? 0}%`, background: VERDE }} />
                    <div style={{ width: `${neutro ?? 0}%`, background: CINZA }} />
                    <div style={{ width: `${fora ?? 0}%`, background: LARANJA }} />
                  </div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: 11,
                      marginTop: 4,
                      color: "var(--mb-color-text-secondary)",
                    }}
                  >
                    <span style={{ color: VERDE, fontWeight: 700 }}>
                      {prod != null ? `${Math.round(prod)}% produtivo` : ""}
                    </span>
                    <span
                      style={{
                        color: (fora ?? 0) >= alertaFora ? LARANJA : undefined,
                        fontWeight: 600,
                      }}
                    >
                      {fora != null ? `${Math.round(fora)}% fora do trabalho` : ""}
                    </span>
                  </div>
                </div>
              )}

              {simDe(props, "all.ultimo") && iUltimo >= 0 && r[iUltimo] != null && (
                <div
                  title={dataHora(r[iUltimo]) || formata(r[iUltimo], iUltimo)}
                  style={{ fontSize: 12, color: "var(--mb-color-text-tertiary)" }}
                >
                  {cols[iUltimo].display_name}:{" "}
                  {tempoRelativo(r[iUltimo]) ?? formata(r[iUltimo], iUltimo)}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

Object.assign(AllPessoas, DEFINICAO);
