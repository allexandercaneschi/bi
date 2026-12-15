/*
 * ALL cPanel - monta no Metabase as perguntas e os painéis de hospedagem e e-mail.
 *
 * Como usar: entre no Metabase como ADMINISTRADOR, abra o console do navegador (F12) e cole este arquivo
 * inteiro, depois chame:
 *
 *   await montarPaineis()                      // simula
 *   await montarPaineis({ aplicar: true })     // grava
 *
 * Opções:
 *   banco        nome do banco no Metabase (padrão "cPanel")
 *   painelCliente nome do painel que recebe a aba do cliente (padrão "Painel do Cliente")
 *   colCliente   id da pasta das perguntas da aba do cliente (padrão: Perguntas › Painel do Cliente › Hospedagem e e-mail)
 *   aplicar      sem isso só mostra o que faria
 *
 * Organização (a mesma do resto do B.I, não mude):
 *   Painéis   › Paineis ALL Tecnologias Suporte › "Hospedagem - Detalhes", "Hospedagem TV 1/2/3 ..."
 *   Perguntas › ALL Tecnologias › Paineis TV Kiosk › Visão geral Hospedagem - TV › (uma pasta por painel)
 *   Aba "Hospedagem e e-mail" dentro do painel dos clientes, com perguntas em colCliente.
 *
 * É seguro rodar de novo: perguntas e painéis são achados pelo nome e atualizados, nunca duplicados.
 * TV do suporte: 1920x1080 a 150% = 1280x720 px, sem rolagem (por isso os LIMIT e as alturas abaixo).
 */
async function montarPaineis(opc = {}) {
  const NOME_BANCO = opc.banco || 'cPanel';
  const NOME_PAINEL_CLIENTE = opc.painelCliente || 'Painel do Cliente';
  const APLICAR = !!opc.aplicar;
  const log = (...a) => console.log('[cpanel]', ...a);

  const api = async (metodo, url, corpo) => {
    const r = await fetch(url, { method: metodo, headers: { 'Content-Type': 'application/json' }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
    const t = await r.text();
    if (!r.ok) throw new Error(`${metodo} ${url} -> ${r.status} ${t.slice(0, 300)}`);
    return t ? JSON.parse(t) : null;
  };

  // ---------- peças reaproveitadas ----------
  const FMT = [
    ['Situação', '=', 'Normal', '#84BB4C'], ['Situação', '=', 'Atenção', '#F9CF48'], ['Situação', '=', 'Crítica', '#ED6E6E'],
    ['Situação', '=', 'Cheia', '#ED6E6E'], ['Situação', '=', 'Suspensa', '#F9CF48'],
    ['Ocupação (%)', '>=', 90, '#ED6E6E'], ['Ocupação (%)', '>=', 80, '#F9CF48'], ['Ocupação (%)', '<', 80, '#84BB4C'],
  ].map(([col, operator, value, color], i) => ({ color, columns: [col], highlight_row: false, id: i < 5 ? i : i + 5, operator, type: 'single', value }));
  const VS_TABELA = { 'table.column_formatting': FMT };
  const VS_LINHA = { 'graph.dimensions': ['Dia', 'Conta'], 'graph.x_axis.title_text': '', 'graph.y_axis.title_text': 'GB', 'graph.metrics': ['Espaço (GB)'] };

  // escopos: onde (W) e rodapé (F) de cada SQL
  const ESC = {
    cliente: { W: "usuario = ANY(string_to_array('__ALL_CPANEL__', ','))", F: '\n/* {{all_cliente}} */',
      tags: { all_cliente: { type: 'text', id: 'all-c-all_cliente', name: 'all_cliente', 'display-name': 'Cliente', default: 'ALL Tecnologias' } } },
    detalhe: { W: 'true [[AND usuario = {{conta}}]]', F: '',
      tags: { conta: { type: 'text', id: 'all-c-conta', name: 'conta', 'display-name': 'Conta' } } },
    tv: { W: 'true', F: '', tags: {} },
  };

  const sqlAvisos = (W, F, nomeConta, lim) => `WITH a AS (
  SELECT 'A caixa ' || email || ' está com ' || round(ocupacao_pct)::int || '% da cota' AS aviso, CASE WHEN ocupacao_pct >= 90 THEN 'alerta' ELSE 'atencao' END AS nivel, ocupacao_pct AS ord FROM bi.caixas WHERE ${W} AND ocupacao_pct >= 80
  UNION ALL
  SELECT ${nomeConta ? "COALESCE(dominio, usuario) || ': ' || round(ocupacao_pct)::int || '% do espaço usado'" : "'A conta ' || usuario || ' usou ' || round(ocupacao_pct)::int || '% do espaço contratado'"}, CASE WHEN ocupacao_pct >= 90 THEN 'alerta' ELSE 'atencao' END, ocupacao_pct FROM bi.contas WHERE ${W} AND ocupacao_pct >= 80
  UNION ALL
  SELECT ${nomeConta ? "COALESCE(dominio, usuario) || ' deve encher em ' || round(dias_para_encher)::int || ' dias'" : "'A conta ' || usuario || ' deve encher em cerca de ' || round(dias_para_encher)::int || ' dias'"}, 'atencao', 50 FROM bi.contas WHERE ${W} AND dias_para_encher IS NOT NULL AND dias_para_encher < 60
)
SELECT aviso AS "Aviso", nivel AS "Nível" FROM (
  SELECT aviso, nivel, ord FROM a
  UNION ALL
  SELECT 'Tudo certo: nenhuma conta ou caixa perto da cota.', 'ok', -1 WHERE NOT EXISTS (SELECT 1 FROM a)
) t ORDER BY ord DESC${lim ? ' LIMIT ' + lim : ''}${F}`;

  // perguntas "de uso geral" (aba do cliente e Detalhes) -> escopo escolhido na hora
  const geral = (esc) => {
    const { W, F } = ESC[esc];
    return {
      contas_n: { nome: 'Contas de hospedagem', d: 'custom:all-indicador', sql: `SELECT count(*) AS "Contas", 'contas de hospedagem ativas' AS "Detalhe", 'azul' AS "Cor" FROM bi.contas WHERE ${W}${F}` },
      espaco: { nome: 'Espaço usado', d: 'custom:all-indicador', sql: `SELECT COALESCE(round(sum(usado_gb),1),0)::text || ' GB' AS "Espaço usado", CASE WHEN count(cota_gb) = 0 THEN 'contas sem limite de cota' ELSE 'de ' || round(sum(cota_gb),1) || ' GB contratados' END AS "Detalhe", CASE WHEN max(ocupacao_pct) >= 90 THEN 'laranja' WHEN max(ocupacao_pct) >= 80 THEN 'amarelo' ELSE 'verde' END AS "Cor" FROM bi.contas WHERE ${W}${F}` },
      caixas_n: { nome: 'Caixas de e-mail', d: 'custom:all-indicador', sql: `SELECT count(*) AS "Caixas", round(COALESCE(sum(usado_mb),0)/1024.0,1) || ' GB ocupados no total' AS "Detalhe", 'azul' AS "Cor" FROM bi.caixas WHERE ${W}${F}` },
      perto: { nome: 'Caixas perto da cota', d: 'custom:all-indicador', sql: `SELECT count(*) FILTER (WHERE ocupacao_pct >= 80) AS "Caixas perto da cota", count(*) FILTER (WHERE ocupacao_pct >= 90) || ' acima de 90%' AS "Detalhe", CASE WHEN count(*) FILTER (WHERE ocupacao_pct >= 90) > 0 THEN 'laranja' WHEN count(*) FILTER (WHERE ocupacao_pct >= 80) > 0 THEN 'amarelo' ELSE 'verde' END AS "Cor" FROM bi.caixas WHERE ${W}${F}` },
      coleta: { nome: 'Coleta do cPanel', d: 'custom:all-indicador', semEscopo: true, sql: `SELECT situacao AS "Coleta", 'última leitura há ' || CASE WHEN horas_desde < 1 THEN round(horas_desde*60)::int || ' min' ELSE round(horas_desde,1) || ' h' END AS "Detalhe", CASE situacao WHEN 'Em dia' THEN 'verde' WHEN 'Parcial' THEN 'amarelo' ELSE 'laranja' END AS "Cor" FROM bi.coleta ORDER BY ultima_coleta DESC LIMIT 1` },
      medidor: { nome: 'Ocupação das contas', d: 'custom:all-medidor', desc: 'Espaço usado em relação à cota de cada conta de hospedagem. Contas sem limite aparecem com 0%.', sql: `SELECT usuario AS "Conta", COALESCE(round(ocupacao_pct),0) AS "Ocupação (%)", round(usado_gb,1) || ' GB de ' || COALESCE(round(cota_gb,1)::text || ' GB', 'sem limite') AS "Detalhe" FROM bi.contas WHERE ${W} ORDER BY ocupacao_pct DESC NULLS LAST, usuario${F}` },
      avisos: { nome: 'Pontos de atenção', d: 'custom:all-avisos', desc: 'Caixas e contas a partir de 80% da cota, e contas que devem encher em menos de 60 dias.', sql: sqlAvisos(W, F, false, 0) },
      contas: { nome: 'Contas de hospedagem - lista', d: 'table', vs: VS_TABELA, sql: `SELECT usuario AS "Conta", dominio AS "Domínio", round(usado_gb,1) AS "Usado (GB)", round(cota_gb,1) AS "Cota (GB)", round(ocupacao_pct,1) AS "Ocupação (%)", situacao AS "Situação", caixas AS "Caixas", caixas_atencao + caixas_criticas AS "Caixas em alerta", round(e_mail_gb,1) AS "E-mail (GB)", round(dias_para_encher) AS "Dias para encher" FROM bi.contas WHERE ${W} ORDER BY ocupacao_pct DESC NULLS LAST, usuario${F}` },
      caixas: { nome: 'Caixas de e-mail por ocupação', d: 'table', vs: VS_TABELA, desc: 'Todas as caixas, da mais cheia para a mais vazia. Caixas sem cota aparecem sem percentual.', sql: `SELECT email AS "Caixa", usuario AS "Conta", round(usado_mb) AS "Usado (MB)", round(cota_mb) AS "Cota (MB)", round(ocupacao_pct,1) AS "Ocupação (%)", situacao AS "Situação" FROM bi.caixas WHERE ${W} ORDER BY ocupacao_pct DESC NULLS LAST, email${F}` },
      evolucao: { nome: 'Evolução do espaço', d: 'line', vs: VS_LINHA, desc: 'Espaço usado por conta nos últimos 90 dias (uma leitura por dia).', sql: `SELECT dia AS "Dia", usuario AS "Conta", round(usado_gb,2) AS "Espaço (GB)" FROM bi.contas_historico WHERE ${W} AND dia >= current_date - 90 ORDER BY 1${F}` },
    };
  };

  // ---------- perguntas e disposição de cada painel (col, linha, largura, altura) ----------
  const GC = geral('cliente'), GD = geral('detalhe'), GT = geral('tv');
  const TV1 = {
    pasta: 'Hospedagem TV 1 - Resumo',
    cartoes: [
      [{ ...GT.contas_n }, 0, 0, 6, 3], [{ ...GT.espaco }, 6, 0, 6, 3], [{ ...GT.perto }, 12, 0, 6, 3], [{ ...GT.coleta }, 18, 0, 6, 3],
      [{ ...GT.medidor, nome: 'Ocupação das contas', sql: GT.medidor.sql.replace('SELECT usuario AS "Conta"', 'SELECT COALESCE(dominio, usuario) AS "Conta"') }, 0, 3, 12, 9],
      [{ ...GT.avisos, sql: sqlAvisos('true', '', true, 5) }, 12, 3, 12, 9],
    ],
  };
  const TV2 = {
    pasta: 'Hospedagem TV 2 - Caixas',
    cartoes: [
      [{ nome: 'Caixas mais cheias', d: 'custom:all-medidor', desc: 'As 8 caixas de e-mail com maior ocupação da cota.', sql: `SELECT email AS "Caixa", round(ocupacao_pct) AS "Ocupação (%)", round(usado_mb) || ' MB de ' || round(cota_mb) || ' MB' AS "Detalhe" FROM bi.caixas WHERE ocupacao_pct IS NOT NULL ORDER BY ocupacao_pct DESC LIMIT 8` }, 0, 0, 14, 12],
      [{ nome: 'Contas por espaço usado', d: 'custom:all-medidor', desc: 'As 8 contas que mais ocupam espaço no servidor.', sql: `SELECT COALESCE(dominio, usuario) AS "Conta", COALESCE(round(ocupacao_pct),0) AS "Ocupação (%)", round(usado_gb,1) || ' GB de ' || COALESCE(round(cota_gb,1)::text || ' GB', 'sem limite') AS "Detalhe" FROM bi.contas ORDER BY usado_gb DESC LIMIT 8` }, 14, 0, 10, 12],
    ],
  };
  const TV3 = {
    pasta: 'Hospedagem TV 3 - Evolução',
    cartoes: [
      [{ nome: 'Evolução do espaço', d: 'line', vs: VS_LINHA, desc: 'Espaço usado por conta nos últimos 30 dias.', sql: `SELECT dia AS "Dia", COALESCE(dominio, usuario) AS "Conta", round(usado_gb,2) AS "Espaço (GB)" FROM bi.contas_historico WHERE true AND dia >= current_date - 30 ORDER BY 1` }, 0, 0, 24, 5],
      [{ nome: 'Crescimento das contas', d: 'table', vs: VS_TABELA, desc: 'Crescimento médio por dia e previsão de quando a conta enche (precisa de 7 dias de histórico).', sql: `SELECT COALESCE(dominio, usuario) AS "Domínio", round(usado_gb,1) AS "Usado (GB)", round(cota_gb,1) AS "Cota (GB)", round(ocupacao_pct,1) AS "Ocupação (%)", situacao AS "Situação", round(crescimento_mb_dia) AS "Crescimento (MB/dia)", round(dias_para_encher) AS "Dias para encher" FROM bi.contas ORDER BY ocupacao_pct DESC NULLS LAST, usuario LIMIT 5` }, 0, 5, 24, 7],
    ],
  };
  const DET = {
    pasta: 'Hospedagem - Detalhes',
    cartoes: [
      [GD.contas_n, 0, 0, 5, 3], [GD.espaco, 5, 0, 5, 3], [GD.caixas_n, 10, 0, 5, 3], [GD.perto, 15, 0, 5, 3], [GD.coleta, 20, 0, 4, 3],
      [GD.medidor, 0, 3, 12, 6], [GD.avisos, 12, 3, 12, 6], [GD.contas, 0, 9, 24, 5], [GD.caixas, 0, 14, 24, 8], [GD.evolucao, 0, 22, 24, 6],
    ],
  };
  const ABA_CLIENTE = [
    [GC.contas_n, 0, 2, 6, 3], [GC.espaco, 6, 2, 6, 3], [GC.caixas_n, 12, 2, 6, 3], [GC.perto, 18, 2, 6, 3],
    [GC.medidor, 0, 5, 12, 6], [GC.avisos, 12, 5, 12, 6], [GC.contas, 0, 11, 24, 5], [GC.caixas, 0, 16, 24, 8], [GC.evolucao, 0, 24, 24, 6],
  ];
  const TEXTO_ABA = 'Espaço das contas de hospedagem e ocupação das caixas de e-mail. Os dados são lidos do servidor a cada hora. **Verde:** abaixo de 80% da cota · **Amarelo:** a partir de 80% · **Laranja/vermelho:** a partir de 90%.';

  // ---------- pastas ----------
  const filhos = async (id) => {
    const r = await api('GET', '/api/collection/tree?exclude-other-user-collections=true');
    const achar = (lista) => { for (const c of lista) { if (c.id === id) return c.children || []; const f = achar(c.children || []); if (f) return f; } return null; };
    return id === 'root' ? r : achar(r);
  };
  const garantirPasta = async (caminho) => {
    let pai = null;
    for (const nome of caminho) {
      const lista = await filhos(pai === null ? 'root' : pai);
      let c = lista.find((x) => x.name === nome && !x.archived);
      if (!c) {
        log(`pasta nova: ${caminho.join(' › ')} (falta "${nome}")`);
        if (!APLICAR) return null;
        c = await api('POST', '/api/collection', { name: nome, parent_id: pai });
      }
      pai = c.id;
    }
    return pai;
  };

  // ---------- banco ----------
  const dbs = await api('GET', '/api/database');
  const banco = (dbs.data || dbs).find((d) => d.name === NOME_BANCO);
  if (!banco) throw new Error(`Banco "${NOME_BANCO}" não está cadastrado no Metabase (Admin → Banco de dados).`);
  log(`banco ${NOME_BANCO} = id ${banco.id}`);

  // ---------- perguntas ----------
  const garantirPergunta = async (esp, escopo, pastaId) => {
    const tags = esp.semEscopo || !escopo ? {} : ESC[escopo].tags;
    const dq = { database: banco.id, type: 'native', native: { query: esp.sql, 'template-tags': JSON.parse(JSON.stringify(tags)) } };
    const corpo = { name: esp.nome, description: esp.desc || null, display: esp.d, visualization_settings: esp.vs || {}, dataset_query: dq, collection_id: pastaId };
    const itens = (await api('GET', `/api/collection/${pastaId}/items?models=card`)).data || [];
    const ex = itens.find((i) => i.name === esp.nome);
    if (ex) return (await api('PUT', `/api/card/${ex.id}`, corpo)).id;
    return (await api('POST', '/api/card', corpo)).id;
  };
  const dashcard = (idCartao, col, linha, w, h, mapas) => ({ id: -(Math.floor(Math.random() * 1e9) + 1), card_id: idCartao, dashboard_tab_id: null, row: linha, col, size_x: w, size_y: h, series: [], visualization_settings: {}, parameter_mappings: mapas || [] });
  const PERGUNTAS_BASE = ['Perguntas', 'ALL Tecnologias', 'Paineis TV Kiosk', 'Visão geral Hospedagem - TV'];
  const PAINEIS = ['Paineis', 'Paineis ALL Tecnologias Suporte'];

  const montarPainel = async (nome, descricao, painel, escopo, parametros) => {
    const pastaPerg = await garantirPasta([...PERGUNTAS_BASE, painel.pasta]);
    const pastaPain = await garantirPasta(PAINEIS);
    log(`${nome}: ${painel.cartoes.length} perguntas -> pasta ${painel.pasta} (${pastaPerg ?? 'nova'}); painel em ${pastaPain}`);
    if (!APLICAR) return;
    const cards = [];
    for (const [esp, col, linha, w, h] of painel.cartoes) {
      const id = await garantirPergunta(esp, esp.semEscopo ? null : escopo, pastaPerg);
      const mapas = !esp.semEscopo && escopo === 'detalhe' ? [{ parameter_id: 'cp_conta', card_id: id, target: ['variable', ['template-tag', 'conta']] }] : [];
      cards.push({ ...dashcard(id, col, linha, w, h, mapas) });
    }
    const itens = (await api('GET', `/api/collection/${pastaPain}/items?models=dashboard`)).data || [];
    let d = itens.find((i) => i.name === nome);
    if (!d) d = await api('POST', '/api/dashboard', { name: nome, description: descricao, collection_id: pastaPain, parameters: parametros || [] });
    await api('PUT', `/api/dashboard/${d.id}`, { name: nome, description: descricao, parameters: parametros || [], dashcards: cards, tabs: [] });
    log(`painel "${nome}" pronto: /dashboard/${d.id}`);
    return d.id;
  };

  const resultado = {};
  resultado.detalhe = await montarPainel('Hospedagem - Detalhes', 'Suporte: espaço de todas as contas de hospedagem (cPanel) e ocupação de cada caixa de e-mail. Atualizado a cada hora.', DET, 'detalhe',
    [{ id: 'cp_conta', name: 'Conta', slug: 'conta', type: 'string/=', sectionId: 'string' }]);
  resultado.tv1 = await montarPainel('Hospedagem TV 1 - Resumo', 'TV do suporte: contas de hospedagem, caixas perto da cota e estado da coleta do cPanel.', TV1, 'tv');
  resultado.tv2 = await montarPainel('Hospedagem TV 2 - Caixas', 'TV do suporte: caixas de e-mail mais cheias e contas que mais ocupam espaço.', TV2, 'tv');
  resultado.tv3 = await montarPainel('Hospedagem TV 3 - Evolução', 'TV do suporte: evolução do espaço usado e crescimento das contas.', TV3, 'tv');

  // ---------- aba do cliente ----------
  // padrão da produção: Perguntas › Painel do Cliente › uma pasta por aba
  const colCliente = opc.colCliente || await garantirPasta(['Perguntas', 'Painel do Cliente', 'Hospedagem e e-mail']);
  const pesq = (await api('GET', `/api/search?q=${encodeURIComponent(NOME_PAINEL_CLIENTE)}&models=dashboard`)).data || [];
  const alvo = pesq.find((x) => x.name === NOME_PAINEL_CLIENTE);
  if (!alvo) throw new Error(`Painel "${NOME_PAINEL_CLIENTE}" não encontrado.`);
  const dash = await api('GET', `/api/dashboard/${alvo.id}`);
  const parCliente = (dash.parameters || []).find((p) => p.slug === 'cliente');
  if (!parCliente) throw new Error('O painel não tem o filtro "cliente".');
  log(`painel dos clientes = ${alvo.id}, filtro cliente = ${parCliente.id}`);
  if (dash.tabs.some((t) => t.name === 'Hospedagem e e-mail')) { log('A aba "Hospedagem e e-mail" já existe; atualizando só as perguntas.'); }
  if (!APLICAR) return resultado;
  const novos = [{ id: -1, card_id: null, dashboard_tab_id: -1, row: 0, col: 0, size_x: 24, size_y: 2, series: [], parameter_mappings: [],
    visualization_settings: { virtual_card: { name: null, display: 'text', visualization_settings: {}, dataset_query: {}, archived: false }, text: TEXTO_ABA } }];
  let n = 2;
  const ids = [];
  for (const [esp, col, linha, w, h] of ABA_CLIENTE) {
    const id = await garantirPergunta(esp, 'cliente', colCliente);
    ids.push(id);
    novos.push({ ...dashcard(id, col, linha, w, h, [{ parameter_id: parCliente.id, card_id: id, target: ['variable', ['template-tag', 'all_cliente']] }]), id: -n, dashboard_tab_id: -1 });
    n++;
  }
  if (!dash.tabs.some((t) => t.name === 'Hospedagem e e-mail')) {
    const ant = dash.dashcards.map((c) => ({ id: c.id, card_id: c.card_id, dashboard_tab_id: c.dashboard_tab_id, row: c.row, col: c.col, size_x: c.size_x, size_y: c.size_y, series: c.series || [], visualization_settings: c.visualization_settings, parameter_mappings: c.parameter_mappings }));
    const tabs = [...dash.tabs.map((t) => ({ id: t.id, name: t.name })), { id: -1, name: 'Hospedagem e e-mail' }];
    await api('PUT', `/api/dashboard/${alvo.id}`, { tabs, dashcards: [...ant, ...novos] });
    log('aba "Hospedagem e e-mail" criada no painel dos clientes.');
  }
  resultado.abaCliente = { painel: alvo.id, perguntas: ids };
  return resultado;
}
