#!/bin/bash
# ALL cPanel - instalador (rodar como ROOT na VM do PostgreSQL)
#   BI_HOST=<IP do servidor do Metabase> ./instalar.sh
#
# Espera, na mesma pasta do script:
#   001_cpanel.sql, all-cpanel-coletor.py, all-cpanel.env.example, whm.token (só o token, 1 linha)
# Faz, nesta ordem (pode ser repetido sem estragar):
#   1. cria os papéis cpanel (dono, sem login) e cpanel_bi (só leitura) e o banco cpanel
#   2. aplica o 001_cpanel.sql como dono (cpanel) e dá SELECT ao cpanel_bi só no schema bi
#   3. instala o coletor em /opt/all-cpanel, o token (chmod 600) e o cron horário
#   4. libera o cpanel_bi no pg_hba para o host do Metabase (BI_HOST) se ainda não houver
#   5. roda uma coleta e mostra o resultado
# A senha do cpanel_bi é gerada aqui e guardada em /root/.all-cpanel-db.env (chmod 600).
set -u
AQUI="$(cd "$(dirname "$0")" && pwd)"
if command -v runuser >/dev/null; then PG="runuser -u postgres --"; else PG="sudo -u postgres"; fi
cd /tmp || exit 1
ok(){ echo "[ok] $*"; }
falha(){ echo "[ERRO] $*" >&2; exit 1; }

[ "$(id -u)" = 0 ] || falha "rode como root"
[ -n "${BI_HOST:-}" ] || falha "informe BI_HOST (IP do servidor onde roda o Metabase)"
for f in 001_cpanel.sql all-cpanel-coletor.py all-cpanel.env.example whm.token; do
  [ -s "$AQUI/$f" ] || falha "falta $AQUI/$f"
done
command -v python3 >/dev/null || falha "python3 não encontrado"
command -v psql >/dev/null || falha "psql não encontrado"
$PG psql -tAc "select 1" >/dev/null 2>&1 || falha "não consegui falar com o PostgreSQL como postgres"

# 1. papéis e banco ---------------------------------------------------------
ENVDB=/root/.all-cpanel-db.env
if [ -s "$ENVDB" ]; then . "$ENVDB"; else CPANEL_BI_SENHA="$(python3 -c 'import secrets;print(secrets.token_urlsafe(24))')"; fi
$PG psql -v ON_ERROR_STOP=1 -q <<SQL || falha "papéis"
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='cpanel')    THEN CREATE ROLE cpanel NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='cpanel_bi') THEN CREATE ROLE cpanel_bi LOGIN; END IF;
END \$\$;
ALTER ROLE cpanel_bi WITH LOGIN PASSWORD '${CPANEL_BI_SENHA}';
ALTER ROLE cpanel_bi SET default_transaction_read_only = on;
SQL
if [ -z "$($PG psql -tAc "select 1 from pg_database where datname='cpanel'")" ]; then
  $PG psql -v ON_ERROR_STOP=1 -q -c "CREATE DATABASE cpanel OWNER cpanel ENCODING 'UTF8' TEMPLATE template0" || falha "banco"
fi
$PG psql -v ON_ERROR_STOP=1 -q -d cpanel <<'SQL' || falha "permissões do banco"
REVOKE ALL ON DATABASE cpanel FROM PUBLIC;
GRANT CONNECT ON DATABASE cpanel TO cpanel_bi;
SQL
umask 077
printf 'CPANEL_BI_SENHA=%q\n' "$CPANEL_BI_SENHA" > "$ENVDB"
ok "papéis e banco prontos (senha do cpanel_bi em $ENVDB)"

# 2. esquema -----------------------------------------------------------------
$PG env PGOPTIONS='-c role=cpanel' psql -X -q -v ON_ERROR_STOP=1 -d cpanel -f - < "$AQUI/001_cpanel.sql" || falha "001_cpanel.sql"
$PG psql -v ON_ERROR_STOP=1 -q -d cpanel <<'SQL' || falha "grants do schema bi"
GRANT USAGE ON SCHEMA bi TO cpanel_bi;
GRANT SELECT ON ALL TABLES IN SCHEMA bi TO cpanel_bi;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA bi TO cpanel_bi;
ALTER DEFAULT PRIVILEGES FOR ROLE cpanel IN SCHEMA bi GRANT SELECT ON TABLES TO cpanel_bi;
SQL
ok "esquema aplicado; cpanel_bi só enxerga o schema bi"

# 3. coletor + token + cron ----------------------------------------------------
install -d -o postgres -g postgres -m 750 /opt/all-cpanel
install -o postgres -g postgres -m 755 "$AQUI/all-cpanel-coletor.py" /opt/all-cpanel/all-cpanel-coletor.py
install -o postgres -g postgres -m 600 "$AQUI/whm.token" /opt/all-cpanel/whm.token
[ -e /etc/all-cpanel.env ] || install -o postgres -g postgres -m 600 "$AQUI/all-cpanel.env.example" /etc/all-cpanel.env
touch /var/log/all-cpanel.log; chown postgres:postgres /var/log/all-cpanel.log; chmod 640 /var/log/all-cpanel.log
cat > /etc/cron.d/all-cpanel <<'CRON'
# ALL cPanel: coleta do WHM a cada hora (minuto 7)
7 * * * * postgres /opt/all-cpanel/all-cpanel-coletor.py >> /var/log/all-cpanel.log 2>&1
CRON
chmod 644 /etc/cron.d/all-cpanel
cat > /etc/logrotate.d/all-cpanel <<'LR'
/var/log/all-cpanel.log {
    weekly
    rotate 8
    compress
    missingok
    notifempty
    create 640 postgres postgres
}
LR
ok "coletor instalado em /opt/all-cpanel, cron em /etc/cron.d/all-cpanel"

# 4. pg_hba para o Metabase ----------------------------------------------------
HBA="$($PG psql -tAc 'show hba_file')"
if grep -Eq '^[[:space:]]*host[[:space:]]+cpanel[[:space:]]+cpanel_bi[[:space:]]' "$HBA"; then
  ok "pg_hba já tem a regra do cpanel_bi"
else
  cp -a "$HBA" "$HBA.antes-cpanel"
  echo "host    cpanel    cpanel_bi    ${BI_HOST}/32    scram-sha-256" >> "$HBA"
  $PG psql -tAc 'select pg_reload_conf()' >/dev/null
  ok "regra adicionada ao pg_hba (cópia em $HBA.antes-cpanel) e configuração recarregada"
fi

# 5. primeira coleta -----------------------------------------------------------
echo "--- primeira coleta"
$PG /opt/all-cpanel/all-cpanel-coletor.py || falha "a coleta falhou (veja a mensagem acima)"
$PG psql -d cpanel -c "select servidor, status, contas, caixas, segundos from cpanel.coletas order by id desc limit 1"
$PG psql -d cpanel -c "select usuario, usado_gb, cota_gb, ocupacao_pct, situacao, caixas from bi.contas order by usado_gb desc"
ok "pronto"
