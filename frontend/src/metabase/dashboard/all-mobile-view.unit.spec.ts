import {
  getMobileView,
  valeNestaTela,
  montaEstrutura,
  nivelDaCelula,
  nivelDaLinha,
} from "./all-mobile-view";

const FIREWALL = [
  "Host",
  "Disponibilidade",
  "CPU %",
  "Memória %",
  "Wan 1",
  "Wan 2",
  "Wan 1 Ping (ms)",
  "Wan 1 Down (Mbps)",
  "Wan 1 Up (Mbps)",
  "Wan 2 Ping (ms)",
  "Wan 2 Down (Mbps)",
  "Wan 2 Up (Mbps)",
];

describe("all-mobile-view", () => {
  it("só lê all.mobileView com modo válido", () => {
    expect(getMobileView({ visualization_settings: {} })).toBeNull();
    expect(
      getMobileView({
        visualization_settings: { "all.mobileView": { modo: "x" } },
      }),
    ).toBeNull();
    expect(
      getMobileView({
        visualization_settings: { "all.mobileView": { modo: "lista" } },
      }),
    ).toEqual({ modo: "lista" });
  });

  it("agrupa Wan 1 e Wan 2 no cartão de firewall", () => {
    const e = montaEstrutura(FIREWALL, { modo: "cartoes" });
    expect(e.titulo).toBe(0);
    expect(e.etiqueta).toBe(1);
    expect(e.grupos.map((g) => g.nome)).toEqual(["Wan 1", "Wan 2"]);
    expect(e.grupos[0].principal).toBe(4);
    expect(e.grupos[0].itens.map((i) => i.rotulo)).toEqual([
      "Ping (ms)",
      "Down (Mbps)",
      "Up (Mbps)",
    ]);
    expect(e.valores).toEqual([2, 3]);
  });

  it("usa o sinal automático por percentual e situação", () => {
    expect(nivelDaCelula("CPU %", 95)).toBe("vermelho");
    expect(nivelDaCelula("Memória %", 83)).toBe("amarelo");
    expect(nivelDaCelula("Disco C %", 65)).toBe("verde");
    expect(nivelDaCelula("Disponibilidade", "Indisponível")).toBe("vermelho");
    expect(nivelDaCelula("Status", "Offline")).toBe("vermelho");
    expect(nivelDaCelula("Status", "Online")).toBe("verde");
    expect(
      nivelDaLinha(["Host", "Status", "CPU %"], ["a", "Online", 85]),
    ).toBe("amarelo");
  });

  it("'Sem dados' é neutro e não pesa no sinal da linha", () => {
    expect(nivelDaCelula("Wan 1", "Sem dados")).toBe("neutro");
    expect(nivelDaCelula("Status", "N/D")).toBe("neutro");
    expect(nivelDaCelula("Wan 2", "-")).toBe("neutro");
    expect(nivelDaLinha(["Host", "Wan 1"], ["a", "Sem dados"])).toBe("verde");
    expect(
      nivelDaLinha(["Status", "CPU %"], ["Sem dados", 95]),
    ).toBe("vermelho");
  });

  it("regras do cartão substituem as automáticas", () => {
    const regras = [
      { coluna: "Uso da Cota", nivel: "amarelo" as const, maiorOuIgual: 70 },
      { coluna: "Uso da Cota", nivel: "vermelho" as const, maiorOuIgual: 100 },
    ];
    expect(nivelDaCelula("Uso da Cota", 29, regras)).toBe("verde");
    expect(nivelDaCelula("Uso da Cota", 85, regras)).toBe("amarelo");
    expect(nivelDaCelula("Uso da Cota", 203, regras)).toBe("vermelho");
  });

  it("modo lista usa o primeiro texto como subtítulo", () => {
    const e = montaEstrutura(
      ["Host", "Status", "Usuário", "CPU %"],
      { modo: "lista" },
      [["E1", "Online", "rosana", 16]],
    );
    expect(e.subtitulo).toBe(2);
    expect(e.valores).toEqual([1, 3]);
  });

  it("'onde' escolhe em quais telas a tabela vira lista ou cartões", () => {
    const celular = { modo: "lista" as const };
    const todas = { modo: "cartoes" as const, onde: "todas" as const };
    expect(valeNestaTela(null, true)).toBe(false);
    expect(valeNestaTela(celular, true)).toBe(true);
    expect(valeNestaTela(celular, false)).toBe(false);
    expect(valeNestaTela(todas, false)).toBe(true);
  });
});
