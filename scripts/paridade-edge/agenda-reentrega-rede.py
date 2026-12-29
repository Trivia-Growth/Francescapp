"""Atesta o convidado sem uplink e o peer Unix, sem enviar comandos ao daemon."""
import json
import os
import socket
import stat
import struct
import subprocess
import sys
from pathlib import Path


def validar_rede(vm, virtualizada, machine_id, links, rotas=(), inicial=True):
    if not virtualizada or vm["machineId"] != machine_id or vm["isolamento"] != "hipervisor-sem-nic":
        raise ValueError("VM dedicada não corresponde à atestação")
    if inicial and {link["ifname"] for link in links} != {"lo"}:
        raise ValueError("namespace inicial tem interface além do loopback")
    if any(link["ifname"] != "lo" and link.get("linkinfo", {}).get("info_kind") not in {"bridge", "veth"}
           for link in links):
        raise ValueError("interface externa fora da rede isolada")
    if any(rota.get("dst") == "default" or rota.get("gateway") for rota in rotas):
        raise ValueError("namespace tem rota de saída")


def ip(*args):
    return json.loads(subprocess.check_output(["/usr/sbin/ip", "-j", *args], timeout=5))


def conferir_rede_dedicada(inicial, vm, machine_id):
    virtualizada = subprocess.run(["/usr/bin/systemd-detect-virt", "--vm", "--quiet"], timeout=3).returncode == 0
    validar_rede(vm, virtualizada, machine_id, ip("-d", "link", "show"),
                 ip("-4", "route", "show", "table", "all") + ip("-6", "route", "show", "table", "all"), inicial)
    # Consultar a FIB não transmite pacotes IPv4, IPv6 ou DNS.
    for familia, alvo in (("-4", "192.0.2.1"), ("-6", "2001:db8::1")):
        rota = subprocess.run(["/usr/sbin/ip", familia, "route", "get", alvo], capture_output=True, timeout=3)
        if rota.returncode != 2 or b"Network is unreachable" not in rota.stderr:
            raise ValueError("não foi possível comprovar a recusa de rota externa")


def observar(caminho, inicial, atestacao):
    perfil = atestacao.get("perfil", "reentrega-isolada")
    uid_esperado = os.getuid()
    machine_id = Path("/etc/machine-id").read_text().strip()
    runtime = f"/run/user/{uid_esperado}"
    if perfil == "bootstrap-local":
        if caminho != f"{runtime}/docker.sock" or "vm" in atestacao:
            raise ValueError("bootstrap local exige seu próprio perfil e o socket rootless da bancada")
    elif perfil in {"bootstrap-isolado", "reentrega-isolada"}:
        if caminho != f"{runtime}/agenda-isolada/docker.sock":
            raise ValueError("perfil isolado exige o socket dedicado")
        conferir_rede_dedicada(inicial, atestacao["vm"], machine_id)
    else:
        raise ValueError("perfil desconhecido")
    estado = os.lstat(caminho)
    if not stat.S_ISSOCK(estado.st_mode) or estado.st_uid != os.getuid():
        raise ValueError("socket fora da posse rootless")
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as conexao:
        conexao.settimeout(3)
        conexao.connect(caminho)
        pid, uid, _ = struct.unpack("3i", conexao.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))
    if uid != os.getuid() or os.readlink(f"/proc/{pid}/exe") != "/usr/bin/dockerd":
        raise ValueError("peer não é o dockerd do usuário")
    inicio = Path(f"/proc/{pid}/stat").read_text().rsplit(") ", 1)[1].split()[19]
    return [machine_id, Path("/proc/sys/kernel/random/boot_id").read_text().strip(),
            estado.st_dev, estado.st_ino, pid, inicio]


if __name__ == "__main__":
    modo, caminho, recibo, manifesto = sys.argv[1:]
    try:
        atestacao = json.loads(Path(manifesto).read_bytes())
        observado = observar(caminho, modo == "admitir", atestacao)
        if modo == "admitir":
            with open(recibo, "x", encoding="utf-8") as saida:
                json.dump(observado, saida)
        else:
            with open(recibo, encoding="utf-8") as entrada:
                if observado != json.load(entrada):
                    raise ValueError("daemon ou boot da VM mudou")
    except (OSError, ValueError, KeyError, subprocess.SubprocessError) as erro:
        print(f"agenda: contenção recusada: {erro}", file=sys.stderr)
        sys.exit(77)
