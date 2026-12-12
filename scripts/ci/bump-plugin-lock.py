#!/usr/bin/env python3
"""Atualiza deploy/game-night/versions.lock para o último release de cada plugin.

Para cada linha do lock: lê owner/repo/tag/asset da URL, busca o último release, acha o asset
com o mesmo nome (trocando números por \\d+), baixa, calcula o sha256 e reescreve a linha.
Metamod só aceita tags 2.x (o "latest" oficial é o 1.12, que não serve para CS2).

Uso: bump-plugin-lock.py [caminho do lock] [--dry-run]
Saída: uma linha "nome: velho -> novo" por plugin atualizado. Código 1 se alguma consulta falhar.
"""
import hashlib
import json
import os
import re
import sys
import urllib.request

URL_RE = re.compile(r"^https://github\.com/([^/]+)/([^/]+)/releases/download/([^/]+)/([^/]+)$")


def gh(url):
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "fraghub-plugin-watch"}
    token = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")
    if token:
        headers["Authorization"] = f"Bearer {token}"
    with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=60) as r:
        return json.load(r)


def asset_pattern(name):
    return re.compile("^" + re.sub(r"\d+", r"\\d+", re.escape(name)) + "$")


def latest_release(owner, repo, name):
    if name == "metamod":
        for rel in gh(f"https://api.github.com/repos/{owner}/{repo}/releases"):
            if rel.get("tag_name", "").startswith("2.") and not rel.get("draft"):
                return rel
        raise RuntimeError("nenhum release 2.x do Metamod")
    return gh(f"https://api.github.com/repos/{owner}/{repo}/releases/latest")


def sha256_of(url):
    h = hashlib.sha256()
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "fraghub-plugin-watch"}), timeout=300) as r:
        for chunk in iter(lambda: r.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def main(argv):
    dry = "--dry-run" in argv
    args = [a for a in argv if not a.startswith("--")]
    path = args[0] if args else "deploy/game-night/versions.lock"
    lines = open(path).read().splitlines(keepends=True)
    errors = 0
    for i, line in enumerate(lines):
        parts = line.split()
        if len(parts) != 5 or parts[0].startswith("#"):
            continue
        name, version, _group, sha, url = parts
        m = URL_RE.match(url)
        if not m:
            print(f"::warning::{name}: URL fora do padrão de release do GitHub", file=sys.stderr)
            continue
        owner, repo, tag, asset = m.groups()
        try:
            rel = latest_release(owner, repo, name)
            new_tag = rel["tag_name"]
            if new_tag == tag:
                continue
            pat = asset_pattern(asset)
            assets = [a for a in rel.get("assets", []) if pat.match(a["name"])]
            if len(assets) != 1:
                raise RuntimeError(f"{len(assets)} assets batem com {pat.pattern} em {new_tag}")
            new_url = assets[0]["browser_download_url"]
            new_version = new_tag[1:] if re.match(r"^v\d", new_tag) else new_tag
            new_sha = "0" * 64 if dry else sha256_of(new_url)
        except Exception as e:  # noqa: BLE001 - relatar e seguir com os outros plugins
            print(f"::warning::{name}: {e}", file=sys.stderr)
            errors += 1
            continue
        lines[i] = line.replace(version, new_version, 1).replace(sha, new_sha, 1).replace(url, new_url, 1)
        print(f"{name}: {version} -> {new_version}")
    if not dry:
        open(path, "w").write("".join(lines))
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
