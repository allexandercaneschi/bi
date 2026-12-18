// Fork ALL: opções "Celular e cartões" da tabela. Escolhe se a tabela aparece como
// tabela, lista (com bolinha de sinal) ou cartões, e em quais telas. O valor fica em
// visualization_settings["all.mobileView"] (ver dashboard/all-mobile-view.ts).
import type { MobileView } from "metabase/dashboard/all-mobile-view";
import { MultiSelect, SegmentedControl, Select, Stack, Text } from "metabase/ui";

import type { ChartSettingWidgetProps } from "./types";

type Props = Omit<ChartSettingWidgetProps<MobileView>, "onChangeSettings"> & {
  /** Nomes das colunas da tabela, como aparecem no cabeçalho. */
  colunas?: string[];
};

const AUTOMATICO = "__auto__";

export const ChartSettingAllMobileView = ({
  value,
  onChange,
  colunas = [],
}: Props) => {
  const modo = value?.modo ?? "tabela";
  const onde = value?.onde ?? "celular";

  const opcoes = colunas.map((nome) => ({ value: nome, label: nome }));
  const comAutomatico = (rotulo: string) => [
    { value: AUTOMATICO, label: rotulo },
    ...opcoes,
  ];

  const muda = (mudancas: Partial<MobileView> & { modo?: string }) => {
    const proximoModo = (mudancas.modo ?? modo) as MobileView["modo"] | "tabela";
    if (proximoModo === "tabela") {
      // volta ao normal: remove a configuração
      onChange(undefined);
      return;
    }
    const proximo = { ...value, ...mudancas, modo: proximoModo } as MobileView;
    // campos vazios saem do objeto, para não ficar lixo salvo
    (["titulo", "subtitulo", "etiqueta"] as const).forEach((campo) => {
      if (!proximo[campo]) {
        delete proximo[campo];
      }
    });
    if (!proximo.esconder || proximo.esconder.length === 0) {
      delete proximo.esconder;
    }
    if (proximo.onde === "celular") {
      delete proximo.onde;
    }
    onChange(proximo);
  };

  const escolha = (campo: "titulo" | "subtitulo" | "etiqueta") => ({
    data: comAutomatico("Automático"),
    value: value?.[campo] ?? AUTOMATICO,
    onChange: (nome: string | null) =>
      muda({ [campo]: !nome || nome === AUTOMATICO ? undefined : nome }),
    searchable: true,
    comboboxProps: { withinPortal: true },
  });

  return (
    <Stack gap="sm">
      <SegmentedControl
        fullWidth
        value={modo}
        onChange={(novo) => muda({ modo: novo })}
        data={[
          { label: "Tabela", value: "tabela" },
          { label: "Lista", value: "lista" },
          { label: "Cartões", value: "cartoes" },
        ]}
      />
      {modo !== "tabela" && (
        <>
          <Text size="sm" c="text-secondary">
            Lista: uma linha por item com bolinha verde, amarela ou vermelha;
            tocar abre o restante. Cartões: um cartão por linha com tudo
            visível.
          </Text>
          <SegmentedControl
            fullWidth
            value={onde}
            onChange={(novo) => muda({ onde: novo as MobileView["onde"] })}
            data={[
              { label: "Só no celular", value: "celular" },
              { label: "Em todas as telas", value: "todas" },
            ]}
          />
          <Select label="Título" {...escolha("titulo")} />
          {modo === "lista" && (
            <Select label="Texto abaixo do título" {...escolha("subtitulo")} />
          )}
          <Select label="Etiqueta (situação)" {...escolha("etiqueta")} />
          <MultiSelect
            label="Colunas escondidas"
            data={opcoes}
            value={value?.esconder ?? []}
            onChange={(nomes) => muda({ esconder: nomes })}
            placeholder="Nenhuma"
            searchable
            comboboxProps={{ withinPortal: true }}
          />
        </>
      )}
    </Stack>
  );
};
