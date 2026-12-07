#!/bin/sh
# Pedido de remarcação que expira sem resposta (decisão de 07/12/2026): varredura, aviso só a
# quem pediu (aparelho e sino) e fila de quem gere o caso. Banco efêmero com as migrations reais.
set -eu
scripts=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
exec "$scripts/testar-acessos-gerenciados-local.sh" "$scripts/../supabase/tests/remarcacao_sem_resposta_local.sql"
