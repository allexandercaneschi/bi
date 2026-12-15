-- ALL cPanel (monitoramento de contas e caixas de e-mail do WHM/cPanel no ALL B.I)
-- Rodar como superusuário (postgres) DENTRO do banco "cpanel":
--   sudo -u postgres psql -d cpanel -v ON_ERROR_STOP=1 -f 001_cpanel.sql
-- Pode ser reaplicado: tudo usa IF NOT EXISTS / OR REPLACE.

CREATE SCHEMA IF NOT EXISTS cpanel;

-- ---------------------------------------------------------------- contas
CREATE TABLE IF NOT EXISTS cpanel.contas (
    servidor            text        NOT NULL,           -- apelido do WHM (ex.: allhosts)
    usuario             text        NOT NULL,           -- usuário da conta no cPanel
    dominio             text,
    plano               text,
    email_contato       text,
    ip                  text,
    criada_em           timestamptz,
    suspensa            boolean     NOT NULL DEFAULT false,
    motivo_suspensao    text,
    usado_mb            numeric(14,2),
    cota_mb             numeric(14,2),                  -- NULL = ilimitada
    inodes_usados       bigint,
    inodes_cota         bigint,                         -- NULL = ilimitado
    max_caixas          integer,                        -- NULL = ilimitado
    cota_max_caixa_mb   numeric(14,2),                  -- teto de cota por caixa (NULL = ilimitado)
    ativa               boolean     NOT NULL DEFAULT true,
    atualizado_em       timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (servidor, usuario)
);

-- ---------------------------------------------------------------- caixas
CREATE TABLE IF NOT EXISTS cpanel.caixas (
    servidor            text        NOT NULL,
    email               text        NOT NULL,
    usuario             text        NOT NULL,           -- conta do cPanel dona da caixa
    dominio             text,
    usado_mb            numeric(14,2),
    cota_mb             numeric(14,2),                  -- NULL = ilimitada
    suspensa_login      boolean     NOT NULL DEFAULT false,
    suspensa_entrada    boolean     NOT NULL DEFAULT false,
    alterada_em         timestamptz,
    ativa               boolean     NOT NULL DEFAULT true,
    atualizado_em       timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (servidor, email)
);
CREATE INDEX IF NOT EXISTS caixas_usuario_idx ON cpanel.caixas (servidor, usuario) WHERE ativa;

-- ------------------------------------------------------------- histórico
-- Uma linha por dia (a última coleta do dia vence).
CREATE TABLE IF NOT EXISTS cpanel.contas_hist (
    servidor    text    NOT NULL,
    usuario     text    NOT NULL,
    dia         date    NOT NULL,
    usado_mb    numeric(14,2),
    cota_mb     numeric(14,2),
    caixas      integer,
    PRIMARY KEY (servidor, usuario, dia)
);

CREATE TABLE IF NOT EXISTS cpanel.caixas_hist (
    servidor    text    NOT NULL,
    email       text    NOT NULL,
    dia         date    NOT NULL,
    usado_mb    numeric(14,2),
    cota_mb     numeric(14,2),
    PRIMARY KEY (servidor, email, dia)
);

-- ---------------------------------------------------------------- coletas
CREATE TABLE IF NOT EXISTS cpanel.coletas (
    id          bigserial   PRIMARY KEY,
    servidor    text        NOT NULL,
    inicio      timestamptz NOT NULL,
    fim         timestamptz NOT NULL DEFAULT now(),
    status      text        NOT NULL,                   -- ok | parcial | falha
    contas      integer     NOT NULL DEFAULT 0,
    caixas      integer     NOT NULL DEFAULT 0,
    segundos    numeric(8,1),
    erro        text
);
CREATE INDEX IF NOT EXISTS coletas_servidor_fim_idx ON cpanel.coletas (servidor, fim DESC);

-- ---------------------------------------------------------------- ingestão
-- Payload (montado pelo coletor):
-- { "servidor": "allhosts", "inicio": "2026-12-15T13:00:00Z", "segundos": 12.3,
--   "contas":  [ {usuario, dominio, plano, email_contato, ip, criada_em(epoch), suspensa,
--                 motivo_suspensao, usado_mb, cota_mb, inodes_usados, inodes_cota,
--                 max_caixas, cota_max_caixa_mb} ],
--   "caixas":  [ {usuario, email, dominio, usado_mb, cota_mb, suspensa_login,
--                 suspensa_entrada, alterada_em(epoch)} ],
--   "usuarios_ok": ["tecmar", ...],     -- contas cuja lista de caixas veio completa
--   "erros": ["texto", ...] }
CREATE OR REPLACE FUNCTION cpanel.ingerir(p jsonb) RETURNS jsonb
LANGUAGE plpgsql AS $fn$
DECLARE
    v_srv    text        := p->>'servidor';
    v_hoje   date        := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
    v_inicio timestamptz := COALESCE((p->>'inicio')::timestamptz, now());
    v_erros  jsonb       := COALESCE(p->'erros', '[]'::jsonb);
    v_nc     integer;
    v_nx     integer;
BEGIN
    IF v_srv IS NULL OR v_srv = '' OR jsonb_typeof(p->'contas') IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION 'payload inválido: servidor/contas ausentes';
    END IF;

    -- contas
    INSERT INTO cpanel.contas AS t
        (servidor, usuario, dominio, plano, email_contato, ip, criada_em, suspensa, motivo_suspensao,
         usado_mb, cota_mb, inodes_usados, inodes_cota, max_caixas, cota_max_caixa_mb, ativa, atualizado_em)
    SELECT v_srv, c.usuario, c.dominio, c.plano, c.email_contato, c.ip,
           CASE WHEN c.criada_em IS NOT NULL THEN to_timestamp(c.criada_em) END,
           COALESCE(c.suspensa, false), NULLIF(c.motivo_suspensao, ''),
           c.usado_mb, c.cota_mb, c.inodes_usados, c.inodes_cota, c.max_caixas, c.cota_max_caixa_mb,
           true, now()
      FROM jsonb_to_recordset(p->'contas') AS c(
           usuario text, dominio text, plano text, email_contato text, ip text, criada_em bigint,
           suspensa boolean, motivo_suspensao text, usado_mb numeric, cota_mb numeric,
           inodes_usados bigint, inodes_cota bigint, max_caixas integer, cota_max_caixa_mb numeric)
     WHERE c.usuario IS NOT NULL
    ON CONFLICT (servidor, usuario) DO UPDATE SET
        dominio = EXCLUDED.dominio, plano = EXCLUDED.plano, email_contato = EXCLUDED.email_contato,
        ip = EXCLUDED.ip, criada_em = EXCLUDED.criada_em, suspensa = EXCLUDED.suspensa,
        motivo_suspensao = EXCLUDED.motivo_suspensao, usado_mb = EXCLUDED.usado_mb,
        cota_mb = EXCLUDED.cota_mb, inodes_usados = EXCLUDED.inodes_usados,
        inodes_cota = EXCLUDED.inodes_cota, max_caixas = EXCLUDED.max_caixas,
        cota_max_caixa_mb = EXCLUDED.cota_max_caixa_mb, ativa = true, atualizado_em = now();
    GET DIAGNOSTICS v_nc = ROW_COUNT;

    -- conta que sumiu do WHM (apagada/movida) deixa de ser ativa; o histórico fica
    UPDATE cpanel.contas
       SET ativa = false, atualizado_em = now()
     WHERE servidor = v_srv AND ativa
       AND usuario NOT IN (SELECT x.usuario FROM jsonb_to_recordset(p->'contas') AS x(usuario text));

    -- caixas
    INSERT INTO cpanel.caixas AS t
        (servidor, email, usuario, dominio, usado_mb, cota_mb, suspensa_login, suspensa_entrada,
         alterada_em, ativa, atualizado_em)
    SELECT v_srv, x.email, x.usuario, x.dominio, x.usado_mb, x.cota_mb,
           COALESCE(x.suspensa_login, false), COALESCE(x.suspensa_entrada, false),
           CASE WHEN x.alterada_em IS NOT NULL THEN to_timestamp(x.alterada_em) END,
           true, now()
      FROM jsonb_to_recordset(COALESCE(p->'caixas', '[]'::jsonb)) AS x(
           usuario text, email text, dominio text, usado_mb numeric, cota_mb numeric,
           suspensa_login boolean, suspensa_entrada boolean, alterada_em bigint)
     WHERE x.email IS NOT NULL AND x.usuario IS NOT NULL
    ON CONFLICT (servidor, email) DO UPDATE SET
        usuario = EXCLUDED.usuario, dominio = EXCLUDED.dominio, usado_mb = EXCLUDED.usado_mb,
        cota_mb = EXCLUDED.cota_mb, suspensa_login = EXCLUDED.suspensa_login,
        suspensa_entrada = EXCLUDED.suspensa_entrada, alterada_em = EXCLUDED.alterada_em,
        ativa = true, atualizado_em = now();
    GET DIAGNOSTICS v_nx = ROW_COUNT;

    -- caixa apagada: só marca inativa nas contas cuja lista veio completa nesta coleta
    UPDATE cpanel.caixas
       SET ativa = false, atualizado_em = now()
     WHERE servidor = v_srv AND ativa
       AND usuario IN (SELECT jsonb_array_elements_text(COALESCE(p->'usuarios_ok', '[]'::jsonb)))
       AND email NOT IN (SELECT y.email FROM jsonb_to_recordset(COALESCE(p->'caixas', '[]'::jsonb)) AS y(email text));

    -- histórico diário
    INSERT INTO cpanel.contas_hist AS h (servidor, usuario, dia, usado_mb, cota_mb, caixas)
    SELECT c.servidor, c.usuario, v_hoje, c.usado_mb, c.cota_mb,
           (SELECT count(*)::int FROM cpanel.caixas k
             WHERE k.servidor = c.servidor AND k.usuario = c.usuario AND k.ativa)
      FROM cpanel.contas c
     WHERE c.servidor = v_srv AND c.ativa
    ON CONFLICT (servidor, usuario, dia) DO UPDATE SET
        usado_mb = EXCLUDED.usado_mb, cota_mb = EXCLUDED.cota_mb, caixas = EXCLUDED.caixas;

    INSERT INTO cpanel.caixas_hist (servidor, email, dia, usado_mb, cota_mb)
    SELECT k.servidor, k.email, v_hoje, k.usado_mb, k.cota_mb
      FROM cpanel.caixas k
     WHERE k.servidor = v_srv AND k.ativa
    ON CONFLICT (servidor, email, dia) DO UPDATE SET
        usado_mb = EXCLUDED.usado_mb, cota_mb = EXCLUDED.cota_mb;

    -- retenção: 800 dias de histórico, 90 dias de registro de coletas
    DELETE FROM cpanel.contas_hist  WHERE dia < v_hoje - 800;
    DELETE FROM cpanel.caixas_hist  WHERE dia < v_hoje - 800;
    DELETE FROM cpanel.coletas      WHERE fim < now() - interval '90 days';

    INSERT INTO cpanel.coletas (servidor, inicio, status, contas, caixas, segundos, erro)
    VALUES (v_srv, v_inicio,
            CASE WHEN jsonb_array_length(v_erros) = 0 THEN 'ok' ELSE 'parcial' END,
            v_nc, v_nx, NULLIF(p->>'segundos', '')::numeric,
            NULLIF(left((SELECT string_agg(e, ' | ') FROM jsonb_array_elements_text(v_erros) AS e), 1000), ''));

    RETURN jsonb_build_object('contas', v_nc, 'caixas', v_nx, 'erros', jsonb_array_length(v_erros));
END
$fn$;

-- falha total (WHM fora do ar, token recusado...): só registra, não mexe nos dados
CREATE OR REPLACE FUNCTION cpanel.registrar_falha(p_servidor text, p_inicio timestamptz, p_erro text)
RETURNS void LANGUAGE sql AS $fn$
    INSERT INTO cpanel.coletas (servidor, inicio, status, erro)
    VALUES (p_servidor, COALESCE(p_inicio, now()), 'falha', left(p_erro, 1000));
$fn$;

-- ---------------------------------------------------------------- views do B.I
CREATE SCHEMA IF NOT EXISTS bi;

-- Situação por ocupação: Normal < 80% <= Atenção < 90% <= Crítica < 100% <= Cheia
CREATE OR REPLACE FUNCTION bi.situacao_cota(usado numeric, cota numeric, suspensa boolean DEFAULT false)
RETURNS text LANGUAGE sql IMMUTABLE AS $fn$
    SELECT CASE
        WHEN suspensa                         THEN 'Suspensa'
        WHEN cota IS NULL OR cota <= 0        THEN 'Sem limite'
        WHEN usado >= cota                    THEN 'Cheia'
        WHEN usado >= cota * 0.9              THEN 'Crítica'
        WHEN usado >= cota * 0.8              THEN 'Atenção'
        ELSE 'Normal' END
$fn$;

CREATE OR REPLACE VIEW bi.contas AS
SELECT c.servidor,
       c.usuario,
       c.dominio,
       c.plano,
       c.email_contato,
       c.suspensa,
       c.criada_em,
       round(c.usado_mb / 1024.0, 2)                                       AS usado_gb,
       round(c.cota_mb  / 1024.0, 2)                                       AS cota_gb,
       CASE WHEN c.cota_mb > 0 THEN round(100.0 * c.usado_mb / c.cota_mb, 1) END AS ocupacao_pct,
       bi.situacao_cota(c.usado_mb, c.cota_mb, c.suspensa)                  AS situacao,
       CASE bi.situacao_cota(c.usado_mb, c.cota_mb, c.suspensa)
            WHEN 'Cheia' THEN 1 WHEN 'Crítica' THEN 2 WHEN 'Atenção' THEN 3
            WHEN 'Suspensa' THEN 4 WHEN 'Normal' THEN 5 ELSE 6 END         AS situacao_ordem,
       c.inodes_usados,
       c.inodes_cota,
       COALESCE(k.caixas, 0)                                               AS caixas,
       COALESCE(k.caixas_atencao, 0)                                       AS caixas_atencao,
       COALESCE(k.caixas_criticas, 0)                                      AS caixas_criticas,
       COALESCE(k.mail_gb, 0)                                              AS e_mail_gb,
       c.max_caixas,
       -- projeção linear dos últimos 30 dias (precisa de pelo menos 7 dias de histórico)
       CASE WHEN p.dias >= 7 AND p.mb_dia > 0.01 AND c.cota_mb > c.usado_mb
            THEN round(((c.cota_mb - c.usado_mb) / p.mb_dia)::numeric, 0) END AS dias_para_encher,
       round(p.mb_dia::numeric, 1)                                         AS crescimento_mb_dia,
       c.atualizado_em
  FROM cpanel.contas c
  LEFT JOIN LATERAL (
        SELECT count(*)                                                                 AS caixas,
               count(*) FILTER (WHERE bi.situacao_cota(x.usado_mb, x.cota_mb) = 'Atenção')  AS caixas_atencao,
               count(*) FILTER (WHERE bi.situacao_cota(x.usado_mb, x.cota_mb) IN ('Crítica','Cheia')) AS caixas_criticas,
               round(sum(x.usado_mb) / 1024.0, 2)                                       AS mail_gb
          FROM cpanel.caixas x
         WHERE x.servidor = c.servidor AND x.usuario = c.usuario AND x.ativa) k ON true
  LEFT JOIN LATERAL (
        SELECT count(*) AS dias,
               regr_slope(h.usado_mb::float8, (h.dia - date '2000-01-01')::float8) AS mb_dia
          FROM cpanel.contas_hist h
         WHERE h.servidor = c.servidor AND h.usuario = c.usuario
           AND h.dia >= (now() AT TIME ZONE 'America/Sao_Paulo')::date - 30) p ON true
 WHERE c.ativa;

CREATE OR REPLACE VIEW bi.caixas AS
SELECT x.servidor,
       x.usuario,                                   -- conta do cPanel (é a coluna do filtro por cliente)
       c.dominio                                    AS dominio_conta,
       x.email,
       x.dominio,
       split_part(x.email, '@', 1)                  AS caixa,
       round(x.usado_mb, 1)                         AS usado_mb,
       round(x.cota_mb, 1)                          AS cota_mb,
       CASE WHEN x.cota_mb > 0 THEN round(100.0 * x.usado_mb / x.cota_mb, 1) END AS ocupacao_pct,
       bi.situacao_cota(x.usado_mb, x.cota_mb)      AS situacao,
       CASE bi.situacao_cota(x.usado_mb, x.cota_mb)
            WHEN 'Cheia' THEN 1 WHEN 'Crítica' THEN 2 WHEN 'Atenção' THEN 3
            WHEN 'Normal' THEN 5 ELSE 6 END         AS situacao_ordem,
       round(GREATEST(x.cota_mb - x.usado_mb, 0), 1) AS livre_mb,
       x.suspensa_login,
       x.suspensa_entrada,
       x.alterada_em,
       x.atualizado_em
  FROM cpanel.caixas x
  JOIN cpanel.contas c ON c.servidor = x.servidor AND c.usuario = x.usuario AND c.ativa
 WHERE x.ativa;

CREATE OR REPLACE VIEW bi.contas_historico AS
SELECT h.servidor, h.usuario, c.dominio, h.dia,
       round(h.usado_mb / 1024.0, 2) AS usado_gb,
       round(h.cota_mb  / 1024.0, 2) AS cota_gb,
       CASE WHEN h.cota_mb > 0 THEN round(100.0 * h.usado_mb / h.cota_mb, 1) END AS ocupacao_pct,
       h.caixas
  FROM cpanel.contas_hist h
  JOIN cpanel.contas c ON c.servidor = h.servidor AND c.usuario = h.usuario AND c.ativa;

CREATE OR REPLACE VIEW bi.caixas_historico AS
SELECT h.servidor, k.usuario, h.email, h.dia,
       round(h.usado_mb, 1) AS usado_mb,
       round(h.cota_mb, 1)  AS cota_mb,
       CASE WHEN h.cota_mb > 0 THEN round(100.0 * h.usado_mb / h.cota_mb, 1) END AS ocupacao_pct
  FROM cpanel.caixas_hist h
  JOIN cpanel.caixas k ON k.servidor = h.servidor AND k.email = h.email AND k.ativa;

-- Saúde da coleta (cartão "Saúde da coleta"): é interno da ALL, sem coluna de cliente
CREATE OR REPLACE VIEW bi.coleta AS
SELECT servidor, fim AS ultima_coleta, status, contas, caixas, segundos, erro,
       round(extract(epoch FROM (now() - fim)) / 3600.0, 1) AS horas_desde,
       CASE WHEN status = 'falha' OR now() - fim > interval '6 hours' THEN 'Atrasada'
            WHEN status = 'parcial' THEN 'Parcial' ELSE 'Em dia' END AS situacao
  FROM (SELECT DISTINCT ON (servidor) * FROM cpanel.coletas ORDER BY servidor, fim DESC) u;
