"""Gera 1.500 alunos fictícios e os distribui pelo catálogo existente.

Execução: python scripts/seed_alunos.py
O arquivo de controle torna a operação idempotente para evitar cadastros duplicados.
"""

from __future__ import annotations

import csv
import json
import calendar
import random
import re
import unicodedata
import uuid
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
ALUNOS = DATA / "alunos.json"
MATRICULAS = DATA / "matriculas.json"
CURSOS = DATA / "cursos.csv"
SEQUENCIA = DATA / "sequencia_matricula.json"
MARCADOR = DATA / "alunos_ficticios_seed.json"
TOTAL = 1500
RNG = random.Random(20261128)

NOMES_F = ["Ana", "Beatriz", "Camila", "Carolina", "Daniela", "Eduarda", "Fernanda", "Gabriela", "Helena", "Isabela", "Juliana", "Larissa", "Mariana", "Natália", "Patrícia", "Rafaela", "Sofia", "Vitória", "Aline", "Bruna", "Letícia", "Luana", "Manuela", "Talita", "Yasmin"]
NOMES_M = ["André", "Bruno", "Caio", "Daniel", "Eduardo", "Felipe", "Gabriel", "Gustavo", "Henrique", "Igor", "João", "Lucas", "Mateus", "Murilo", "Pedro", "Rafael", "Thiago", "Vinícius", "Arthur", "Davi", "Enzo", "Leandro", "Marcelo", "Renato", "Samuel"]
SOBRENOMES = ["Almeida", "Alves", "Andrade", "Barbosa", "Barros", "Batista", "Campos", "Cardoso", "Carvalho", "Costa", "Dias", "Fernandes", "Ferreira", "Gomes", "Lima", "Lopes", "Martins", "Mendes", "Moreira", "Nascimento", "Oliveira", "Pereira", "Ribeiro", "Rocha", "Santana", "Santos", "Silva", "Souza", "Teixeira", "Vieira"]
CIDADES = [("Campinas", "SP"), ("São Paulo", "SP"), ("Santos", "SP"), ("Belo Horizonte", "MG"), ("Uberlândia", "MG"), ("Curitiba", "PR"), ("Londrina", "PR"), ("Salvador", "BA"), ("Feira de Santana", "BA"), ("Recife", "PE"), ("Fortaleza", "CE"), ("Goiânia", "GO"), ("Brasília", "DF"), ("Porto Alegre", "RS"), ("Florianópolis", "SC"), ("Manaus", "AM"), ("Belém", "PA"), ("Vitória", "ES"), ("Rio de Janeiro", "RJ"), ("Campo Grande", "MS")]
DOMINIOS = ["email.com", "outlook.com", "gmail.com", "hotmail.com"]


def read_json(path: Path) -> list[dict]:
    if not path.exists():
        return []
    content = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(content, list):
        raise ValueError(f"{path.name} precisa conter uma lista JSON")
    return content


def atomic_json(path: Path, content: object) -> None:
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(content, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temporary.replace(path)


def cpf_com_digitos_validos() -> str:
    base = [RNG.randrange(10) for _ in range(9)]
    if len(set(base)) == 1:
        return cpf_com_digitos_validos()
    primeiro = sum(n * peso for n, peso in zip(base, range(10, 1, -1))) * 10 % 11 % 10
    dez = base + [primeiro]
    segundo = sum(n * peso for n, peso in zip(dez, range(11, 1, -1))) * 10 % 11 % 10
    digits = "".join(map(str, dez + [segundo]))
    return f"{digits[:3]}.{digits[3:6]}.{digits[6:9]}-{digits[9:]}"


def data_nascimento_para_idade(idade: int) -> str:
    hoje = date.today()
    def aniversario(anos: int) -> date:
        ano = hoje.year - anos
        dia = min(hoje.day, calendar.monthrange(ano, hoje.month)[1])
        return date(ano, hoje.month, dia)
    ultimo = aniversario(idade)
    primeiro = aniversario(idade + 1) + timedelta(days=1)
    nascimento = primeiro + timedelta(days=RNG.randint(0, (ultimo - primeiro).days))
    return nascimento.isoformat()


def nome_completo(genero: str) -> str:
    primeiro = RNG.choice(NOMES_F if genero == "Feminino" else NOMES_M)
    return f"{primeiro} {RNG.choice(SOBRENOMES)} {RNG.choice(SOBRENOMES)}"


def email_para(nome: str, numero: int, usados: set[str]) -> str:
    base = unicodedata.normalize("NFKD", nome).encode("ascii", "ignore").decode().lower()
    base = re.sub(r"[^a-z0-9]+", ".", base).strip(".")
    candidato = f"{base}{numero}@{RNG.choice(DOMINIOS)}"
    while candidato in usados:
        candidato = f"{base}{numero}.{RNG.randrange(10, 100)}@{RNG.choice(DOMINIOS)}"
    usados.add(candidato)
    return candidato


def estado_civil(idade: int) -> str:
    if idade <= 24:
        return RNG.choices(["Solteiro(a)", "Casado(a)"], weights=[95, 5])[0]
    return RNG.choices(["Solteiro(a)", "Casado(a)", "Divorciado(a)", "Viúvo(a)"], weights=[48, 40, 10, 2])[0]


def main() -> None:
    DATA.mkdir(parents=True, exist_ok=True)
    if MARCADOR.exists():
        info = json.loads(MARCADOR.read_text(encoding="utf-8"))
        print(f"Seed já aplicado: {info['alunos_criados']} alunos fictícios; nenhum registro foi duplicado.")
        return

    alunos = read_json(ALUNOS)
    matriculas = read_json(MATRICULAS)
    with CURSOS.open("r", encoding="utf-8-sig", newline="") as arquivo:
        cursos = list(csv.DictReader(arquivo, delimiter=";"))
    if not cursos:
        raise ValueError("O catálogo não possui cursos para distribuir as matrículas.")

    existentes_emails = {str(a.get("email", "")).casefold() for a in alunos}
    cpfs_usados = {re.sub(r"\D", "", str(a.get("cpf", ""))) for a in alunos}
    numero_atual = max(
        [int(SEQUENCIA.read_text(encoding="utf-8").strip() or 0) if SEQUENCIA.exists() else 0]
        + [int(re.sub(r"\D", "", str(a.get("numero_matricula", "0"))) or 0) for a in alunos]
    )
    numero_inicial = numero_atual + 1

    novos_alunos = []
    for deslocamento in range(TOTAL):
        numero = numero_inicial + deslocamento
        genero = "Feminino" if deslocamento % 2 == 0 else "Masculino"
        idade = RNG.randint(16, 50)
        nome = nome_completo(genero)
        cpf = cpf_com_digitos_validos()
        while re.sub(r"\D", "", cpf) in cpfs_usados:
            cpf = cpf_com_digitos_validos()
        cpfs_usados.add(re.sub(r"\D", "", cpf))
        cidade, uf = CIDADES[deslocamento % len(CIDADES)]
        mae = nome_completo("Feminino")
        pai = "" if RNG.random() < 0.15 else nome_completo("Masculino")
        novos_alunos.append({
            "id": str(uuid.uuid4()), "numero_matricula": f"{numero:04d}",
            "nome": nome, "email": email_para(nome, numero, existentes_emails),
            "cpf": cpf, "data_nascimento": data_nascimento_para_idade(idade),
            "nome_mae": mae, "nome_pai": pai, "cidade_nascimento": cidade,
            "estado_nascimento": uf, "nacionalidade": "Brasil",
            "estado_civil": estado_civil(idade), "genero": genero,
        })

    novos_por_curso: dict[str, list[dict]] = {c["id"]: [] for c in cursos}
    vagas_ativas = {}
    for curso in cursos:
        ativos = sum(1 for m in matriculas if m.get("curso_id") == curso["id"] and m.get("status") != "cancelada")
        vagas_ativas[curso["id"]] = max(0, int(curso.get("vagas") or 0) - ativos)

    hoje = date.today()
    for index, aluno in enumerate(novos_alunos):
        curso = cursos[index % len(cursos)]
        ativos_restantes = vagas_ativas[curso["id"]]
        status = "ativa" if ativos_restantes > 0 else "cancelada"
        if ativos_restantes > 0:
            vagas_ativas[curso["id"]] -= 1
        dias_atras = RNG.randint(0, 730)
        novos_por_curso[curso["id"]].append({
            "id": str(uuid.uuid4()), "aluno_id": aluno["id"], "curso_id": curso["id"],
            "data_matricula": (hoje - timedelta(days=dias_atras)).isoformat(),
            "status": status, "valor_contratado": f"{float(curso.get('valor') or 0):.2f}",
        })

    novas_matriculas = [m for grupo in novos_por_curso.values() for m in grupo]
    atomic_json(ALUNOS, alunos + novos_alunos)
    atomic_json(MATRICULAS, matriculas + novas_matriculas)
    atomic_json(SEQUENCIA, numero_inicial + TOTAL - 1)
    atomic_json(MARCADOR, {
        "alunos_criados": TOTAL, "matriculas_criadas": len(novas_matriculas),
        "numero_inicial": f"{numero_inicial:04d}",
        "numero_final": f"{numero_inicial + TOTAL - 1:04d}",
        "cursos_atendidos": len(cursos), "gerado_em": hoje.isoformat(),
    })

    print(f"Alunos criados: {len(novos_alunos)} ({numero_inicial:04d} a {numero_inicial + TOTAL - 1:04d}).")
    print(f"Matrículas criadas: {len(novas_matriculas)} distribuídas entre {len(cursos)} cursos.")
    print(f"Matrículas ativas: {sum(m['status'] == 'ativa' for m in novas_matriculas)}; canceladas: {sum(m['status'] == 'cancelada' for m in novas_matriculas)}.")


if __name__ == "__main__":
    main()
