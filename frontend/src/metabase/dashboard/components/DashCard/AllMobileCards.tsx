/**
 * Fork ALL: tabela como cartões no celular (ver all-mobile-view.ts).
 * Só aparece quando o cartão do painel tem "all.mobileView" e a tela é de celular; no computador a
 * tabela é a de sempre.
 */
import { useMemo, useState } from "react";

import {
  type Estrutura,
  type MobileView,
  type Nivel,
  montaEstrutura,
  nivelDaCelula,
  nivelDaLinha,
} from "metabase/dashboard/all-mobile-view";
import { formatValue } from "metabase/visualizations/lib/formatting";
import { getTitleForColumn } from "metabase/visualizations/lib/settings/column";
import { getComputedSettingsForSeries } from "metabase/visualizations/lib/settings/visualization";
import type { DatasetColumn, RowValue, Series } from "metabase-types/api";

const COR: Record<Nivel, string> = {
  verde: "#1baf7a",
  amarelo: "#eda100",
  vermelho: "#e5555a",
  neutro: "#8a94a6",
};

const TEXTO_SECUNDARIO = "var(--mb-color-text-secondary)";
const BORDA = "var(--mb-color-border)";

type Props = {
  series: Series;
  view: MobileView;
};

export function AllMobileCards({ series, view }: Props) {
  const dados = useMemo(() => {
    const data = series[0]?.data;
    if (!data) {
      return null;
    }
    const settings = getComputedSettingsForSeries(series);
    const colunasTabela = (settings["table.columns"] ?? []) as {
      name: string;
      enabled: boolean;
    }[];
    // Mesmas colunas e mesma ordem que a tabela mostraria.
    let indices = data.cols.map((_, i) => i);
    if (colunasTabela.length > 0) {
      const ordenadas = colunasTabela
        .filter((c) => c.enabled)
        .map((c) => data.cols.findIndex((col) => col.name === c.name))
        .filter((i) => i >= 0);
      if (ordenadas.length > 0) {
        indices = ordenadas;
      }
    }
    indices = indices.filter(
      (i) => data.cols[i].visibility_type !== "details-only",
    );

    const colunas = indices.map((i) => data.cols[i]);
    const titulos = colunas.map((col) => getTitleForColumn(col, series, settings));
    const linhas = data.rows.map((linha) => indices.map((i) => linha[i]));
    const formata = (valor: RowValue, col: DatasetColumn) =>
      valor == null || valor === ""
        ? "—"
        : String(
            formatValue(valor, {
              ...settings.column?.(col),
              jsx: false,
              majorWidth: 0,
            }),
          );
    return { titulos, colunas, linhas, formata };
  }, [series]);

  if (!dados || dados.linhas.length === 0) {
    return (
      <div style={{ padding: 12, color: TEXTO_SECUNDARIO, fontSize: 14 }}>
        Sem dados no período escolhido.
      </div>
    );
  }

  const { titulos, colunas, linhas, formata } = dados;
  const estrutura = montaEstrutura(titulos, view, linhas);

  return (
    <div
      style={{
        height: "100%",
        overflowY: "auto",
        overflowX: "hidden",
        padding: "4px 8px 8px",
        display: "flex",
        flexDirection: "column",
        gap: 8,
        boxSizing: "border-box",
      }}
    >
      {linhas.map((linha, i) =>
        view.modo === "lista" ? (
          <LinhaDaLista
            key={i}
            linha={linha}
            titulos={titulos}
            colunas={colunas}
            formata={formata}
            estrutura={estrutura}
            view={view}
          />
        ) : (
          <Cartao
            key={i}
            linha={linha}
            titulos={titulos}
            colunas={colunas}
            formata={formata}
            estrutura={estrutura}
            view={view}
          />
        ),
      )}
    </div>
  );
}

type ItemProps = {
  linha: RowValue[];
  titulos: string[];
  colunas: DatasetColumn[];
  formata: (valor: RowValue, col: DatasetColumn) => string;
  estrutura: Estrutura;
  view: MobileView;
};

function Etiqueta({ texto, nivel }: { texto: string; nivel: Nivel }) {
  return (
    <span
      style={{
        flexShrink: 0,
        fontSize: 12,
        fontWeight: 700,
        color: COR[nivel],
        background: `${COR[nivel]}22`,
        borderRadius: 999,
        padding: "2px 10px",
        whiteSpace: "nowrap",
      }}
    >
      {texto}
    </span>
  );
}

function Valor({
  rotulo,
  texto,
  nivel,
}: {
  rotulo: string;
  texto: string;
  nivel?: Nivel;
}) {
  return (
    <div style={{ minWidth: 0 }}>
      <div
        style={{
          fontSize: 11,
          color: TEXTO_SECUNDARIO,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {rotulo}
      </div>
      <div
        style={{
          fontSize: 15,
          fontWeight: 700,
          color: nivel && nivel !== "verde" ? COR[nivel] : undefined,
          overflowWrap: "anywhere",
        }}
      >
        {texto}
      </div>
    </div>
  );
}

function Cartao({
  linha,
  titulos,
  colunas,
  formata,
  estrutura,
  view,
}: ItemProps) {
  const { titulo, etiqueta, grupos, valores } = estrutura;
  const nivelDe = (i: number) =>
    nivelDaCelula(titulos[i], linha[i], view.sinal);
  const nivelEtiqueta = etiqueta != null ? nivelDe(etiqueta) : "verde";

  return (
    <div
      style={{
        border: `1px solid ${BORDA}`,
        borderLeft: `4px solid ${
          COR[nivelDaLinha(titulos, linha, view.sinal)]
        }`,
        borderRadius: 8,
        padding: "10px 12px",
        display: "flex",
        flexDirection: "column",
        gap: 8,
        flexShrink: 0,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <div
          style={{
            fontSize: 15,
            fontWeight: 700,
            minWidth: 0,
            overflowWrap: "anywhere",
          }}
        >
          {formata(linha[titulo], colunas[titulo])}
        </div>
        {etiqueta != null && (
          <Etiqueta
            texto={formata(linha[etiqueta], colunas[etiqueta])}
            nivel={nivelEtiqueta}
          />
        )}
      </div>

      {valores.length > 0 && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: "6px 12px",
          }}
        >
          {valores.map((i) => (
            <Valor
              key={i}
              rotulo={titulos[i]}
              texto={formata(linha[i], colunas[i])}
              nivel={nivelDe(i)}
            />
          ))}
        </div>
      )}

      {grupos.map((grupo) => (
        <div
          key={grupo.nome}
          style={{
            background: "var(--mb-color-background-secondary)",
            borderRadius: 6,
            padding: "8px 10px",
            display: "flex",
            flexDirection: "column",
            gap: 6,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <span style={{ fontSize: 13, fontWeight: 700 }}>{grupo.nome}</span>
            {grupo.principal != null && (
              <Etiqueta
                texto={formata(
                  linha[grupo.principal],
                  colunas[grupo.principal],
                )}
                nivel={nivelDe(grupo.principal)}
              />
            )}
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: `repeat(${Math.min(
                3,
                Math.max(1, grupo.itens.length),
              )}, 1fr)`,
              gap: "6px 12px",
            }}
          >
            {grupo.itens.map((item) => (
              <Valor
                key={item.indice}
                rotulo={item.rotulo}
                texto={formata(linha[item.indice], colunas[item.indice])}
                nivel={nivelDe(item.indice)}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function LinhaDaLista({
  linha,
  titulos,
  colunas,
  formata,
  estrutura,
  view,
}: ItemProps) {
  const [aberta, setAberta] = useState(false);
  const { titulo, subtitulo, etiqueta, valores } = estrutura;
  const nivel = nivelDaLinha(titulos, linha, view.sinal);
  // O texto de situação ("Online", "Indisponível") fica ao lado do nome.
  const situacao = etiqueta ?? valores.find((i) => /status|situa|disponib/i.test(titulos[i]));
  const detalhes = valores.filter((i) => i !== situacao);

  return (
    <div
      style={{
        border: `1px solid ${BORDA}`,
        borderRadius: 8,
        flexShrink: 0,
      }}
    >
      <button
        type="button"
        onClick={() => setAberta((v) => !v)}
        aria-expanded={aberta}
        style={{
          all: "unset",
          boxSizing: "border-box",
          width: "100%",
          cursor: "pointer",
          padding: "10px 12px",
          display: "flex",
          alignItems: "center",
          gap: 10,
        }}
      >
        <span
          aria-label={nivel}
          style={{
            width: 14,
            height: 14,
            borderRadius: "50%",
            background: COR[nivel],
            flexShrink: 0,
          }}
        />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span
            style={{
              display: "block",
              fontSize: 15,
              fontWeight: 700,
              overflowWrap: "anywhere",
            }}
          >
            {formata(linha[titulo], colunas[titulo])}
          </span>
          {(subtitulo != null || situacao != null) && (
            <span
              style={{
                display: "block",
                fontSize: 12,
                color: TEXTO_SECUNDARIO,
                overflowWrap: "anywhere",
              }}
            >
              {[situacao, subtitulo]
                .filter((i): i is number => i != null)
                .map((i) => formata(linha[i], colunas[i]))
                .join(" · ")}
            </span>
          )}
        </span>
        <span
          aria-hidden
          style={{
            color: TEXTO_SECUNDARIO,
            fontSize: 12,
            transform: aberta ? "rotate(180deg)" : undefined,
          }}
        >
          ▾
        </span>
      </button>
      {aberta && (
        <div
          style={{
            borderTop: `1px solid ${BORDA}`,
            padding: "10px 12px",
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: "6px 12px",
          }}
        >
          {detalhes.map((i) => (
            <Valor
              key={i}
              rotulo={titulos[i]}
              texto={formata(linha[i], colunas[i])}
              nivel={nivelDaCelula(titulos[i], linha[i], view.sinal)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
