#!/usr/bin/env python3
"""
ALL Tecnologias - "Monitoramento de atividade" (ALL Watcher) no painel modelo do ALL B.I.

Cria as perguntas (SQL sobre as views do schema `bi` do banco do ALL Watcher, com o marcador __ALL_WATCHER__),
tres sub-abas no painel modelo ("Monitoramento de atividade › Visão geral", "› Dia do colaborador" e
"› Mapa da semana"; o fork mostra o " › " como aba dentro de aba) e os filtros "Colaborador" e "Período"
(o mesmo filtro de datas do Metabase usado em "Atendimentos e Contratos"; padrao: Hoje; no mapa da semana:
ultimos 7 dias). O filtro "Cliente" do painel modelo e reaproveitado. Tambem cria os filtros "Setor", "Computador",
"Programa ou site", "Subcategoria" (varios valores) e "Hora". O cartao "Comunicação" mostra o tempo em WhatsApp
e similares por motivo; "Tempo por subcategoria" e "Programas e sites em detalhe" usam as subcategorias do ALL Watcher
(migracoes 0012 e 0013: bi.atividade.subcategoria/dominio, bi.prints.subcategoria/dominio e bi.subcategorias).

Filtro cruzado: clicar num colaborador, computador, programa, subcategoria, hora ou dia (barra do "Dia a dia") aplica o filtro
do painel correspondente (chaves "cliques"/"clique_grafico" dos cartoes). Uma linha de texto em cada sub-aba mostra
os filtros aplicados e como limpar.

Linguagem pensada para quem nao e de TI: "tempo trabalhando", "programas produtivos", "fora do trabalho".
Tipos: Produtivo / Neutro / Fora do trabalho (classificacao por programa e por site: tabelas categorias_app
e categorias_site do ALL Watcher). "Parado" (sem teclado/mouse) nao conta como tempo trabalhando.

Uso:
  export MB_URL=http://localhost:3002 MB_KEY=mb_...
  python3 all-watcher-painel.py                       # mostra o plano
  python3 all-watcher-painel.py --aplicar [--banco "ALL Watcher"] [--painel 20]
  python3 all-watcher-painel.py --aplicar --grupo-demo   # cria o grupo "Empresa Exemplo (demo)" com o codigo demo-exemplo

Rodar de novo recria a aba (as perguntas antigas da aba sao arquivadas).
"""
import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.request

TAB_NAME = "Monitoramento de atividade"
SEP = " › "
CLIENT_TAG = "all_cliente"
GREEN, GRAY, ORANGE, YELLOW = "#1baf7a", "#a3a29a", "#eb6834", "#eda100"

TIPO = ("CASE n.categoria WHEN 'produtivo' THEN 'Produtivo' WHEN 'neutro' THEN 'Neutro' "
        "WHEN 'improdutivo' THEN 'Fora do trabalho' ELSE 'Parado' END")
HM = "(({m}) / 60)::int || 'h ' || lpad((({m}) % 60)::int::text, 2, '0') || 'min'"

# Periodo (filtro de campo do Metabase), colaborador, computador, programa e hora, comuns a todas as perguntas
# da atividade. O filtro de campo vira "bi"."atividade"."dia" ..., por isso a tabela nao pode ter apelido.
# Cada filtro so vale nas perguntas ligadas a ele (ver "sem" nos cartoes); sem valor, o trecho [[...]] some.
BASE = """WITH n AS (
  SELECT * FROM bi.atividade
  WHERE cliente = '__ALL_WATCHER__'
    AND {{periodo}}
    [[AND setor = {{setor}}]]
    [[AND colaborador = {{colaborador}}]]
    [[AND dispositivo = {{computador}}]]
    [[AND programa = {{programa}}]]
    [[AND hora = {{hora}}]]
    AND {{subcategoria}}
)
"""
# {{subcategoria}} e filtro de campo (como o periodo): aceita varios valores e, vazio, vira 1 = 1.
# Mesmos filtros para bi.dispositivos (apelido d). A view nao tem setor: vale o setor que o colaborador tem na atividade.
FILTRO_DISP = ("[[AND d.colaborador IN (SELECT s.colaborador FROM bi.atividade s "
               "WHERE s.cliente = '__ALL_WATCHER__' AND s.setor = {{setor}})]] "
               "[[AND d.colaborador = {{colaborador}}]] [[AND d.dispositivo = {{computador}}]]")

PCT_PROD = ("COALESCE(round(100.0 * sum(n.seg_ativo) FILTER (WHERE n.categoria = 'produtivo') "
            "/ NULLIF(sum(n.seg_ativo), 0)), 0)::int")
PCT_NEUTRO = ("COALESCE(round(100.0 * sum(n.seg_ativo) FILTER (WHERE n.categoria = 'neutro') "
              "/ NULLIF(sum(n.seg_ativo), 0)), 0)::int")
PCT_FORA = ("COALESCE(round(100.0 * sum(n.seg_ativo) FILTER (WHERE n.categoria = 'improdutivo') "
            "/ NULLIF(sum(n.seg_ativo), 0)), 0)::int")
ORDEM_TIPO = ("CASE n.categoria WHEN 'produtivo' THEN 1 WHEN 'neutro' THEN 2 WHEN 'improdutivo' THEN 3 ELSE 4 END")
# Comunicacao (WhatsApp etc.): bi.atividade.motivo = entre tarefas | dentro da cota | acima da cota (migracao 0009).
MOTIVO = ("CASE n.motivo WHEN 'entre tarefas' THEN 'Entre tarefas' WHEN 'dentro da cota' THEN 'Dentro da cota' "
          "WHEN 'acima da cota' THEN 'Acima da cota' ELSE 'Sem classificação' END")
ORDEM_MOTIVO = ("CASE n.motivo WHEN 'entre tarefas' THEN 1 WHEN 'dentro da cota' THEN 2 "
                "WHEN 'acima da cota' THEN 3 ELSE 4 END")
DIAS_SEMANA = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"]

# Visualizacoes proprias do fork (ALL-FORK.md, "Visualizações próprias"): leem as colunas pelo nome.
# Chaves extras de cada cartao:
#   "cliques": {coluna: filtro} ... clicar na coluna aplica o filtro do painel (filtro cruzado)
#   "clique_grafico": idem, para graficos nativos (o clique vale para o grafico inteiro)
#   "sem": filtros que NAO se aplicam ao cartao (ex.: o mapa de % produtivo nao faz sentido por programa)
# Filtros: setor, colaborador, computador, programa, hora e periodo (o periodo da aba).
CARDS = [
    {"name": "Colaboradores monitorados", "display": "custom:all-indicador", "size": (6, 3), "use": "n",
     "sql": ('SELECT count(DISTINCT n.colaborador) AS "Colaboradores", '
             "'usaram o computador no período' AS \"Detalhe\", 'azul' AS \"Cor\" FROM n"), "viz": {}},
    {"name": "Tempo trabalhando por dia", "display": "custom:all-indicador", "size": (6, 3), "use": "n",
     "description": "Média por colaborador nos dias em que usou o computador. Não conta o tempo parado.",
     "sql": ("SELECT " + HM.format(m="COALESCE(sum(n.seg_ativo) / NULLIF(count(DISTINCT (n.colaborador, n.dia)), 0) / 60, 0)")
             + ' AS "Por colaborador, por dia", '
             "'média por pessoa, por dia (sem o tempo parado)' AS \"Detalhe\", 'azul' AS \"Cor\" FROM n"), "viz": {}},
    {"name": "Tempo em programas produtivos", "display": "custom:all-indicador", "size": (6, 3), "use": "n",
     "description": "Parte do tempo trabalhando que foi em programas e sites do trabalho (ERP, Office, e-mail...).",
     "sql": ("SELECT " + PCT_PROD + " AS \"Produtivo\", '%' AS \"Sufixo\", "
             "'do tempo foi em programas do trabalho' AS \"Detalhe\", "
             "CASE WHEN " + PCT_PROD + " >= 60 THEN 'verde' WHEN " + PCT_PROD + " < 40 THEN 'amarelo' ELSE 'cinza' END "
             "AS \"Cor\" FROM n"), "viz": {}},
    {"name": "Tempo fora do trabalho", "display": "custom:all-indicador", "size": (6, 3), "use": "n",
     "description": "Parte do tempo trabalhando que foi em redes sociais, vídeos, jogos e similares.",
     "sql": ("SELECT " + PCT_FORA + " AS \"Fora do trabalho\", '%' AS \"Sufixo\", "
             "'em redes sociais, vídeos, jogos e similares' AS \"Detalhe\", "
             "CASE WHEN " + PCT_FORA + " >= 25 THEN 'laranja' ELSE 'verde' END AS \"Cor\" FROM n"), "viz": {}},

    {"name": "Como o tempo foi usado", "display": "custom:all-proporcao", "size": (24, 4), "use": "n",
     "description": "Divisão do tempo trabalhando entre programas produtivos, neutros e fora do trabalho.",
     "sql": ("SELECT " + TIPO + ' AS "Tipo", round(sum(n.seg_ativo) / 3600.0, 1) AS "Horas" '
             "FROM n WHERE n.categoria <> 'parado' GROUP BY 1, " + ORDEM_TIPO + " ORDER BY " + ORDEM_TIPO),
     "viz": {"all.unidade": "h"}},

    {"name": "Colaboradores", "display": "custom:all-pessoas", "size": (16, 9), "use": "n",
     "cliques": {"Colaborador": "colaborador"},
     "description": "Clique num cartão para ver só aquele colaborador na página inteira.",
     "sql": ('SELECT n.colaborador AS "Colaborador", '
             + HM.format(m="sum(n.seg_ativo) / NULLIF(count(DISTINCT n.dia), 0) / 60") + ' AS "Tempo por dia", '
             'count(DISTINCT n.dia) AS "Dias de uso", '
             + PCT_PROD + ' AS "Produtivo (%)", ' + PCT_NEUTRO + ' AS "Neutro (%)", ' + PCT_FORA + ' AS "Fora do trabalho (%)", '
             "max(n.fim) AS \"Último uso\" FROM n GROUP BY 1 ORDER BY 6 DESC, 1"),
     "viz": {}},
    {"name": "Pontos de atenção", "display": "custom:all-avisos", "size": (8, 9), "use": "nd",
     "cliques": {"Colaborador": "colaborador", "Computador": "computador"}, "sem": {"programa", "hora", "subcategoria"},
     "description": "Só aparece o que foge do normal. Clique num aviso para ver só aquele colaborador ou computador.",
     "sql": ("""SELECT msg AS "O que chamou a atenção", nivel AS "Nível",
       colaborador AS "Colaborador", computador AS "Computador" FROM (
  SELECT 1 AS o, 'atencao' AS nivel,
         format('%s passou %s%% do tempo em programas e sites fora do trabalho (média da equipe: %s%%).',
                t.colaborador, t.pct, t.media) AS msg,
         t.colaborador AS colaborador, NULL::text AS computador
  FROM (SELECT x.colaborador, x.pct, round(avg(x.pct) OVER ())::int AS media
        FROM (SELECT n.colaborador,
                     round(100.0 * sum(n.seg_ativo) FILTER (WHERE n.categoria = 'improdutivo') / NULLIF(sum(n.seg_ativo), 0))::int AS pct
              FROM n GROUP BY 1) x WHERE x.pct IS NOT NULL) t
  WHERE t.pct >= 25
  UNION ALL
  SELECT 0, 'alerta', format('%s (%s) está sem enviar dados há mais de 1 dia. Pode estar desligado ou sem internet.', d.dispositivo, d.colaborador),
         d.colaborador, d.dispositivo
  FROM bi.dispositivos d
  WHERE d.cliente = '__ALL_WATCHER__' AND d.ativo AND d.situacao = 'Sem contato ha mais de 1 dia' """ + FILTRO_DISP + """
  UNION ALL
  SELECT 3, 'ok', 'Nada fora do normal neste período.', NULL::text, NULL::text
  WHERE NOT EXISTS (SELECT 1 FROM n GROUP BY n.colaborador HAVING
          100.0 * sum(n.seg_ativo) FILTER (WHERE n.categoria = 'improdutivo') / NULLIF(sum(n.seg_ativo), 0) >= 25)
    AND NOT EXISTS (SELECT 1 FROM bi.dispositivos d WHERE d.cliente = '__ALL_WATCHER__' AND d.ativo
                    AND d.situacao = 'Sem contato ha mais de 1 dia' """ + FILTRO_DISP + """)
) z ORDER BY o, msg"""), "viz": {}},

    {"name": "Tempo por subcategoria", "display": "row", "size": (24, 8), "use": "n",
     "clique_grafico": {"Subcategoria": "subcategoria"},
     "description": ("Horas em cada subcategoria (ERP, E-mail, Mensagens...), separadas por tipo de uso. "
                     "Clique numa barra para ver só aquela subcategoria."),
     "sql": ("SELECT COALESCE(n.subcategoria, 'Sem subcategoria') AS \"Subcategoria\", " + TIPO + ' AS "Tipo", '
             'round(sum(n.seg_ativo) / 3600.0, 2) AS "Horas" '
             "FROM n WHERE n.categoria <> 'parado' GROUP BY 1, 2, " + ORDEM_TIPO + " "
             "ORDER BY sum(sum(n.seg_ativo)) OVER (PARTITION BY COALESCE(n.subcategoria, 'Sem subcategoria')) DESC, 1, "
             + ORDEM_TIPO),
     "viz": {"graph.dimensions": ["Subcategoria", "Tipo"], "graph.metrics": ["Horas"],
             "stackable.stack_type": "stacked", "graph.x_axis.title_text": "", "graph.y_axis.title_text": "Horas",
             "series_settings": {"Produtivo": {"color": GREEN}, "Neutro": {"color": GRAY},
                                 "Fora do trabalho": {"color": ORANGE}}}},
    {"name": "Dia a dia", "display": "bar", "size": (24, 6), "use": "n", "clique_grafico": {"Dia": "periodo"},
     "description": "Horas trabalhadas em cada dia, separadas por tipo de uso. Clique numa barra para ver só aquele dia.",
     # Dia como texto AAAA-MM-DD: com data pura o clique mandaria "2026-11-23T00:00:00" e o filtro mostraria "00:00".
     "sql": ("SELECT to_char(n.dia, 'YYYY-MM-DD') AS \"Dia\", " + TIPO + ' AS "Tipo", round(sum(n.seg_ativo) / 3600.0, 1) AS "Horas" '
             "FROM n WHERE n.categoria <> 'parado' GROUP BY 1, 2 ORDER BY 1"),
     "viz": {"graph.dimensions": ["Dia", "Tipo"], "graph.metrics": ["Horas"], "stackable.stack_type": "stacked",
             "graph.x_axis.title_text": "", "graph.y_axis.title_text": "Horas",
             "series_settings": {"Produtivo": {"color": GREEN}, "Neutro": {"color": GRAY},
                                 "Fora do trabalho": {"color": ORANGE}}}},
    {"name": "Comunicação", "display": "bar", "size": (24, 6), "use": "n",
     "clique_grafico": {"Colaborador": "colaborador"},
     "description": ("Minutos por dia em programas e sites de comunicação (WhatsApp, Teams...), por colaborador. "
                     "Entre tarefas e dentro da cota contam como produtivo; acima da cota conta como fora do trabalho. "
                     "Clique numa barra para ver só aquele colaborador."),
     "sql": ('SELECT n.colaborador AS "Colaborador", ' + MOTIVO + ' AS "Motivo", '
             'round(sum(n.seg_ativo) / 60.0 / max(d.dias))::int AS "Minutos por dia" '
             "FROM n JOIN (SELECT colaborador, count(DISTINCT dia) AS dias FROM n GROUP BY 1) d "
             "ON d.colaborador = n.colaborador "
             "WHERE n.comunicacao GROUP BY 1, 2, " + ORDEM_MOTIVO + " ORDER BY 1, " + ORDEM_MOTIVO),
     "viz": {"graph.dimensions": ["Colaborador", "Motivo"], "graph.metrics": ["Minutos por dia"],
             "stackable.stack_type": "stacked", "graph.x_axis.title_text": "",
             "graph.y_axis.title_text": "Minutos por dia",
             "series_settings": {"Entre tarefas": {"color": GREEN}, "Dentro da cota": {"color": YELLOW},
                                 "Acima da cota": {"color": ORANGE}, "Sem classificação": {"color": GRAY}}}},

    {"name": "Resumo do dia", "display": "custom:all-indicador", "size": (24, 3), "use": "n",
     "description": "Escolha um colaborador no filtro Colaborador (ou clique no cartão dele na aba Visão geral).",
     "sql": ("SELECT CASE WHEN count(DISTINCT n.colaborador) = 1 THEN max(n.colaborador) || ' usou o computador em ' "
             "|| count(DISTINCT n.dia) || CASE WHEN count(DISTINCT n.dia) = 1 THEN ' dia' ELSE ' dias' END || ': ' || ("
             + HM.format(m="COALESCE(sum(n.seg_ativo) / 60, 0)") + ") || ' trabalhando, ' || " + PCT_PROD +
             " || '% em programas produtivos.' "
             "WHEN count(DISTINCT n.colaborador) = 0 THEN 'Sem uso do computador no período escolhido.' "
             "ELSE 'Escolha um colaborador no filtro acima para ver o dia dele.' END AS \"Resumo\", "
             "CASE WHEN count(DISTINCT n.colaborador) = 1 THEN CASE WHEN " + PCT_PROD + " >= 60 THEN 'verde' "
             "WHEN " + PCT_PROD + " < 40 THEN 'amarelo' ELSE 'cinza' END ELSE 'azul' END AS \"Cor\" FROM n"),
     "viz": {}},
    {"name": "Uso ao longo do dia", "display": "custom:all-linha-do-tempo", "size": (24, 6), "use": "n",
     "cliques": {"Hora": "hora"},
     "description": ("Em quais horas o computador foi usado e como (soma do período). Espaços vazios = sem uso. "
                     "Clique numa hora para ver só aquela hora."),
     "sql": ('SELECT n.hora AS "Hora", ' + TIPO + ' AS "Tipo", round(sum(n.seg_ativo) / 3600.0, 2) AS "Horas" '
             "FROM n WHERE n.categoria <> 'parado' GROUP BY 1, 2 ORDER BY 1"),
     "viz": {}},
    {"name": "Onde o tempo foi gasto", "display": "custom:all-ranking", "size": (12, 9), "use": "n",
     "cliques": {"Programa ou site": "programa"},
     "description": ("Programas e sites mais usados, com o tipo de cada um. Clique num item para ver só ele. "
                     "Para mudar o tipo, fale com a ALL."),
     "sql": ('SELECT n.programa AS "Programa ou site", ' + TIPO + ' AS "Tipo", '
             'round(sum(n.seg_ativo) / 3600.0, 2) AS "Horas", ' + HM.format(m="sum(n.seg_ativo) / 60") + ' AS "Tempo" '
             "FROM n WHERE n.categoria <> 'parado' GROUP BY 1, 2 HAVING sum(n.seg_ativo) >= 60 ORDER BY 3 DESC LIMIT 12"),
     "viz": {}},
    {"name": "Telas capturadas", "display": "custom:all-galeria", "size": (12, 9), "use": "p",
     "description": "Imagens da tela do colaborador, uma a cada alguns minutos. Clique numa imagem para ampliar.",
     # Legenda: programa, site (dominio, so navegadores) e subcategoria, ex.: "Google Chrome · mail.google.com (E-mail)"
     "sql": ('SELECT url AS "Tela", capturado_em AS "Quando", colaborador AS "Colaborador", '
             "programa || COALESCE(' · ' || dominio, '') || COALESCE(' (' || subcategoria || ')', '') "
             'AS "Programa ou site" FROM bi.prints '
             "WHERE cliente = '__ALL_WATCHER__' AND {{periodo}} "
             "[[AND setor = {{setor}}]] [[AND colaborador = {{colaborador}}]] [[AND dispositivo = {{computador}}]] "
             "[[AND programa = {{programa}}]] [[AND extract(hour FROM capturado_em)::int = {{hora}}]] "
             "AND {{subcategoria}} "
             "ORDER BY capturado_em DESC LIMIT 24"),
     "viz": {}},
    {"name": "Programas e sites em detalhe", "display": "table", "size": (24, 8), "use": "n",
     "cliques": {"Programa ou site": "programa", "Subcategoria": "subcategoria"},
     "description": ("Cada programa com a subcategoria e, nos navegadores, o site (domínio) da aba ativa. "
                     "Clique num programa ou numa subcategoria para filtrar a página."),
     "sql": ('SELECT n.programa AS "Programa ou site", n.dominio AS "Site", n.subcategoria AS "Subcategoria", '
             + TIPO + ' AS "Tipo", ' + HM.format(m="sum(n.seg_ativo) / 60") + ' AS "Tempo" '
             "FROM n WHERE n.categoria <> 'parado' GROUP BY 1, 2, 3, 4 HAVING sum(n.seg_ativo) >= 60 "
             "ORDER BY sum(n.seg_ativo) DESC LIMIT 50"),
     "viz": {}},

    {"name": "Mapa da semana", "display": "custom:all-mapa-de-calor", "size": (24, 8), "use": "n",
     "cliques": {"Colaborador": "colaborador"}, "sem": {"programa", "hora", "subcategoria"},
     "description": ("Cada quadrado mostra a % do tempo trabalhando que foi em programas produtivos naquele dia da semana. "
                     "Clique no nome ou num quadrado para ver só aquele colaborador."),
     "sql": ('SELECT n.colaborador AS "Colaborador", '
             + ", ".join(
                 "round(100.0 * sum(n.seg_ativo) FILTER (WHERE extract(isodow FROM n.dia) = %d AND n.categoria = 'produtivo') "
                 "/ NULLIF(sum(n.seg_ativo) FILTER (WHERE extract(isodow FROM n.dia) = %d), 0))::int AS \"%s\"" % (k, k, nome)
                 for k, nome in enumerate(DIAS_SEMANA, 1))
             + ", " + HM.format(m="sum(n.seg_ativo) / NULLIF(count(DISTINCT n.dia), 0) / 60")
             + ' AS "Tempo por dia" FROM n GROUP BY 1 ORDER BY 1'),
     "viz": {"all.verde_a_partir_de": 60, "all.amarelo_abaixo_de": 40, "all.sufixo": "%"}},
    {"name": "Computadores agora", "display": "custom:all-pessoas", "size": (12, 8), "use": "d",
     "cliques": {"Colaborador": "colaborador", "Computador": "computador"},
     "description": ("Quem está usando o computador neste momento. Atualiza sozinho. Clique no cartão para ver só "
                     "aquele colaborador, ou no nome do computador para ver só aquele computador."),
     "sql": ('SELECT d.colaborador AS "Colaborador", d.dispositivo AS "Computador", d.situacao AS "Situação", '
             'd.ultimo_contato AS "Último contato" FROM bi.dispositivos d '
             "WHERE d.cliente = '__ALL_WATCHER__' AND d.ativo " + FILTRO_DISP + " "
             "ORDER BY CASE d.situacao WHEN 'Em uso' THEN 0 WHEN 'Sem contato hoje' THEN 1 ELSE 2 END, 1"),
     "viz": {}},
]


_POR_NOME = {c["name"]: c for c in CARDS}

# Sub-abas. "periodo" = filtro de datas da aba (chave em PERIODOS). Os cartoes de cada aba, na ordem.
TABS = [
    {"sub": "Visão geral", "periodo": "geral",
     "texto": ("**Como ler esta página.** Mostra como o tempo de trabalho foi usado no computador no período escolhido "
               "(padrão: hoje). **Produtivo** são os programas e sites do trabalho, **Neutro** são os de uso geral "
               "(navegador, mensagens) e **Fora do trabalho** são redes sociais, vídeos e jogos. O tempo em que o "
               "computador ficou parado não conta. Clique no cartão de um colaborador para ver só ele."),
     "cards": ["Colaboradores monitorados", "Tempo trabalhando por dia", "Tempo em programas produtivos",
               "Tempo fora do trabalho", "Como o tempo foi usado", "Colaboradores", "Pontos de atenção",
               "Tempo por subcategoria", "Dia a dia", "Comunicação"]},
    {"sub": "Dia do colaborador", "periodo": "geral",
     "texto": ("**Um colaborador, um dia.** Escolha o colaborador (e o período) nos filtros acima. Abaixo ficam o resumo, "
               "as horas em que o computador foi usado, os programas e sites mais usados e as telas capturadas."),
     "cards": ["Resumo do dia", "Uso ao longo do dia", "Onde o tempo foi gasto", "Telas capturadas",
               "Programas e sites em detalhe"]},
    {"sub": "Mapa da semana", "periodo": "semana",
     "texto": ("**Quem destoa aparece de relance.** O mapa mostra, por colaborador e dia da semana, a parte do tempo "
               "gasta em programas produtivos. Embaixo, os computadores da empresa agora e os programas mais usados pela equipe."),
     "cards": ["Mapa da semana", "Computadores agora", "Onde o tempo foi gasto"]},
]

# Filtros de periodo do painel: id, nome do filtro, padrao
PERIODOS = {"geral": {"id": "all_w_periodo", "slug": "periodo_atividade", "default": "thisday"},
            "semana": {"id": "all_w_periodo_semana", "slug": "periodo_semana", "default": "past7days~"}}
# preenchido em main(): {"atividade": {"dia": id, "subcategoria": id}, "prints": {...}} (campos de bi.atividade e bi.prints)
DIA_FIELD = {}
CAMPOS = ("dia", "subcategoria")  # variaveis que sao filtros de campo: periodo -> dia, subcategoria -> subcategoria


class Api:
    def __init__(self, url, key):
        self.url, self.key = url.rstrip("/"), key

    def call(self, method, path, body=None):
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(self.url + path, data=data, method=method,
                                     headers={"x-api-key": self.key, "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                raw = r.read()
                return json.loads(raw) if raw else None
        except urllib.error.HTTPError as e:
            sys.exit(f"Erro {e.code} em {method} {path}: {e.read().decode(errors='replace')[:600]}")


def full_sql(c):
    base = BASE if "n" in c["use"] else ""
    return base + c["sql"] + "\n/* {{" + CLIENT_TAG + "}} */"


CLIENTE_PADRAO = None  # definido em main(): cliente padrao do filtro do painel

NOMES_FILTRO = {"all_cliente": "Cliente", "setor": "Setor", "colaborador": "Colaborador", "computador": "Computador",
                "programa": "Programa ou site", "subcategoria": "Subcategoria", "hora": "Hora"}

# Filtros do painel ligados por variavel SQL. "lista": coluna de bi.atividade que alimenta a lista de valores.
# "campo": filtro de campo (varios valores), nao variavel de texto.
FILTROS = [
    {"var": "setor", "id": "all_w_setor", "slug": "setor", "lista": "setor"},
    {"var": "colaborador", "id": "all_colaborador", "slug": "colaborador", "lista": "colaborador"},
    {"var": "computador", "id": "all_w_computador", "slug": "computador", "lista": "dispositivo"},
    {"var": "programa", "id": "all_w_programa", "slug": "programa", "lista": "programa"},
    {"var": "subcategoria", "id": "all_w_subcategoria", "slug": "subcategoria", "lista": "subcategoria", "campo": True},
    {"var": "hora", "id": "all_w_hora", "slug": "hora", "lista": None},
]

# Filtros encadeados: a pergunta de cada lista recebe os OUTROS filtros (e o Periodo da Visao geral), entao escolher
# um colaborador reduz Computador, Programa e Subcategoria aos dele. O fork repassa os filtros ligados
# ("filteringParameters") para as variaveis de mesmo nome da pergunta da lista (all_client_scope/*list-constraints*).
RESTRICOES = {"setor": "[[AND setor = {{setor}}]]", "colaborador": "[[AND colaborador = {{colaborador}}]]",
              "computador": "[[AND dispositivo = {{computador}}]]", "programa": "[[AND programa = {{programa}}]]",
              "hora": "[[AND hora = {{hora}}]]", "subcategoria": "AND {{subcategoria}}"}


def lista_sql(f):
    """SQL da lista do filtro f, restrita ao cliente, ao periodo e aos outros filtros. bi.atividade sem apelido:
    os filtros de campo (periodo, subcategoria) viram "bi"."atividade"."coluna"."""
    nome = NOMES_FILTRO[f["var"]]
    cond = ("cliente = '__ALL_WATCHER__' AND {{periodo}} "
            + " ".join(sql for var, sql in RESTRICOES.items() if var != f["var"]))
    if f["var"] == "subcategoria":
        # cadastro geral do ALL Watcher (bi.subcategorias), so as que aparecem na atividade filtrada
        sql = (f'SELECT s.nome AS "{nome}" FROM bi.subcategorias s WHERE s.nome IN '
               f"(SELECT subcategoria FROM bi.atividade WHERE {cond}) ORDER BY 1")
    else:
        sql = (f"SELECT DISTINCT {f['lista']} AS \"{nome}\" FROM bi.atividade "
               f"WHERE {f['lista']} IS NOT NULL AND {cond} ORDER BY 1")
    return sql + "\n/* {{all_cliente}} */"

# Cartao de texto de cada sub-aba que mostra os filtros aplicados por clique e como limpar.
# [[...]] so aparece quando o filtro tem valor (variaveis de texto do Metabase).
TEXTO_FILTROS = ("[[Setor: **{{setor}}** · ]][[Colaborador: **{{colaborador}}** · ]][[Computador: **{{computador}}** · ]]"
                 "[[Programa ou site: **{{programa}}** · ]][[Subcategoria: **{{subcategoria}}** · ]][[Hora: **{{hora}}h** · ]]"
                 "**Filtre com um clique:** clique num colaborador, computador, programa, subcategoria, hora ou dia. "
                 "Para desfazer, clique no **×** do filtro, lá em cima.")


def tags_for(sql, campos=None):
    """Variaveis do SQL. O cliente ganha valor padrao: sem ele o Metabase nao consegue calcular as colunas da
    pergunta ao salvar (o fork exige um cliente) e as listas de filtro viram caixa de texto. O periodo e a
    subcategoria sao filtros de campo sobre as colunas dia e subcategoria da tabela usada (campos = DIA_FIELD[...])."""
    tags = {}
    for name in sorted(set(re.findall(r"\{\{\s*(\w+)\s*\}\}", sql))):
        if name == "periodo" and campos:
            tags[name] = {"id": "all-w-periodo", "name": name, "display-name": "Período", "type": "dimension",
                          "dimension": ["field", campos["dia"], None], "widget-type": "date/all-options"}
            continue
        if name == "subcategoria" and campos:
            tags[name] = {"id": "all-w-subcategoria", "name": name, "display-name": "Subcategoria",
                          "type": "dimension", "dimension": ["field", campos["subcategoria"], None],
                          "widget-type": "string/="}
            continue
        tags[name] = {"id": f"all-w-{name}", "name": name, "type": "number" if name == "hora" else "text",
                      "display-name": NOMES_FILTRO.get(name, name)}
        if name == "all_cliente" and CLIENTE_PADRAO:
            tags[name]["default"] = CLIENTE_PADRAO
    return tags


def card_params(tags):
    """Parametros do cartao (um por variavel), como o Metabase espera para ligar filtros e listas."""
    out = []
    for n, t in tags.items():
        if t["type"] == "dimension":
            out.append({"id": t["id"], "type": t["widget-type"], "name": t["display-name"], "slug": n,
                        "target": ["dimension", ["template-tag", n]]})
        else:
            out.append({"id": t["id"], "type": "number/=" if t["type"] == "number" else "category",
                        "name": t["display-name"], "slug": n,
                        "target": ["variable", ["template-tag", n]],
                        **({"default": t["default"]} if t.get("default") else {})})
    return out


def crossfilter(colunas):
    """Clique "Atualizar filtro do painel": {coluna do resultado: id do filtro do painel}."""
    return {"type": "crossfilter", "parameterMapping": {
        pid: {"id": pid, "source": {"type": "column", "id": coluna, "name": coluna},
              "target": {"type": "parameter", "id": pid}} for coluna, pid in colunas.items()}}


def campo_dia(api, db_id):
    """Ids dos campos dia e subcategoria de bi.atividade e bi.prints."""
    meta = api.call("GET", f"/api/database/{db_id}/metadata")
    ids = {}
    for t in meta["tables"]:
        if t.get("schema") == "bi" and t["name"] in ("atividade", "prints"):
            ids[t["name"]] = {f["name"]: f["id"] for f in t["fields"] if f["name"] in CAMPOS}
    faltam = [f"bi.{t}.{c}" for t in ("atividade", "prints") for c in CAMPOS if c not in ids.get(t, {})]
    if faltam:
        sys.exit("Nao achei " + ", ".join(faltam) + " no banco (rode as migracoes do ALL Watcher, ate a 0013, "
                 "e sincronize o banco no Metabase: Admin > Bancos de dados > Sincronizar).")
    return ids


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--aplicar", action="store_true")
    ap.add_argument("--painel", type=int, default=20)
    ap.add_argument("--banco", default="ALL Watcher")
    ap.add_argument("--grupo-demo", action="store_true")
    ap.add_argument("--cliente-padrao", default="Empresa Exemplo (demo)",
                    help="grupo de cliente (com codigo watcher) usado como padrao das perguntas; precisa existir, senao o Metabase nao calcula as colunas e as listas de filtro viram caixa de texto")
    args = ap.parse_args()
    api = Api(os.environ.get("MB_URL", ""), os.environ.get("MB_KEY", ""))
    if not api.url or not api.key:
        sys.exit("Defina MB_URL e MB_KEY.")

    dbs = api.call("GET", "/api/database")
    dbs = dbs["data"] if isinstance(dbs, dict) else dbs
    db = next((d for d in dbs if d["name"].strip().lower() == args.banco.strip().lower()), None)
    if not db:
        sys.exit(f"Banco '{args.banco}' nao encontrado no Metabase. Cadastre em Admin > Bancos de dados.")

    dash = api.call("GET", f"/api/dashboard/{args.painel}")
    param = {p["slug"]: p for p in dash.get("parameters") or []}
    if "cliente" not in param:
        sys.exit("O painel nao tem o filtro 'cliente'.")
    global CLIENTE_PADRAO
    CLIENTE_PADRAO = args.cliente_padrao
    DIA_FIELD.update(campo_dia(api, db["id"]))
    coll = next((dc["card"].get("collection_id") for dc in dash["dashcards"] if dc.get("card")), None)
    print(f"Painel: {dash['name']} - banco {db['name']} ({db['id']}) - pasta {coll}")
    for t in TABS:
        print(f"  {TAB_NAME}{SEP}{t['sub']}")
        for n in t["cards"]:
            print(f"     - {n} ({_POR_NOME[n]['display']})")
    if not args.aplicar:
        print("\nNada foi criado. Rode com --aplicar.")
        return

    # filtros Setor, Colaborador, Computador, Programa e Subcategoria (listas alimentadas por perguntas) e Hora (número)
    cliente = param["cliente"]
    itens = api.call("GET", f"/api/collection/{coll}/items?models=card")["data"]
    filtros = {}
    for f in FILTROS:
        nome = NOMES_FILTRO[f["var"]]
        if f["lista"] is None:
            filtros[f["var"]] = {"id": f["id"], "name": nome, "slug": f["slug"], "type": "number/=",
                                 "sectionId": "number"}
            continue
        titulo = f"Lista · {nome} (watcher)"
        sql = lista_sql(f)
        tags = tags_for(sql, DIA_FIELD["atividade"])
        for item in itens:
            if item["name"].startswith(titulo):
                api.call("PUT", f"/api/card/{item['id']}", {"archived": True})
        lista = api.call("POST", "/api/card", {
            "name": titulo, "display": "table", "collection_id": coll,
            "description": f"Fonte do filtro {nome}.", "visualization_settings": {},
            "parameters": card_params(tags),
            "dataset_query": {"database": db["id"], "type": "native",
                              "native": {"query": sql, "template-tags": tags}}})
        # ligado ao Cliente, ao Periodo da Visao geral e aos outros filtros (filtros encadeados)
        ligados = [cliente["id"], PERIODOS["geral"]["id"]] + [g["id"] for g in FILTROS if g["var"] != f["var"]]
        filtros[f["var"]] = {"id": f["id"], "name": nome, "slug": f["slug"], "type": "string/=",
                             "sectionId": "string", "values_query_type": "list",
                             "filteringParameters": ligados, "values_source_type": "card",
                             "values_source_config": {"card_id": lista["id"],
                                                      "value_field": ["field", nome, {"base-type": "type/Text"}]}}
    periodos = [{"id": v["id"], "name": "Período", "slug": v["slug"], "type": "date/all-options",
                 "sectionId": "date", "default": v["default"]} for v in PERIODOS.values()]
    meus = {f["slug"] for f in FILTROS} | {v["slug"] for v in PERIODOS.values()}
    outros = [p for p in dash["parameters"] if p["slug"] not in meus]
    params = outros + [filtros["setor"], filtros["colaborador"]] + periodos + [
        filtros[v] for v in ("computador", "programa", "subcategoria", "hora")]

    # abas: remove as antigas de monitoramento (e suas perguntas) e cria as tres sub-abas
    antigas = [t for t in dash["tabs"] if re.search(r"monitora", t["name"], re.I)]
    antigas_ids = {t["id"] for t in antigas}
    keep = [dc for dc in dash["dashcards"] if dc.get("dashboard_tab_id") not in antigas_ids]
    for dc in dash["dashcards"]:
        if dc.get("dashboard_tab_id") in antigas_ids and dc.get("card_id"):
            api.call("PUT", f"/api/card/{dc['card_id']}", {"archived": True})
    tabs = [{"id": t["id"], "name": t["name"]} for t in dash["tabs"] if t["id"] not in antigas_ids]

    new, next_id = [], [-1]
    for ti, tab in enumerate(TABS):
        tab_id = -(ti + 1)
        tabs.append({"id": tab_id, "name": f"{TAB_NAME}{SEP}{tab['sub']}"})
        per = PERIODOS[tab["periodo"]]
        next_id[0] -= 1
        new.append({
            "id": next_id[0], "card_id": None, "dashboard_tab_id": tab_id, "row": 0, "col": 0, "size_x": 24, "size_y": 3,
            "parameter_mappings": [], "series": [],
            "visualization_settings": {
                "virtual_card": {"name": None, "display": "text", "visualization_settings": {},
                                 "dataset_query": {}, "archived": False},
                "text": tab["texto"]}})
        # linha dos filtros aplicados por clique (variaveis de texto ligadas aos filtros do painel)
        next_id[0] -= 1
        new.append({
            "id": next_id[0], "card_id": None, "dashboard_tab_id": tab_id, "row": 3, "col": 0, "size_x": 24, "size_y": 2,
            "parameter_mappings": [{"parameter_id": filtros[v]["id"], "card_id": None, "target": ["text-tag", v]}
                                   for v in ("setor", "colaborador", "computador", "programa", "subcategoria", "hora")],
            "series": [],
            "visualization_settings": {
                "virtual_card": {"name": None, "display": "text", "visualization_settings": {},
                                 "dataset_query": {}, "archived": False},
                "text": TEXTO_FILTROS}})
        col, row, line_h = 0, 5, 0
        for nome in tab["cards"]:
            c = _POR_NOME[nome]
            w, h = c["size"]
            if col + w > 24:
                row, col, line_h = row + line_h, 0, 0
            sql = full_sql(c)
            campos = DIA_FIELD["prints" if "p" in c["use"] else "atividade"]
            viz = json.loads(json.dumps(c["viz"]))
            created = api.call("POST", "/api/card", {
                "name": c["name"], "display": c["display"], "collection_id": coll,
                "description": c.get("description"), "visualization_settings": viz,
                "parameters": card_params(tags_for(sql, campos)),
                "dataset_query": {"database": db["id"], "type": "native",
                                  "native": {"query": sql, "template-tags": tags_for(sql, campos)}}})
            used = set(re.findall(r"\{\{\s*(\w+)\s*\}\}", sql))
            maps = [{"parameter_id": cliente["id"], "card_id": created["id"],
                     "target": ["variable", ["template-tag", CLIENT_TAG]]}]
            if "periodo" in used:
                maps.append({"parameter_id": per["id"], "card_id": created["id"],
                             "target": ["dimension", ["template-tag", "periodo"]]})
            sem = c.get("sem", set())
            campo = {f["var"] for f in FILTROS if f.get("campo")}
            for var, f in filtros.items():
                if var in used and var not in sem:
                    maps.append({"parameter_id": f["id"], "card_id": created["id"],
                                 "target": ["dimension" if var in campo else "variable", ["template-tag", var]]})
            # id do filtro do painel para cada nome usado em "cliques" ("periodo" = periodo da aba)
            alvo = {**{v: f["id"] for v, f in filtros.items()}, "periodo": per["id"]}
            dviz = {}
            for coluna, var in c.get("cliques", {}).items():
                dviz.setdefault("column_settings", {})[json.dumps(["name", coluna], separators=(",", ":"))] = {
                    "click_behavior": crossfilter({coluna: alvo[var]})}
            if c.get("clique_grafico"):
                dviz["click_behavior"] = crossfilter({col_: alvo[v] for col_, v in c["clique_grafico"].items()})
            next_id[0] -= 1
            new.append({"id": next_id[0], "card_id": created["id"], "dashboard_tab_id": tab_id,
                        "row": row, "col": col, "size_x": w, "size_y": h,
                        "visualization_settings": dviz, "series": [], "parameter_mappings": maps})
            print(f"  + {tab['sub']}: pergunta {created['id']}: {c['name']}")
            col += w
            line_h = max(line_h, h)

    keep_cards = [{k: dc.get(k) for k in ("id", "card_id", "dashboard_tab_id", "row", "col", "size_x", "size_y",
                                          "parameter_mappings", "visualization_settings", "series")} for dc in keep]
    api.call("PUT", f"/api/dashboard/{args.painel}", {"parameters": params, "tabs": tabs, "dashcards": keep_cards + new})
    print(f"{len(TABS)} sub-abas de '{TAB_NAME}' criadas.")

    if args.grupo_demo:
        groups = api.call("GET", "/api/permissions/group")
        nome = "Empresa Exemplo (demo)"
        g = next((x for x in groups if x["name"] == nome), None) or api.call("POST", "/api/permissions/group", {"name": nome})
        ids = api.call("GET", "/api/setting/all-client-group-ids") or []
        if g["id"] not in ids:
            api.call("PUT", "/api/setting/all-client-group-ids", {"value": ids + [g["id"]]})
        config = api.call("GET", "/api/setting/all-client-group-config") or {}
        cfg = config.get(str(g["id"])) or {"codes": {}, "services": {}}
        cfg.setdefault("codes", {})["watcher"] = "demo-exemplo"
        cfg.setdefault("services", {})["monitoramento"] = True
        config[str(g["id"])] = cfg
        api.call("PUT", "/api/setting/all-client-group-config", {"value": config})
        print(f"Grupo '{nome}' (id {g['id']}): codigo watcher = demo-exemplo, servico monitoramento ligado.")


if __name__ == "__main__":
    main()
