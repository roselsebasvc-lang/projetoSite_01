"""Migra o catálogo e redistribui os alunos, cursos, turnos e status uma vez."""

from __future__ import annotations

import csv
import json
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
ALUNOS = DATA / "alunos.json"
MATRICULAS = DATA / "matriculas.json"
CURSOS = DATA / "cursos.csv"
MARCADOR = DATA / "turnos_status_migracao.json"
TURNOS = ["manha", "tarde", "noite"]
STATUS = [("ativa", "ativo", 976), ("concluída", "concluido", 300), ("desistente", "desistente", 150), ("cancelada", "cancelado", 75)]
RNG = random.Random(20261129)


def ler_lista(path: Path) -> list[dict]:
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, list):
        raise ValueError(f"{path.name} precisa ser uma lista JSON")
    return data


def gravar_json(path: Path, value: object) -> None:
    temp = path.with_suffix(path.suffix + ".tmp")
    temp.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temp.replace(path)


def main() -> None:
    if MARCADOR.exists():
        print("Migração já aplicada; nenhum registro foi alterado.")
        return

    alunos = sorted(ler_lista(ALUNOS), key=lambda a: int(a.get("numero_matricula", "0")))
    matriculas = ler_lista(MATRICULAS)
    with CURSOS.open("r", encoding="utf-8-sig", newline="") as source:
        cursos = list(csv.DictReader(source, delimiter=";"))
    if len(alunos) != 1501 or len(cursos) != 15 or len(matriculas) != len(alunos):
        raise ValueError("Esperava encontrar 1.501 alunos, 15 cursos e uma matrícula para cada aluno.")
    por_aluno = {}
    for matricula in matriculas:
        por_aluno.setdefault(matricula["aluno_id"], []).append(matricula)
    if any(len(por_aluno.get(aluno["id"], [])) != 1 for aluno in alunos):
        raise ValueError("Cada aluno precisa ter exatamente uma matrícula antes da redistribuição.")

    alunos_sorteados = alunos.copy()
    RNG.shuffle(alunos_sorteados)
    status_por_aluno = {}
    curso_por_aluno = {}
    turno_por_aluno = {}
    curso_alunos = {curso["id"]: [] for curso in cursos}
    for indice, aluno in enumerate(alunos):
        curso = cursos[indice % len(cursos)]
        curso_por_aluno[aluno["id"]] = curso
        curso_alunos[curso["id"]].append(aluno)

    todos_status = [(enrollment, student) for enrollment, student, quantidade in STATUS for _ in range(quantidade)]
    RNG.shuffle(todos_status)
    for aluno, (_, status_aluno) in zip(alunos_sorteados, todos_status):
        status_por_aluno[aluno["id"]] = status_aluno

    for curso in cursos:
        grupo = curso_alunos[curso["id"]]
        n_manha = 30
        n_tarde = 31 if len(grupo) == 101 else 30
        for local, aluno in enumerate(grupo):
            turno = "manha" if local < n_manha else "tarde" if local < n_manha + n_tarde else "noite"
            turno_por_aluno[aluno["id"]] = turno
        curso["vagas_por_turno"] = "40"
        curso["vagas"] = str(40 * len(TURNOS))
        curso["turnos"] = json.dumps(TURNOS, ensure_ascii=False)

    status_matricula_por_aluno = {student: enrollment for enrollment, student, _ in STATUS}
    for aluno in alunos:
        aluno_id = aluno["id"]
        curso = curso_por_aluno[aluno_id]
        turno = turno_por_aluno[aluno_id]
        enrollment_status = status_matricula_por_aluno[status_por_aluno[aluno_id]]
        aluno["status_matricula"] = status_por_aluno[aluno_id]
        aluno["turno"] = turno
        matricula = por_aluno[aluno_id][0]
        matricula["curso_id"] = curso["id"]
        matricula["turno"] = turno
        matricula["status"] = enrollment_status
        matricula["valor_contratado"] = f"{float(curso.get('valor') or 0):.2f}"

    with CURSOS.open("w", encoding="utf-8-sig", newline="") as target:
        writer = csv.DictWriter(target, fieldnames=["id", "titulo", "carga_horaria", "vagas", "valor", "vagas_por_turno", "turnos"], delimiter=";", lineterminator="\n")
        writer.writeheader()
        writer.writerows(cursos)
    gravar_json(ALUNOS, alunos)
    gravar_json(MATRICULAS, matriculas)
    gravar_json(MARCADOR, {"alunos": len(alunos), "cursos": len(cursos), "turnos": TURNOS, "vagas_por_turno": 40, "status": {aluno: quantidade for _, aluno, quantidade in STATUS}})

    turnos_totais = {turno: sum(a["turno"] == turno for a in alunos) for turno in TURNOS}
    status_totais = {status: sum(a["status_matricula"] == status for a in alunos) for _, status, _ in STATUS}
    print(f"Alunos redistribuídos: {len(alunos)}; turnos: {turnos_totais}; status: {status_totais}.")
    print("Cada curso recebeu 100 ou 101 alunos; capacidade definida em 40 vagas por turno (120 por curso).")


if __name__ == "__main__":
    main()
