#!/usr/bin/env bash
# Cria, uma vez, a VM da noite de jogo na Oracle Cloud. Cobra dinheiro: leia o README antes.
#
# Cria: VCN 10.20.0.0/16, internet gateway, rota padrão, Security List (SSH só do seu IP,
# UDP 27015 aberto), subnet pública e a instância VM.Standard.E4.Flex com Ubuntu 24.04 x86,
# boot volume de 100 GB e o cloud-init.yaml desta pasta. No fim grava o OCID em oci.env
# (ignorado pelo git), que o oci-up.sh e o oci-down.sh usam.
#
# Variáveis:
#   FRAGHUB_OCI_COMPARTMENT_ID  obrigatória: OCID do compartment (pode ser o tenancy)
#   FRAGHUB_SSH_PUBKEY          padrão ~/.ssh/id_ed25519.pub
#   FRAGHUB_ADMIN_CIDR          padrão: seu IP atual /32 (para o SSH)
#   FRAGHUB_OCPUS / FRAGHUB_MEMORY_GB   padrão 2 / 8 (suba para 4 OCPU se tiver lag)
#   OCI_CLI_PROFILE / OCI_CLI_REGION    perfil e região do oci CLI (região: sa-saopaulo-1)
#
# Uso: FRAGHUB_OCI_COMPARTMENT_ID=ocid1.tenancy... OCI_CLI_REGION=sa-saopaulo-1 ./oci-create.sh
set -euo pipefail
cd "$(dirname "$0")"

comp="${FRAGHUB_OCI_COMPARTMENT_ID:?defina FRAGHUB_OCI_COMPARTMENT_ID}"
pubkey="${FRAGHUB_SSH_PUBKEY:-${HOME}/.ssh/id_ed25519.pub}"
ocpus="${FRAGHUB_OCPUS:-2}"
mem="${FRAGHUB_MEMORY_GB:-8}"
shape=VM.Standard.E4.Flex
name=fraghub-game-night

[[ -f "${pubkey}" ]] || { echo "Chave pública não encontrada: ${pubkey}" >&2; exit 1; }
if [[ -f oci.env ]] && grep -q '^FRAGHUB_OCI_INSTANCE_ID=' oci.env; then
  echo "oci.env já tem uma instância. Para criar outra, apague a linha FRAGHUB_OCI_INSTANCE_ID antes." >&2
  exit 1
fi
admin_cidr="${FRAGHUB_ADMIN_CIDR:-$(curl -fsS https://ifconfig.me)/32}"

echo "Região: ${OCI_CLI_REGION:-perfil padrão do oci CLI} | shape ${shape} ${ocpus} OCPU / ${mem} GB | SSH de ${admin_cidr}"
read -rp "Isso cria recursos pagos na Oracle. Continuar? [s/N] " ok
[[ "${ok}" == s || "${ok}" == S ]] || exit 1

q() { oci "$@" --query 'data.id' --raw-output; }

echo "VCN..."
vcn="$(q network vcn create --compartment-id "${comp}" --cidr-blocks '["10.20.0.0/16"]' \
  --display-name "${name}-vcn" --dns-label fraghub --wait-for-state AVAILABLE)"

echo "Internet gateway e rota..."
igw="$(q network internet-gateway create --compartment-id "${comp}" --vcn-id "${vcn}" \
  --is-enabled true --display-name "${name}-igw" --wait-for-state AVAILABLE)"
rt="$(oci network vcn get --vcn-id "${vcn}" --query 'data."default-route-table-id"' --raw-output)"
oci network route-table update --rt-id "${rt}" --force \
  --route-rules "[{\"destination\":\"0.0.0.0/0\",\"destinationType\":\"CIDR_BLOCK\",\"networkEntityId\":\"${igw}\"}]" >/dev/null

echo "Security List (SSH do seu IP, UDP 27015 aberto)..."
ingress="[
  {\"source\":\"${admin_cidr}\",\"protocol\":\"6\",\"isStateless\":false,
   \"tcpOptions\":{\"destinationPortRange\":{\"min\":22,\"max\":22}}},
  {\"source\":\"0.0.0.0/0\",\"protocol\":\"17\",\"isStateless\":false,
   \"udpOptions\":{\"destinationPortRange\":{\"min\":27015,\"max\":27015}}},
  {\"source\":\"0.0.0.0/0\",\"protocol\":\"1\",\"isStateless\":false,
   \"icmpOptions\":{\"type\":3,\"code\":4}}
]"
sl="$(q network security-list create --compartment-id "${comp}" --vcn-id "${vcn}" \
  --display-name "${name}-sl" --ingress-security-rules "${ingress}" \
  --egress-security-rules '[{"destination":"0.0.0.0/0","protocol":"all","isStateless":false}]' \
  --wait-for-state AVAILABLE)"

echo "Subnet pública..."
subnet="$(q network subnet create --compartment-id "${comp}" --vcn-id "${vcn}" \
  --cidr-block 10.20.1.0/24 --security-list-ids "[\"${sl}\"]" --route-table-id "${rt}" \
  --display-name "${name}-subnet" --dns-label game --wait-for-state AVAILABLE)"

ad="$(oci iam availability-domain list --compartment-id "${comp}" --query 'data[0].name' --raw-output)"
image="$(oci compute image list --compartment-id "${comp}" --operating-system "Canonical Ubuntu" \
  --operating-system-version "24.04" --shape "${shape}" --sort-by TIMECREATED --sort-order DESC \
  --query 'data[0].id' --raw-output)"
[[ -n "${image}" && "${image}" != null ]] || { echo "Imagem Ubuntu 24.04 não encontrada para ${shape}." >&2; exit 1; }

echo "Instância (alguns minutos)..."
instance="$(q compute instance launch --compartment-id "${comp}" --availability-domain "${ad}" \
  --shape "${shape}" --shape-config "{\"ocpus\":${ocpus},\"memoryInGBs\":${mem}}" \
  --image-id "${image}" --subnet-id "${subnet}" --assign-public-ip true \
  --boot-volume-size-in-gbs 100 --display-name "${name}" --hostname-label fraghub \
  --ssh-authorized-keys-file "${pubkey}" --user-data-file cloud-init.yaml \
  --wait-for-state RUNNING)"

umask 077
printf 'FRAGHUB_OCI_INSTANCE_ID=%s\n' "${instance}" >>oci.env
ip="$(oci compute instance list-vnics --instance-id "${instance}" --query 'data[0]."public-ip"' --raw-output)"

echo
echo "Criada: ${instance} (gravado em oci.env)"
echo "IP público: ${ip}"
echo "O cloud-init leva ~5 min. Depois: ssh -t ubuntu@${ip} /opt/FragHub/deploy/game-night/gerar-env.sh"
echo "Continue pelo README (passo 'Primeira subida')."
