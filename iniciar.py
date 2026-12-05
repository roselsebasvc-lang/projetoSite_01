"""Inicializador do InovaTech: prepara o ambiente e inicia o servidor local."""
from __future__ import annotations

import os
import socket
import subprocess
import sys
import venv
from pathlib import Path

ROOT = Path(__file__).resolve().parent
VENV_DIR = ROOT / ".venv"
VENV_PYTHON = VENV_DIR / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
REQUIREMENTS = ROOT / "requirements.txt"
PACKAGES_DIR = ROOT / "packages"


def executar(comando: list[str], *, descricao: str) -> None:
    print(f"\n{descricao}", flush=True)
    resultado = subprocess.run(comando, cwd=ROOT)
    if resultado.returncode != 0:
        raise RuntimeError(f"A etapa falhou (código {resultado.returncode}): {' '.join(comando)}")


def endereco_rede() -> str | None:
    """Descobre o IP da interface de rede usada para alcançar outras máquinas."""
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        # connect UDP apenas seleciona a interface local; não envia pacote.
        sock.connect(("192.0.2.1", 80))
        ip = sock.getsockname()[0]
        return ip if not ip.startswith("127.") else None
    except OSError:
        return None
    finally:
        sock.close()


def preparar_ambiente() -> None:
    if sys.version_info < (3, 10):
        raise RuntimeError(
            f"Python 3.10 ou superior é necessário. Versão encontrada: {sys.version.split()[0]}."
        )

    if not VENV_PYTHON.exists():
        executar([sys.executable, "-m", "venv", str(VENV_DIR)], descricao="[1/3] Criando ambiente virtual...")

    tem_flask = subprocess.run(
        [str(VENV_PYTHON), "-c", "import flask"],
        cwd=ROOT,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    ).returncode == 0

    if tem_flask:
        print("\n[2/3] Flask já está instalado. Nenhuma reinstalação necessária.", flush=True)
        return

    print("\n[2/3] Instalando as dependências do sistema...", flush=True)
    env = os.environ.copy()
    env["PIP_DISABLE_PIP_VERSION_CHECK"] = "1"
    env["PYTHONUNBUFFERED"] = "1"

    # Se houver wheels fornecidos junto ao projeto, prioriza a instalação offline.
    wheels = list(PACKAGES_DIR.glob("*.whl")) if PACKAGES_DIR.exists() else []
    if wheels:
        comando = [str(VENV_PYTHON), "-m", "pip", "install", "--no-index", "--find-links", str(PACKAGES_DIR), "-r", str(REQUIREMENTS)]
    else:
        comando = [str(VENV_PYTHON), "-m", "pip", "install", "--retries", "2", "--timeout", "20", "-r", str(REQUIREMENTS)]

    resultado = subprocess.run(comando, cwd=ROOT, env=env)
    if resultado.returncode != 0 and wheels:
        print("\nA instalação offline não encontrou todas as dependências. Tentando PyPI...", flush=True)
        comando_online = [str(VENV_PYTHON), "-m", "pip", "install", "--retries", "2", "--timeout", "20", "-r", str(REQUIREMENTS)]
        resultado = subprocess.run(comando_online, cwd=ROOT, env=env)
    if resultado.returncode != 0:
        raise RuntimeError(
            "Não foi possível instalar o Flask. Verifique a conexão com a internet, "
            "proxy/firewall e tente novamente. Se o computador estiver sem internet, "
            "coloque os arquivos .whl do Flask e de suas dependências na pasta 'packages' "
            "e execute este inicializador novamente."
        )

    # Confirma que a dependência realmente pode ser importada antes de iniciar.
    executar([str(VENV_PYTHON), "-c", "import flask; print('Flask', flask.__version__ if hasattr(flask, '__version__') else 'instalado')"], descricao="Validando instalação do Flask...")


def main() -> int:
    os.chdir(ROOT)
    print("=" * 58)
    print(" INOVATECH — SISTEMA DE GESTÃO EDUCACIONAL")
    print("=" * 58)
    preparar_ambiente()

    ip = endereco_rede()
    print("\n[3/3] Iniciando servidor...", flush=True)
    print("Neste computador: http://127.0.0.1:5000")
    if ip:
        print(f"Na mesma rede Wi-Fi (celular/tablet): http://{ip}:5000")
    print("Mantenha esta janela aberta enquanto utilizar o sistema.")
    print("Para encerrar, pressione Ctrl+C.\n")

    try:
        return subprocess.call([str(VENV_PYTHON), "app.py"], cwd=ROOT)
    except KeyboardInterrupt:
        print("\nServidor encerrado.")
        return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (RuntimeError, OSError) as exc:
        print(f"\nERRO: {exc}", file=sys.stderr)
        print("\nConsulte LEIA-ME-INSTALACAO.txt para obter ajuda.", file=sys.stderr)
        input("Pressione Enter para fechar...")
        raise SystemExit(1)
