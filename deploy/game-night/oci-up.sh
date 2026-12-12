#!/usr/bin/env bash
# Liga a VM da noite de jogo e mostra o IP público. Não cria nada.
# Precisa do oci CLI configurado (oci setup config) e do OCID da instância em
# FRAGHUB_OCI_INSTANCE_ID (env ou arquivo oci.env nesta pasta, que o oci-create.sh grava).
set -euo pipefail
cd "$(dirname "$0")"
# shellcheck source=/dev/null
[[ -f oci.env ]] && source oci.env
: "${FRAGHUB_OCI_INSTANCE_ID:?defina FRAGHUB_OCI_INSTANCE_ID (OCID da instância) no env ou em oci.env}"

state="$(oci compute instance get --instance-id "${FRAGHUB_OCI_INSTANCE_ID}" --query 'data."lifecycle-state"' --raw-output)"
if [[ "${state}" != RUNNING ]]; then
  echo "Ligando a VM (estado atual: ${state})..."
  oci compute instance action --instance-id "${FRAGHUB_OCI_INSTANCE_ID}" --action START \
    --wait-for-state RUNNING >/dev/null
fi

ip="$(oci compute instance list-vnics --instance-id "${FRAGHUB_OCI_INSTANCE_ID}" \
  --query 'data[0]."public-ip"' --raw-output)"
echo "VM ligada. IP público: ${ip}"
echo "O container sobe sozinho e atualiza o jogo (alguns minutos se teve update)."
echo "Ver o log:   ssh ubuntu@${ip} docker logs -f fraghub-cs2"
echo "No console do CS2:   connect ${ip}:27015; password <senha do .env>"
