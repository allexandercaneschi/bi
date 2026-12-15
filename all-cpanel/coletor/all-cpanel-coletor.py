#!/usr/bin/env python3
"""ALL cPanel - coletor (somente leitura no WHM, grava no PostgreSQL "cpanel").

Fluxo: listaccts (todas as contas) -> para cada conta, Email::list_pops_with_disk
via uapi_cpanel -> monta um JSON -> chama cpanel.ingerir() pelo psql.

Só usa a biblioteca padrão do Python 3. Configuração em /etc/all-cpanel.env
(ver all-cpanel.env.example). O token do WHM fica num arquivo (chmod 600), nunca
na linha de comando nem em log.

Uso:  all-cpanel-coletor.py [--so-testar]   (--so-testar lê o WHM e mostra o resumo, sem gravar)
"""
import json
import os
import secrets
import ssl
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

CONF = os.environ.get("ALL_CPANEL_CONF", "/etc/all-cpanel.env")


def carregar_conf(caminho):
    conf = {}
    with open(caminho, encoding="utf-8") as f:
        for linha in f:
            linha = linha.strip()
            if not linha or linha.startswith("#") or "=" not in linha:
                continue
            k, v = linha.split("=", 1)
            conf[k.strip()] = v.strip().strip('"').strip("'")
    return conf


def log(msg):
    print(f"{datetime.now().strftime('%Y-%m-%d %H:%M:%S')} {msg}", flush=True)


class Whm:
    def __init__(self, host, porta, usuario, token, verificar_tls=True, timeout=120):
        self.base = f"https://{host}:{porta}/json-api/"
        self.cab = {"Authorization": f"whm {usuario}:{token}"}
        self.timeout = timeout
        self.ctx = ssl.create_default_context()
        if not verificar_tls:
            self.ctx.check_hostname = False
            self.ctx.verify_mode = ssl.CERT_NONE

    def chamar(self, funcao, **params):
        params["api.version"] = "1"
        url = self.base + funcao + "?" + urllib.parse.urlencode(params)
        ultimo = None
        for tentativa in range(3):
            try:
                req = urllib.request.Request(url, headers=self.cab)
                with urllib.request.urlopen(req, timeout=self.timeout, context=self.ctx) as r:
                    return json.load(r)
            except urllib.error.HTTPError as e:
                # 401/403 = token ou usuário errado: repetir não adianta
                if e.code in (401, 403):
                    raise RuntimeError(f"WHM recusou o acesso (HTTP {e.code}) em {funcao}") from None
                ultimo = f"HTTP {e.code}"
            except Exception as e:  # rede, TLS, tempo esgotado
                ultimo = f"{type(e).__name__}: {e}"
            time.sleep(3 * (tentativa + 1))
        raise RuntimeError(f"falha em {funcao}: {ultimo}")


def numero_mb(texto):
    """'41689M' -> 41689.0 ; 'unlimited' -> None."""
    if texto is None:
        return None
    t = str(texto).strip().lower()
    if t in ("", "unlimited", "ilimitado"):
        return None
    t = t.rstrip("m")
    try:
        return float(t)
    except ValueError:
        return None


def inteiro(texto):
    if texto is None:
        return None
    t = str(texto).strip().lower()
    if t in ("", "unlimited"):
        return None
    try:
        return int(float(t))
    except ValueError:
        return None


def bytes_para_mb(v):
    try:
        return round(float(v) / 1048576.0, 2)
    except (TypeError, ValueError):
        return None


def coletar(whm, servidor):
    t0 = time.time()
    inicio = datetime.now(timezone.utc)
    erros = []

    resp = whm.chamar("listaccts")
    if resp.get("metadata", {}).get("result") != 1:
        raise RuntimeError("listaccts: " + str(resp.get("metadata", {}).get("reason")))
    contas = []
    for a in resp["data"]["acct"]:
        contas.append({
            "usuario": a["user"],
            "dominio": a.get("domain"),
            "plano": a.get("plan"),
            "email_contato": a.get("email"),
            "ip": a.get("ip"),
            "criada_em": a.get("unix_startdate"),
            "suspensa": bool(int(a.get("suspended") or 0)),
            "motivo_suspensao": a.get("suspendreason") if a.get("suspended") else None,
            "usado_mb": numero_mb(a.get("diskused")),
            "cota_mb": numero_mb(a.get("disklimit")),
            "inodes_usados": inteiro(a.get("inodesused")),
            "inodes_cota": inteiro(a.get("inodeslimit")),
            "max_caixas": inteiro(a.get("maxpop")),
            "cota_max_caixa_mb": numero_mb(a.get("max_emailacct_quota")),
        })
    log(f"listaccts: {len(contas)} contas")

    caixas, usuarios_ok = [], []
    for c in contas:
        u = c["usuario"]
        try:
            r = whm.chamar("uapi_cpanel", **{
                "cpanel.user": u, "cpanel.module": "Email",
                "cpanel.function": "list_pops_with_disk"})
            uapi = r.get("data", {}).get("uapi", {})
            if r.get("metadata", {}).get("result") != 1 or uapi.get("status") != 1:
                motivo = (uapi.get("errors") or [r.get("metadata", {}).get("reason")])[0]
                erros.append(f"{u}: {motivo}")
                continue
            lista = uapi.get("data") or []
            for e in lista:
                cota = e.get("_diskquota")
                try:
                    cota_mb = bytes_para_mb(cota) if float(cota) > 0 else None
                except (TypeError, ValueError):
                    cota_mb = None  # "unlimited"
                caixas.append({
                    "usuario": u,
                    "email": e.get("email"),
                    "dominio": e.get("domain"),
                    "usado_mb": bytes_para_mb(e.get("_diskused")),
                    "cota_mb": cota_mb,
                    "suspensa_login": bool(int(e.get("suspended_login") or 0)),
                    "suspensa_entrada": bool(int(e.get("suspended_incoming") or 0)),
                    "alterada_em": e.get("mtime"),
                })
            usuarios_ok.append(u)
            log(f"  {u}: {len(lista)} caixas")
        except Exception as e:  # uma conta com problema não derruba as outras
            erros.append(f"{u}: {e}")
            log(f"  {u}: ERRO {e}")

    return {
        "servidor": servidor,
        "inicio": inicio.isoformat(),
        "segundos": round(time.time() - t0, 1),
        "contas": contas,
        "caixas": caixas,
        "usuarios_ok": usuarios_ok,
        "erros": erros,
    }


def psql(conf, sql):
    cmd = conf.get("PSQL_CMD", "psql -X -q -t -A -v ON_ERROR_STOP=1 -d cpanel").split()
    p = subprocess.run(cmd, input=sql, text=True, capture_output=True, timeout=300)
    if p.returncode != 0:
        raise RuntimeError("psql: " + (p.stderr or p.stdout).strip()[:500])
    return p.stdout.strip()


def gravar(conf, payload):
    # dollar-quoting com etiqueta aleatória: o JSON nunca contém a etiqueta
    tag = "ALL" + secrets.token_hex(6)
    sql = (f"SET ROLE {conf.get('PG_PAPEL', 'cpanel')};\n"
           f"SELECT cpanel.ingerir(${tag}${json.dumps(payload, ensure_ascii=False)}${tag}$::jsonb);\n")
    return psql(conf, sql)


def gravar_falha(conf, servidor, inicio, erro):
    tag = "ALL" + secrets.token_hex(6)
    sql = (f"SET ROLE {conf.get('PG_PAPEL', 'cpanel')};\n"
           f"SELECT cpanel.registrar_falha(${tag}${servidor}${tag}$, "
           f"${tag}${inicio}${tag}$::timestamptz, ${tag}${erro}${tag}$);\n")
    try:
        psql(conf, sql)
    except Exception as e:
        log(f"não consegui registrar a falha no banco: {e}")


def main():
    so_testar = "--so-testar" in sys.argv
    conf = carregar_conf(CONF)
    servidor = conf.get("SERVIDOR", "allhosts")
    with open(conf["WHM_TOKEN_FILE"], encoding="utf-8") as f:
        token = f.read().strip()
    whm = Whm(conf["WHM_HOST"], conf.get("WHM_PORTA", "2087"), conf["WHM_USUARIO"], token,
              verificar_tls=conf.get("WHM_VERIFICAR_TLS", "1") != "0")
    inicio = datetime.now(timezone.utc).isoformat()
    try:
        payload = coletar(whm, servidor)
    except Exception as e:
        log(f"FALHA: {e}")
        if not so_testar:
            gravar_falha(conf, servidor, inicio, str(e))
        return 1

    if so_testar:
        log(f"teste: {len(payload['contas'])} contas, {len(payload['caixas'])} caixas, "
            f"{len(payload['erros'])} erros em {payload['segundos']} s (nada foi gravado)")
        for e in payload["erros"]:
            log(f"  erro: {e}")
        return 0

    try:
        res = gravar(conf, payload)
    except Exception as e:
        log(f"FALHA ao gravar: {e}")
        gravar_falha(conf, servidor, inicio, f"gravação: {e}")
        return 2
    log(f"gravado: {res} em {payload['segundos']} s; erros: {len(payload['erros'])}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
