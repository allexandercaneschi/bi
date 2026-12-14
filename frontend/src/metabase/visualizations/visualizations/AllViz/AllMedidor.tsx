/**
 * ALL · Medidor de uso — quanto cada item está usando (CPU, memória, disco, cota), com cor por faixa.
 *
 * Colunas:
 *   1ª coluna ............ nome do item (computador, servidor, disco...)
 *   cada coluna numérica . um medidor; o nome da coluna é o título (ex.: "CPU", "Memória", "Disco C")
 *   "Detalhe" ............ (opcional) frase curta abaixo do nome
 * Com uma linha só, mostra mostradores grandes (meia-lua); com várias, uma lista de barras.
 * Em "Exibição": coluna do nome, formato, atenção (80), alerta (90), máximo (100), sufixo (%) e se
 * maior é pior (uso de disco) ou melhor (disponibilidade).
 * Clicar num item usa o clique configurado na 1ª coluna.
 */
import type { VisualizationProps } from "metabase/visualizations/types";

import {
  AMARELO,
  ESTILO_RAIZ,
  PARADO,
  SemDados,
  VERDE,
  VERMELHO,
  achaColuna,
  clica,
  clicavel,
  colunaDe,
  colunaNumerica,
  dadosDe,
  definicao,
  ehNumero,
  formataNumero,
  numeroDe,
  opcaoColuna,
  opcaoLista,
  opcaoNumero,
  opcaoTexto,
  textoDe,
} from "./shared";

const DEFINICAO = definicao({
  identifier: "custom:all-medidor",
  iconName: "gauge",
  nome: "ALL · Medidor de uso",
  largura: 12,
  altura: 6,
  settings: {
    "all.coluna_nome": opcaoColuna("Coluna do nome"),
    "all.formato": opcaoLista(
      "Formato",
      [
        ["auto", "Mostrador quando há um item"],
        ["barras", "Sempre em barras"],
      ],
      "auto",
    ),
    "all.sentido": opcaoLista(
      "Cores",
      [
        ["maior_pior", "Maior é pior"],
        ["maior_melhor", "Maior é melhor"],
      ],
      "maior_pior",
    ),
    "all.atencao": opcaoNumero("Atenção a partir de", 80, "80"),
    "all.alerta": opcaoNumero("Alerta a partir de", 90, "90"),
    "all.maximo": opcaoNumero("Máximo", 100, "100"),
    "all.sufixo": opcaoTexto("Sufixo", "%"),
  },
});

export function AllMedidor(props: VisualizationProps) {
  const { rows, cols } = dadosDe(props);
  const iNome = colunaDe(props, "all.coluna_nome", cols, 0);
  const iDetalhe = achaColuna(cols, ["Detalhe"]);
  const medidas = cols
    .map((c, i) => ({ i, titulo: String(c.display_name ?? c.name) }))
    .filter((m) => m.i !== iNome && m.i !== iDetalhe && colunaNumerica(cols, rows, m.i));
  if (!rows.length || !medidas.length) {
    return <SemDados />;
  }

  const atencao = numeroDe(props, "all.atencao") ?? 80;
  const alerta = numeroDe(props, "all.alerta") ?? 90;
  const maximo = numeroDe(props, "all.maximo") || 100;
  const sufixo = textoDe(props, "all.sufixo", "%");
  const melhor = textoDe(props, "all.sentido", "maior_pior") === "maior_melhor";

  const corDoValor = (v: unknown) => {
    if (!ehNumero(v)) {
      return PARADO;
    }
    const n = v as number;
    if (n >= alerta) {
      return melhor ? VERDE : VERMELHO;
    }
    if (n >= atencao) {
      return AMARELO;
    }
    return melhor ? VERMELHO : VERDE;
  };
  const texto = (v: unknown) => (ehNumero(v) ? `${formataNumero(v)}${sufixo}` : "—");
  const fracao = (v: unknown) =>
    ehNumero(v) ? Math.min(1, Math.max(0, (v as number) / maximo)) : 0;

  if (rows.length === 1 && textoDe(props, "all.formato", "auto") === "auto") {
    const r = rows[0];
    const podeClicar = clicavel(props, 0, iNome);
    const detalhe = iDetalhe >= 0 ? String(r[iDetalhe] ?? "") : "";
    return (
      <div
        onClick={(e) => clica(props, 0, iNome, e)}
        style={{
          ...ESTILO_RAIZ,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: 6,
          overflow: "hidden",
          cursor: podeClicar ? "pointer" : "default",
        }}
      >
        <div style={{ textAlign: "center", fontWeight: 700, fontSize: 14 }}>
          {String(r[iNome] ?? "")}
        </div>
        <div style={{ display: "flex", justifyContent: "center", gap: 18, minHeight: 0 }}>
          {medidas.map((m) => (
            <div key={m.i} style={{ flex: "1 1 0", maxWidth: 220, minWidth: 0, textAlign: "center" }}>
              <svg viewBox="0 0 120 70" style={{ width: "100%", maxHeight: "62cqh" }}>
                <path
                  d="M 10 62 A 50 50 0 0 1 110 62"
                  fill="none"
                  stroke="var(--mb-color-background-tertiary)"
                  strokeWidth={12}
                  strokeLinecap="round"
                />
                {fracao(r[m.i]) > 0 && (
                  <path
                    d="M 10 62 A 50 50 0 0 1 110 62"
                    fill="none"
                    stroke={corDoValor(r[m.i])}
                    strokeWidth={12}
                    strokeLinecap="round"
                    pathLength={100}
                    strokeDasharray={`${100 * fracao(r[m.i])} 200`}
                  />
                )}
                <text
                  x={60}
                  y={60}
                  textAnchor="middle"
                  fontSize={20}
                  fontWeight={800}
                  fill="var(--mb-color-text-primary)"
                >
                  {texto(r[m.i])}
                </text>
              </svg>
              <div style={{ fontSize: 12, color: "var(--mb-color-text-secondary)", fontWeight: 600 }}>
                {m.titulo}
              </div>
            </div>
          ))}
        </div>
        {detalhe && (
          <div style={{ textAlign: "center", fontSize: 12, color: "var(--mb-color-text-secondary)" }}>
            {detalhe}
          </div>
        )}
      </div>
    );
  }

  const colunas = `minmax(110px, 1.3fr) repeat(${medidas.length}, minmax(80px, 1fr))`;
  return (
    <div style={{ ...ESTILO_RAIZ, display: "flex", flexDirection: "column", gap: 8 }}>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: colunas,
          gap: 14,
          fontSize: 12,
          fontWeight: 600,
          color: "var(--mb-color-text-secondary)",
        }}
      >
        <span />
        {medidas.map((m) => (
          <span key={m.i}>{m.titulo}</span>
        ))}
      </div>
      {rows.map((r, ri) => {
        const podeClicar = clicavel(props, ri, iNome);
        const detalhe = iDetalhe >= 0 ? String(r[iDetalhe] ?? "") : "";
        return (
          <div
            key={ri}
            onClick={(e) => clica(props, ri, iNome, e)}
            style={{
              display: "grid",
              gridTemplateColumns: colunas,
              gap: 14,
              alignItems: "center",
              cursor: podeClicar ? "pointer" : "default",
            }}
          >
            <div style={{ minWidth: 0 }} title={[r[iNome], detalhe].filter(Boolean).join(" · ")}>
              <div
                style={{
                  fontSize: 13,
                  fontWeight: 600,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {String(r[iNome] ?? "")}
              </div>
              {detalhe && (
                <div
                  style={{
                    fontSize: 11,
                    color: "var(--mb-color-text-secondary)",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {detalhe}
                </div>
              )}
            </div>
            {medidas.map((m) => (
              <div key={m.i} style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                <div
                  style={{
                    flex: 1,
                    height: 9,
                    borderRadius: 5,
                    background: "var(--mb-color-background-tertiary)",
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      width: `${100 * fracao(r[m.i])}%`,
                      height: "100%",
                      borderRadius: 5,
                      background: corDoValor(r[m.i]),
                    }}
                  />
                </div>
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    minWidth: 44,
                    textAlign: "right",
                    whiteSpace: "nowrap",
                    color:
                      ehNumero(r[m.i]) && corDoValor(r[m.i]) !== VERDE
                        ? corDoValor(r[m.i])
                        : "inherit",
                  }}
                >
                  {texto(r[m.i])}
                </span>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

Object.assign(AllMedidor, DEFINICAO);
