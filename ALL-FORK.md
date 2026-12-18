# Portal BI — ALL Tecnologias (fork do Metabase OSS)

Fork do [Metabase](https://github.com/metabase/metabase) open source (AGPL-3.0) com a identidade
visual da ALL Tecnologias. **Nenhum código da pasta `enterprise/` é usado ou alterado.**

Base atual: `v0.63.18.4` · Branch: `all/main`

## O que foi alterado

| O quê | Onde editar |
|---|---|
| Nome "B.I ALL Tecnologias" na interface, mensagens de carregamento, links do metabase.com ocultos | `frontend/src/metabase/branding/config.ts` |
| Nome no título da aba/e-mails, **cores da marca**, logo padrão | `src/metabase/appearance/settings.clj` (valores `:default`) |
| **Tema escuro** com a paleta unificada do design system ALL Tecnologias (fundos, textos, semáforo) | `frontend/src/metabase/ui/colors/constants/themes/dark.ts` (bloco `ALL_DARK`) |
| Tema escuro como padrão para todos os usuários (cada um ainda pode trocar no perfil) | `src/metabase/users/settings.clj` (`color-scheme`) |
| Fonte da interface: Inter | `src/metabase/appearance/settings.clj` (`application-font`) |
| Logo da barra superior (horizontal: ícone + "ALL Tecnologias") | `resources/frontend_client/app/assets/img/all-logo-horizontal.svg` |
| Ícone (login, admin, menus) | `resources/frontend_client/app/assets/img/all-logo-icon.svg` |
| Favicon | `resources/frontend_client/app/assets/img/favicon.ico` (+ `favicon-16x16.png`, `favicon-32x32.png`) |
| Logo dos e-mails (assinaturas de dashboard) | `resources/frontend_client/app/assets/img/email_logo.png` |

Arquivos de apoio: `.github/workflows/all-build.yml` (build da imagem), `bin/all-upgrade.sh` (atualização de versão).

> Logos e favicon gerados a partir dos arquivos oficiais do design system (ícone e logo texto, sem o slogan na barra); cor da marca `#35A8E0`. Para trocar, mantenha os mesmos nomes de arquivo.

### Como funciona (resumo técnico)
As configurações de aparência do Metabase (`application-name`, `application-colors`,
`application-logo-url`) existem no código AGPL, mas sem licença paga o backend sempre devolve o
**valor padrão**. O fork só troca esses padrões e os seletores OSS do frontend — o gate de licença
não é removido nem contornado.

### O que NÃO foi alterado (de propósito)
- **Selo "Powered by Metabase" nos embeds estáticos** (`frontend/src/metabase/embedding/components/LogoBadge/`).
  A licença de embedding do Metabase isenta sua aplicação da AGPL *desde que o selo permaneça*.
  Remover é permitido pela AGPL neste fork, mas aí sua aplicação que embute os painéis perde essa isenção.
  Decida com calma antes de mexer.
- Selo "Made with Metabase" nos PDFs exportados (`src/metabase/channel/render/pdf.clj`) — pode ser
  removido depois, se quiser.
- Testes do upstream que esperam o texto "Metabase" não foram ajustados (o build de produção não os roda).

## Design system ALL Tecnologias

- Tema **escuro por padrão** (`color-scheme` = `dark` em `src/metabase/users/settings.clj`; cada usuário ainda pode trocar no perfil).
- Paleta escura em `frontend/src/metabase/ui/colors/constants/themes/dark.ts`, bloco `ALL_DARK`
  (surface-0/100/200, border, ink, ink-muted, brand-strong, brand-soft, semáforo, texto escuro sobre o azul).
- Fonte de interface **Inter** (padrão de `application-font`).

## Grupos de cliente (interface reduzida)

Em **Admin → Pessoas → Grupos → (grupo)** há o interruptor **"Grupo de cliente"**. Membros desses
grupos (que não sejam administradores) veem apenas as coleções liberadas para eles:

- o menu lateral mostra só **Painéis** (todos os dashboards liberados) e **Pastas** (coleções
  liberadas), e fica sempre aberto (não recolhe ao abrir um painel);
- somem o botão **Novo**, o **Metabot**, **Início**, **Sua coleção pessoal**, a seção **Dados**
  (bancos, modelos, métricas), **Lixeira** e favoritos;
- ao abrir o portal (ou clicar no logo) vão direto para a primeira coleção liberada.
- Código: `MainNavbarContainer/ClientNavbar.tsx`.

Os grupos marcados ficam na configuração `all-client-group-ids`. Isso só muda a interface: o acesso
real aos dados continua definido em **Admin → Permissões** (Dados: sem acesso; Coleções: só
visualização da pasta do cliente).

## Build

O GitHub Actions gera a imagem em `ghcr.io/allexandercaneschi/portal-bi`. O `latest` só muda quando uma
versão é publicada, então um re-pull na produção nunca traz algo que não foi testado.

- **Teste:** cada push em `all/main` (ou `all-filtro-cliente`, ou Run workflow manual) gera
  `:teste` e `:v0.63.18.4-teste.<N>`. Use no Metabase_Teste. Não mexe no `latest`.
- **Produção:** depois de testar, crie uma versão no GitHub: **Releases → Draft a new release**, tag nova
  (ex.: `v1.0.0`), target `all/main`, **Publish release**. O build gera `:latest` e `:v1.0.0`
  (no "Sobre o Metabase" aparece `v0.63.18.4-all-1.0.0`). Leva uns 20 a 30 minutos (aba Actions).
- **Atualizar a produção:** backup do banco e re-pull do `:latest` (Portainer: "Update the stack" com
  "Re-pull image"; container avulso: comandos abaixo).
- **Voltar uma versão:** use a tag da versão anterior (ex.: `:v1.0.0`) no lugar de `latest`, restaurando o
  backup do banco se a versão nova tiver migrations (troca de versão base do Metabase).

Local (máquina com 8+ GB de RAM livres):
```bash
docker build --build-arg MB_EDITION=oss --build-arg VERSION=v0.63.18.4-all.0 -t portal-bi:local .
```

## Produção atual (servidor Docker)

Container avulso `Metabase`, porta 3000, banco de aplicação no **PostgreSQL 18** (variáveis `MB_DB_*`).
**Drivers extras** (ex.: **Firebird** do ERP) ficam em `/root/metabase-plugins` no servidor e
precisam ser montados em `/plugins`; sem isso os bancos Firebird param de funcionar.
O Metabase roda no container com o usuário **2000**, então a pasta precisa pertencer a ele:
`chown -R 2000:2000 /root/metabase-plugins` (senão ele ignora a pasta e o driver não carrega).

```bash
BK=$(cat /root/.ultimo-backup-metabase)          # pasta com metabase.env e o último backup
IMG=ghcr.io/allexandercaneschi/portal-bi:latest     # ou :vX.Y.Z para fixar/voltar uma versão
# backup (cliente do Postgres na MESMA versão do servidor: 18)
set -a; . $BK/metabase.env; set +a
docker run --rm -e PGPASSWORD="$MB_DB_PASS" -v $BK:/bk postgres:18 \
  pg_dump -h "$MB_DB_HOST" -p "${MB_DB_PORT:-5432}" -U "$MB_DB_USER" -d "$MB_DB_DBNAME" -Fc -f /bk/metabase.dump
# troca
docker pull $IMG
docker rm -f Metabase
docker run -d --name Metabase --restart always -p 3000:3000 \
  -v /root/metabase-plugins:/plugins --env-file $BK/metabase.env $IMG
```

## Deploy no Portainer

Troque só a imagem da stack atual; o banco de aplicação (Postgres/H2) continua o mesmo.

```yaml
services:
  metabase:
    image: ghcr.io/allexandercaneschi/portal-bi:latest   # ou :vX.Y.Z para voltar uma versão
    # ...mantenha environment, volumes e portas que você já usa
```

Depois do primeiro start:
1. **Admin → Configurações → Geral → Nome do site**: troque para "B.I ALL Tecnologias" (o valor antigo
   fica salvo no banco e tem prioridade sobre o padrão do fork).
2. Confirme a **URL do site** — o logo dos e-mails depende dela.
3. Faça backup do banco antes de trocar a imagem, como em qualquer upgrade.

## Atualizar para uma nova versão do Metabase

```bash
bin/all-upgrade.sh v0.63.18.4 v0.64.1
# edite BASE_VERSION em .github/workflows/all-build.yml para v0.64.1 e faça commit
git push --force-with-lease origin all/main   # dispara o build
```

## Licença (AGPL-3.0)

Como os clientes acessam o portal pela rede, a AGPL exige que o código-fonte modificado esteja
disponível para eles. Mantenha este repositório **público** e, se quiser, inclua um link para ele no
rodapé ou na tela "Sobre". Os avisos de copyright e os arquivos `LICENSE*` do Metabase devem permanecer.
"Metabase" é marca registrada da Metabase, Inc.; este fork não é afiliado nem endossado por ela.

## Visualizações próprias (ALL)

Dez visualizações feitas no fork para painéis de cliente, pensadas para quem não é de TI. Ficam em
`frontend/src/metabase/visualizations/visualizations/AllViz/` e são registradas em
`visualizations/register.js` com o identificador `custom:all-...`. Valem para **qualquer pergunta de qualquer
painel**: no editor da pergunta, em Visualização > "Visualizações personalizadas" (Custom visualizations).
Não são sugeridas automaticamente. Cada uma lê as colunas do SQL **pelo nome** (sem diferenciar acento e
maiúsculas). Cores fixas: verde = produtivo/ok, cinza = neutro, laranja = fora do trabalho/alerta,
amarelo = atenção. Funcionam no tema claro e escuro.

| Visualização (display) | Colunas esperadas |
|---|---|
| ALL · Indicador (`custom:all-indicador`) | 1ª coluna = valor (número ou frase); opcionais `Rótulo`, `Detalhe`, `Cor` (verde/amarelo/laranja/cinza/azul/roxo/#hex), `Sufixo`. Usa só a 1ª linha. |
| ALL · Barra de proporção (`custom:all-proporcao`) | 1ª coluna = categoria, 1ª numérica = valor, opcional `Cor`. Ajuste "Unidade" (padrão h). |
| ALL · Mapa de calor (`custom:all-mapa-de-calor`) | 1ª coluna = linha (ex.: colaborador), colunas numéricas = quadrados, colunas de texto = extras à direita. Ajustes "Verde a partir de" (60), "Amarelo abaixo de" (40), "Sufixo" (%). |
| ALL · Linha do tempo do dia (`custom:all-linha-do-tempo`) | `Hora` (número ou "08h"), `Tipo` (opcional), `Horas`. |
| ALL · Cartões de pessoas (`custom:all-pessoas`) | 1ª coluna ou `Colaborador`; opcionais `Tempo`/`Tempo por dia`, `Dias de uso`, `Produtivo (%)`, `Neutro (%)`, `Fora do trabalho (%)`, `Situação`, `Computador`, `Último uso`/`Último contato`. |
| ALL · Lista de avisos (`custom:all-avisos`) | 1ª coluna de texto = frase; opcionais `Nível` (alerta/atencao/ok), `Computador` e `Colaborador` (só para o clique). |
| ALL · Ranking de barras (`custom:all-ranking`) | 1ª coluna = rótulo, 1ª numérica = barra, opcionais `Tipo` (cor) e `Tempo` (texto à direita). |
| ALL · Galeria de telas (`custom:all-galeria`) | `Tela`/`URL`/`Imagem` = endereço da imagem; opcionais `Quando`, `Colaborador`, `Programa ou site`. |
| ALL · Semáforo (`custom:all-semaforo`) | 1ª coluna = item, opcionais `Cor` ou `Situação` (cor), `Valor` e `Detalhe`. Ajuste `Tamanho` (grande para TV). |
| ALL · Medidor de uso (`custom:all-medidor`) | 1ª coluna = item, cada coluna numérica = um medidor (0 a 100), opcional `Detalhe`. Ajustes de faixa: atenção 80, alerta 90. |

Opções de edição: todas têm a aba **Exibição** (engrenagem da visualização) para escolher as colunas, o
tamanho e o que aparece; sem mexer, cada uma descobre as colunas pelo nome. No Ranking, valores em
percentual usam a barra de 0 a 100%.

Clique: as visualizações usam o comportamento configurado no painel para a coluna clicada ("Ao clicar" >
"Atualizar filtro do painel", link etc.). Sem clique configurado, nada acontece; valor vazio nunca dispara.

| Visualização | Onde clicar → coluna usada |
|---|---|
| Cartões de pessoas | cartão → 1ª coluna (`Colaborador`); nome do computador → `Computador` |
| Mapa de calor | nome ou quadrado → 1ª coluna |
| Ranking de barras, Barra de proporção | item → 1ª coluna |
| Linha do tempo do dia | coluna de uma hora → `Hora` |
| Lista de avisos | aviso → `Computador` ou, sem ele, `Colaborador` (colunas que não aparecem na tela) |

O painel modelo de monitoramento (`bin/all-watcher-painel.py`) já liga esses cliques aos filtros Colaborador,
Computador, Programa ou site, Hora e Período (barra do gráfico "Dia a dia"; barra do gráfico "Comunicação" →
Colaborador) e mostra, em cada sub-aba, uma linha com os filtros aplicados e como limpar. Também cria o filtro
Setor (`bi.atividade.setor` / `bi.prints.setor`; nos cartões de computadores vale o setor do colaborador) e o
cartão "Comunicação" (minutos por dia em WhatsApp e similares, por motivo: entre tarefas, dentro da cota, acima da cota).
Subcategorias do ALL Watcher (ERP, E-mail, Mensagens...; migrações 0012 e 0013): filtro **Subcategoria** (filtro de
campo sobre `bi.atividade.subcategoria` / `bi.prints.subcategoria`, aceita vários valores; a lista vem de
`bi.subcategorias`, só com as que o cliente usou), cartão "Tempo por subcategoria" (barras por tipo; clicar filtra a
subcategoria), tabela "Programas e sites em detalhe" (programa, site/domínio, subcategoria, tipo e tempo) e a legenda
das telas capturadas com o site e a subcategoria. Se as colunas novas não aparecerem, sincronize o banco no Metabase.

Para criar uma nova: copie um arquivo de `AllViz/`, troque o identificador e adicione em `AllViz/index.ts`.

## Versão de celular do painel

Cada painel tem duas versões: a de computador e a de celular (app Android e navegador de celular, telas com menos
de 753 px). No celular a grade tem **4 colunas com células quadradas** (a largura de uma coluna é igual à altura
de uma linha, como na grade do computador). Na **edição do painel**, o administrador vê o botão
**Computador | Celular**. Em "Celular" dá para arrastar e redimensionar os cartões nessa grade, **ocultar no
celular** (botão de olho no canto do cartão) e **Voltar ao automático** (vale para a aba aberta). Salvar o painel grava as duas versões; a de
computador não muda.

Sem ajuste nenhum o celular usa um tamanho automático: gráficos e tabelas em largura total (4 colunas × 2 linhas),
indicadores (scalar) com meia largura, lado a lado, e avisos/títulos em uma linha.

Fica em `visualization_settings["all.mobile"]` de cada cartão (`x`, `y`, `w`, `h` em células e `hidden`), sem
mudança no banco. Ao mexer na prévia, a posição de todos os cartões da aba é salva; cartões novos (sem posição)
entram embaixo. Valores da versão de 1 coluna (`order`, `height`) são ignorados. Código:
`frontend/src/metabase/dashboard/all-mobile-layout.ts`, `components/grid/utils.ts` e `DashboardGrid.tsx`.

### Tabelas como cartões no celular

Tabela larga obriga a rolar para o lado. No celular, uma tabela cujo cartão tenha
`visualization_settings["all.mobileView"]` é mostrada como cartões (a de computador não muda). Também fica salvo
só no painel. Formato:

```json
{ "modo": "cartoes" | "lista", "onde": "celular" | "todas",
  "titulo": "Cliente", "subtitulo": "Usuário", "etiqueta": "Uso da Cota",
  "sinal": [{ "coluna": "Uso da Cota", "nivel": "amarelo", "maiorOuIgual": 70 }],
  "esconder": ["ID"] }
```

- **`cartoes`**: um cartão por linha, tudo visível, sem toque (Backup, Firewall e Internet). Título = 1ª coluna
  (ou `titulo`); etiqueta colorida = 1ª coluna de situação/"Uso" (ou `etiqueta`); colunas do tipo `Wan 1`,
  `Wan 1 Ping (ms)`, `Wan 1 Down (Mbps)` viram um bloco "Wan 1" (a coluna `Wan 1` é a etiqueta do bloco); o resto
  vira "rótulo e valor", em 2 colunas.
- **`lista`**: uma linha por item com sinal verde, amarelo ou vermelho; tocar mostra o restante (Estações, Servidores).
- **Sinal** sem `sinal` definido: colunas de percentual (CPU, Memória, Disco, Uso) com 90 ou mais = vermelho e 80 ou mais =
  amarelo; situação "Offline", "Indisponível", "Falhou" = vermelho e "Atenção", "Aviso" = amarelo; o resto, verde. O
  sinal da linha é o pior entre as colunas. Com `sinal`, valem só as regras dadas.

- **`onde`**: `celular` (padrão) ou `todas` (também no computador). "Sem dados", "-" e "N/D" ficam cinza (neutro).

**Como configurar sem API:** no painel, em edição, clique na engrenagem do cartão da tabela, seção **Celular e cartões**:
Tabela / Lista / Cartões, só no celular ou em todas as telas, colunas de título, texto abaixo do título, etiqueta e
colunas escondidas. Escolher "Tabela" remove a configuração. As regras de `sinal` (e "Wan 1") continuam só por JSON; o
formulário as preserva.

Código: `dashboard/all-mobile-view.ts` (lógica pura), `components/DashCard/AllMobileCards.tsx`, o ponto de ligação em
`DashCardVisualization.tsx` (`replacementContent`) e o formulário `visualizations/components/settings/ChartSettingAllMobileView.tsx`
(registrado na `Table.tsx` como a opção `all.mobileView`).

### Abas em menu no celular

Em tela de até 752 px, fora da edição, as abas do painel viram uma caixa de escolha ("Estações ▾"); sub-abas
aparecem como `Grupo · Sub-aba`. No computador a fila de abas é a de sempre. Código: `DashboardTabs.tsx`.

## Filtragem por cliente (um painel para todos os clientes)

Um único painel "master" e um único conjunto de perguntas servem todos os clientes. O SQL das perguntas
usa **marcadores** no lugar dos códigos do cliente, e o servidor troca cada marcador antes de rodar a consulta
(`src/metabase/query_processor/middleware/all_client_scope.clj`, logo antes de `substitute-parameters`).

| Marcador | Código (Admin → Pessoas → Grupos → grupo de cliente) | Exemplo |
|---|---|---|
| `__ALL_ERP__` | Códigos dos clientes no ERP AML | `6,7,23` |
| `__ALL_TACTICAL__` | Nome do cliente no Tactical RMM | `Tecmar` |
| `__ALL_ZABBIX__` | Nome do grupo de hosts no Zabbix, como aparece na interface (vários: separados por vírgula) | `Tecmar` |
| `__ALL_BACULA__` | ClientId do Bacula (vários: separados por vírgula) | `6` |
| `__ALL_WAZUH__` | Schema da auditoria (serviço **auditoria**) | `cli_tecmar` |
| `__ALL_SQUID__` | Cliente nos logs de navegação (serviço **navegacao**) | `tecmar` |
| `__ALL_WATCHER__` | Slug do cliente no ALL Watcher (serviço **monitoramento**, aba "Monitoramento…") | `tecmar` |
| `__ALL_CPANEL__` | Usuário(s) da conta no cPanel/WHM (serviço **hospedagem**, aba "Hospedagem…"); no SQL: `usuario = ANY(string_to_array('__ALL_CPANEL__', ','))` | `tecmar,grupotecmarprote` |

O monitoramento de hospedagem e e-mail (coletor do WHM, banco `cpanel`, painéis de suporte e TV) fica em `all-cpanel/` (ver o README de lá).

**Abas dentro de abas.** Um painel mostra sub-abas quando o nome da aba tem o formato `Grupo › Sub-aba`
(separador " › " com espaços; ex.: `Monitoramento de atividade › Visão geral`). A primeira linha de abas mostra os
grupos e, ao escolher um grupo com sub-abas, aparece uma segunda linha com os nomes curtos. Abas sem o separador
funcionam como sempre. Só vale na visualização; na edição do painel as abas aparecem planas, com o nome completo.
Código: `DashboardTabs.tsx`.

Exemplo: `WHERE A.CLIENTE_ATD IN (__ALL_ERP__) /* {{all_cliente}} */`

Quem vê o quê:
- **Usuário de grupo de cliente:** sempre os códigos do próprio grupo; o filtro "Cliente" fica escondido e
  qualquer valor enviado é ignorado. Abas de serviço não contratado (nome com "Auditoria", "Navega" ou "Monitora")
  mostram uma prévia desfocada com dados fictícios e os botões de WhatsApp e e-mail comercial; o servidor
  recusa as consultas desses serviços.
- **Equipe da ALL:** escolhe o cliente no filtro de painel com slug `cliente`, ligado à variável
  `{{all_cliente}}` de cada pergunta (pelo nome do grupo). Vê todos os serviços, contratados ou não.
- **Sem login** (link público, embed): consultas com marcadores falham. Não use compartilhamento público
  nesses painéis.

Regras de segurança: valores só com letras, números, espaço e `. , : _ - /` (sem `--`); marcador sem código configurado
faz a consulta falhar; o cache é calculado depois da troca, então resultados de clientes não se misturam.
Assinaturas de painel rodam com o usuário que as criou: a equipe deve escolher o cliente no filtro da assinatura.

Contatos do convite e textos dos serviços: `frontend/src/metabase/branding/client-services.ts`.
Testes: `test/metabase/query_processor/middleware/all_client_scope_test.clj` (workflow `all-test.yml`).
Imagem de teste: push no branch `all-filtro-cliente` gera `ghcr.io/<usuário>/portal-bi:teste`.

### Criar o painel modelo a partir do painel da Tecmar

`bin/all-painel-modelo.py` (Python 3, sem dependências) copia o painel 19 para a pasta "Modelo (teste)",
trocando os códigos da Tecmar pelos marcadores, recria abas, posições e o filtro "Cliente", e com
`--configurar-grupo` cria o grupo "Grupo Tecmar" já marcado como cliente e com os códigos preenchidos.

```bash
export MB_URL=http://localhost:3001 MB_KEY=mb_...        # Metabase de destino
python3 bin/all-painel-modelo.py                          # só mostra o plano
python3 bin/all-painel-modelo.py --aplicar --configurar-grupo
```

### Filtro "Cliente" da equipe
O filtro de painel com slug `cliente` (lista estática) lista sozinho todos os grupos marcados como cliente,
em ordem alfabética (`metabase.parameters.custom-values`). Usuários de cliente não recebem a lista e não veem o filtro.

### Filtros por aba (Período, Dispositivo, Empresa)
`bin/all-filtros-abas.py` acrescenta às perguntas do painel modelo as variáveis `{{periodo}}` (opções fáceis:
7/30/90 dias, 12 meses, este mês, mês passado, este ano, tudo), `{{dispositivo}}` (texto, "contém") e
`{{empresa}}` (lista das empresas do cliente no ERP). Cada aba tem seu filtro de Período com padrão próprio.
O filtro Empresa (slug `empresa`) fica escondido para clientes cujo código ERP tem uma empresa só
(`all_client_multi_company` no usuário).

A versão atual é `bin/all-filtros-abas-v2.py`: todos os filtros são dropdown (perguntas "Lista · ..." com os
marcadores `__ALL_*__`, então cada cliente só vê os próprios valores) ou calendário (Data inicial / Data final).
As listas da equipe seguem o cliente escolhido no filtro Cliente (filtros ligados). `bin/all-testa-filtros.py`
roda todas as perguntas sem filtro, com datas e com o primeiro valor de cada lista.

**Filtros encadeados** (listas vindas de pergunta): no Metabase original, filtro com lista "de outra pergunta" não
tem filtros ligados (o campo `filteringParameters` é apagado ao ler o painel, metabase#33892). No fork ele é mantido
para `values_source_type = card` e, ao montar a lista, os outros filtros ligados (menos o Cliente, que segue a regra
acima) viram parâmetros da pergunta da lista quando ela tem uma variável SQL com o mesmo nome do alvo do filtro nos
cartões (`metabase.parameters.dashboard/list-constraints` → `all-client-scope/*list-constraints*`). Ex.: no
Monitoramento de atividade, escolher um colaborador reduz Computador, Programa e Subcategoria aos dele.

### Publicar o painel do teste na produção
O painel é montado e testado no Metabase_Teste e depois publicado com `bin/all-publicar-painel.py`. O script
copia o painel, as perguntas e as listas, trocando os ids. Rodando de novo, atualiza no lugar (perguntas e abas
casadas pelo nome), então os links continuam valendo. `--grupos` copia também os códigos e serviços dos grupos
de cliente. Sem `--aplicar` só mostra o que faria.

```bash
MB_SRC_URL=http://localhost:3002 MB_SRC_KEY=<chave do teste> \
MB_URL=http://localhost:3000 MB_KEY=<chave da produção> \
python3 all-publicar-painel.py --grupos            # confira e repita com --aplicar
```

## Menu "Mover para a guia" parado

`DashCardTabMenu.tsx`: com muitas guias (11 no Painel do Cliente) a lista não cabe nem abaixo nem acima do botão
e o Floating UI virava o menu de lado a cada quadro (mais de mil mudanças por 3 s), travando o clique. Agora o
menu usa `middlewares={{ flip: false, shift: true }}`, altura máxima de 50vh e rolagem. Não afeta o visual
fora do menu. É um problema do Metabase original, também no modo Computador.
