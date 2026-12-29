#!/usr/bin/python3
"""Dublê do daemon para a sonda isolada do CLI 3.4.0."""
import hashlib
import json
import os
from pathlib import Path
import sys


posse = Path(os.environ["AGENDA_DOCKER_FIXTURE"])
args = sys.argv[1:]
with (posse / "docker.jsonl").open("a") as log:
    print(json.dumps(args), file=log)


def id_da(chave):
    return hashlib.sha256(chave.encode()).hexdigest()


def estado(chave):
    return posse / id_da(chave)


def ausente(tipo, chave):
    print(f"Error: No such {tipo}: {chave}", file=sys.stderr)
    return 1


def executar(a):
    if a[0] == "version":
        if any("json" in item for item in a):
            print(json.dumps({"Server": {"Version": "29.10.2", "ApiVersion": "1.54", "Os": "linux", "Arch": "amd64"}}))
        elif any(".Client.DefaultAPIVersion" in item for item in a):
            print("1.54 1.54 1.54")
        else:
            print("29.10.2")
    elif a[0] == "info":
        print(json.dumps({"OSType": "linux", "Architecture": "x86_64"}))
    elif a[:2] == ["image", "inspect"]:
        print("[]")
    elif a[0] in {"container", "network", "volume"} and a[1] == "inspect":
        chave = a[2] if a[2] != "--format" else a[4]
        if not estado(chave).exists():
            return ausente(a[0], chave)
        formato = " ".join(a)
        if ".State" in formato:
            print(json.dumps({"Running": True, "Status": "running", "Health": {"Status": "healthy"}}))
        elif ".Labels" in formato:
            print("{}")
        else:
            print("[]")
    elif a[:2] in (["volume", "create"], ["network", "create"]):
        estado(a[-1]).touch()
        print(id_da(a[-1]) if a[0] == "network" else a[-1])
    elif a[0] == "create":
        nome = a[a.index("--name") + 1] if "--name" in a else str(len(list(posse.iterdir())))
        estado(nome).touch()
        ident = id_da(nome)
        estado(ident).touch()
        print(ident)
    elif a[0] == "cp":
        sys.stdin.buffer.read()
    elif a[0] == "wait":
        print("0")
    elif a[0] == "start":
        (posse / "fronteira-postgres").write_text(a[-1])
        print("agenda: fronteira da sonda antes de iniciar PostgreSQL", file=sys.stderr)
        return 71
    elif a[0] in {"rm", "ps", "exec", "logs", "stop"} or a[1:2] in (["ls"], ["rm"]):
        pass
    else:
        print("agenda: operação não modelada no dublê", file=sys.stderr)
        return 78
    return 0


sys.exit(executar(args))
