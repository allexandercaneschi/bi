# ALL cPanel — contas e caixas de e-mail do WHM no ALL B.I

Coleta, a cada hora, o espaço usado por cada conta do cPanel e a ocupação de cada caixa de e-mail em relação à
cota, grava num PostgreSQL próprio e alimenta a aba **Hospedagem e e-mail** do ALL B.I.

```
WHM (porta 2087)  --API, token só leitura-->  coletor (cron, VM do Postgres)
   listaccts + uapi_cpanel Email::list_pops_with_disk        |
                                                             v
                                          PostgreSQL, banco "cpanel"
                                          (cpanel.* internas, bi.* para o Metabase)
                                                             |
                                          Metabase (marcador __ALL_CPANEL__, serviço "hospedagem")
```

## Peças
| Arquivo | O que é |
|---|---|
| `sql/001_cpanel.sql` | tabelas, função de ingestão `cpanel.ingerir()`, views `bi.contas`, `bi.caixas`, `bi.contas_historico`, `bi.caixas_historico`, `bi.coleta` |
| `coletor/all-cpanel-coletor.py` | só biblioteca padrão do Python 3; `--so-testar` lê o WHM e não grava |
| `coletor/all-cpanel.env.example` | modelo de `/etc/all-cpanel.env` |
| `instalar.sh` | instala tudo na VM do Postgres (root, `BI_HOST=<ip do Metabase>`): papéis, banco, esquema, coletor, cron, pg_hba, primeira coleta |
| `painel/montar-paineis.js` | cria no Metabase as perguntas, os painéis de suporte/TV e a aba do cliente (cole no console, como administrador) |

## WHM
- O token é do usuário **revendedor** da conta (ex.: `allhostscom`), **não do root**. O cabeçalho é
  `Authorization: whm <usuario-dono-do-token>:<token>`; com `root:` o WHM responde 403.
- Permissões do token: `list-accts`, `acct-summary`, `cpanel-api` (necessária para ler as caixas de cada conta).
- O token pode ser limitado a um IP; o coletor precisa sair por ele.

## Banco
- Banco `cpanel` (dono: papel `cpanel`, sem login). O coletor roda como usuário `postgres` do sistema e usa
  `SET ROLE cpanel`.
- Papel `cpanel_bi` (somente leitura) só enxerga o schema `bi`. A senha é gerada pelo instalador e fica em
  `/root/.all-cpanel-db.env` na VM (chmod 600).
- Situação por ocupação: Normal < 80% ≤ Atenção < 90% ≤ Crítica < 100% ≤ Cheia; sem cota = "Sem limite".
- Histórico: 1 linha por dia por conta e por caixa (800 dias). `bi.contas.dias_para_encher` é a projeção linear dos
  últimos 30 dias (precisa de 7 dias de histórico).

## B.I
- Fork `allexandercaneschi/bi` (all/main): código `cpanel` e serviço `hospedagem` no grupo do cliente.
- Marcador no SQL das perguntas: `usuario = ANY(string_to_array('__ALL_CPANEL__', ','))`.
- No grupo do cliente (Admin → Pessoas → Grupos), preencher "cPanel (hospedagem e e-mail)" com o(s) usuário(s)
  da conta no cPanel (ex.: `tecmar,grupotecmarprote`) e ligar o serviço "Hospedagem e E-mail".
- Cadastrar o banco "cPanel" (Postgres, banco `cpanel`, usuário `cpanel_bi`) em Admin → Banco de dados.

## Painéis (`painel/montar-paineis.js`)
Segue a organização que já existe no B.I (não mude):
- **Aba do cliente** "Hospedagem e e-mail" no painel dos clientes; filtra por `__ALL_CPANEL__` e pelo filtro Cliente.
- **Painéis do suporte** em *Painéis › Paineis ALL Tecnologias Suporte*: `Hospedagem - Detalhes` (filtro opcional
  Conta) e as TVs `Hospedagem TV 1 - Resumo`, `TV 2 - Caixas`, `TV 3 - Evolução`.
- **Perguntas** em *Perguntas › ALL Tecnologias › Paineis TV Kiosk › Visão geral Hospedagem - TV › (uma pasta por painel)*.
- TV: 1920×1080 a 150% = **1280×720 px úteis**, sem rolagem. As TVs mostram o **domínio** da conta, não o usuário.
  Kiosk: `/dashboard/<id>#theme=night&fullscreen&refresh=60`.
- Rodar sem `aplicar: true` só mostra o que faria; com ele grava. É idempotente (acha por nome e atualiza).

## Operação
- Log: `/var/log/all-cpanel.log`; cron em `/etc/cron.d/all-cpanel`; saúde: `select * from bi.coleta;`.
- Falha da coleta (WHM fora, token recusado) só registra em `cpanel.coletas`; os dados antigos ficam.
- Trocar o token: gravar o novo em `/opt/all-cpanel/whm.token` (dono postgres, chmod 600).
