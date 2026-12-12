#!/usr/bin/env bash
# Desliga a VM da noite de jogo (SOFTSTOP: o CS2 recebe SIGTERM e o Docker para os containers).
# Com a VM parada, a Oracle não cobra CPU nem memória; o disco continua sendo cobrado.
set -euo pipefail
cd "$(dirname "$0")"
# shellcheck source=/dev/null
[[ -f oci.env ]] && source oci.env
: "${FRAGHUB_OCI_INSTANCE_ID:?defina FRAGHUB_OCI_INSTANCE_ID (OCID da instância) no env ou em oci.env}"

echo "Desligando a VM..."
oci compute instance action --instance-id "${FRAGHUB_OCI_INSTANCE_ID}" --action SOFTSTOP \
  --wait-for-state STOPPED >/dev/null
echo "VM parada."
