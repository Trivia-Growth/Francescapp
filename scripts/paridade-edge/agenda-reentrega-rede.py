"""Atesta o namespace Linux e o peer Unix, sem enviar comandos ao daemon."""
import json
import os
import socket
import stat
import struct
import subprocess
import sys


def validar_rede(atual, host, peer, links, rotas=(), inicial=True):
    if atual == host or atual != peer:
        raise ValueError("daemon e executor precisam do mesmo namespace isolado")
    if inicial and {link["ifname"] for link in links} != {"lo"}:
        raise ValueError("namespace inicial tem interface além do loopback")
    if any(link["ifname"] != "lo" and link.get("linkinfo", {}).get("info_kind") not in {"bridge", "veth"}
           for link in links):
        raise ValueError("interface externa fora da rede isolada")
    if any(rota.get("dst") == "default" or rota.get("gateway") for rota in rotas):
        raise ValueError("namespace tem rota de saída")


def ip(*args):
    return json.loads(subprocess.check_output(["/usr/sbin/ip", "-j", *args], timeout=5))


def observar(caminho, inicial):
    estado = os.lstat(caminho)
    if not stat.S_ISSOCK(estado.st_mode) or estado.st_uid != os.getuid():
        raise ValueError("socket fora da posse rootless")
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as conexao:
        conexao.settimeout(3)
        conexao.connect(caminho)
        pid, uid, _ = struct.unpack("3i", conexao.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))
    if uid != os.getuid() or os.readlink(f"/proc/{pid}/exe") != "/usr/bin/dockerd":
        raise ValueError("peer não é o dockerd do usuário")
    atual = os.readlink("/proc/self/ns/net")
    validar_rede(atual, os.readlink("/proc/1/ns/net"), os.readlink(f"/proc/{pid}/ns/net"),
                 ip("-d", "link", "show"),
                 ip("-4", "route", "show", "table", "all") + ip("-6", "route", "show", "table", "all"), inicial)
    return [estado.st_dev, estado.st_ino, pid, atual]


if __name__ == "__main__":
    modo, caminho, recibo = sys.argv[1:]
    try:
        observado = observar(caminho, modo == "admitir")
        if modo == "admitir":
            with open(recibo, "x", encoding="utf-8") as saida:
                json.dump(observado, saida)
        else:
            with open(recibo, encoding="utf-8") as entrada:
                if observado != json.load(entrada):
                    raise ValueError("daemon ou namespace mudou")
    except (OSError, ValueError, subprocess.SubprocessError) as erro:
        print(f"agenda: contenção recusada: {erro}", file=sys.stderr)
        sys.exit(77)
