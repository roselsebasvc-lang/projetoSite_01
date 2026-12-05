from datetime import date
from decimal import Decimal, InvalidOperation
import re
from flask import Flask, jsonify, render_template, request

from storage import (
    alunos_listar, aluno_buscar, aluno_salvar, aluno_excluir,
    cursos_listar, curso_buscar, curso_salvar, curso_excluir,
    matriculas_listar, matricula_buscar, matricula_salvar, matricula_excluir,
    matriculas_do_curso, matriculas_do_aluno, proximo_numero_matricula, StorageError,
)

app = Flask(__name__)
TURNOS = {
    "manha": {"nome": "Manhã", "horario": "08:00 às 11:30"},
    "tarde": {"nome": "Tarde", "horario": "13:30 às 17:00"},
    "noite": {"nome": "Noite", "horario": "19:00 às 22:00"},
}
STATUS_ALUNO = {"ativo", "concluido", "desistente", "cancelado"}
STATUS_PARA_MATRICULA = {"ativo": "ativa", "concluido": "concluída", "desistente": "desistente", "cancelado": "cancelada"}
STATUS_DA_MATRICULA = {valor: chave for chave, valor in STATUS_PARA_MATRICULA.items()}


class ValidationError(Exception):
    pass


def payload():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ValidationError("Envie os dados em formato JSON.")
    return data


def texto(data, campo, rotulo, limite=200):
    valor = data.get(campo)
    if not isinstance(valor, str) or not valor.strip():
        raise ValidationError(f"{rotulo} é obrigatório.")
    valor = valor.strip()
    if len(valor) > limite:
        raise ValidationError(f"{rotulo} deve ter no máximo {limite} caracteres.")
    return valor


def inteiro_positivo(data, campo, rotulo):
    try:
        valor = int(data.get(campo))
    except (TypeError, ValueError):
        raise ValidationError(f"{rotulo} deve ser um número inteiro.")
    if valor <= 0:
        raise ValidationError(f"{rotulo} deve ser maior que zero.")
    return valor


def valor_monetario(valor, rotulo="Valor do curso"):
    try:
        quantia = Decimal(str(valor).strip().replace(",", "."))
        if not quantia.is_finite() or quantia <= 0 or quantia != quantia.quantize(Decimal("0.01")):
            raise InvalidOperation
    except (InvalidOperation, ValueError, AttributeError):
        raise ValidationError(f"{rotulo} deve ser um valor maior que zero com até duas casas decimais.")
    return f"{quantia:.2f}"


def validar_aluno(data):
    nome = texto(data, "nome", "Nome")
    if len(nome.split()) < 2:
        raise ValidationError("Informe o nome completo, sem abreviações.")
    email = texto(data, "email", "E-mail", 254).lower()
    cpf = texto(data, "cpf", "CPF", 20)
    if not re.fullmatch(r"(?:[0-9]{11}|[0-9]{3}\.[0-9]{3}\.[0-9]{3}-[0-9]{2})", cpf):
        raise ValidationError("CPF inválido. Informe os 11 dígitos de um CPF válido.")
    digitos_cpf = re.sub(r"\D", "", cpf)
    if len(digitos_cpf) != 11 or len(set(digitos_cpf)) == 1:
        raise ValidationError("CPF inválido. Informe os 11 dígitos de um CPF válido.")
    numeros = [int(d) for d in digitos_cpf]
    primeiro = (sum(numeros[i] * (10 - i) for i in range(9)) * 10) % 11 % 10
    segundo = (sum(numeros[i] * (11 - i) for i in range(10)) * 10) % 11 % 10
    if numeros[9] != primeiro or numeros[10] != segundo:
        raise ValidationError("CPF inválido. Informe os 11 dígitos de um CPF válido.")
    cpf = f"{digitos_cpf[:3]}.{digitos_cpf[3:6]}.{digitos_cpf[6:9]}-{digitos_cpf[9:]}"
    nascimento = texto(data, "data_nascimento", "Data de nascimento", 10)
    if "@" not in email or "." not in email.rsplit("@", 1)[-1]:
        raise ValidationError("Informe um e-mail válido.")
    try:
        data_nascimento = date.fromisoformat(nascimento)
    except ValueError:
        raise ValidationError("Data de nascimento inválida.")
    if data_nascimento > date.today():
        raise ValidationError("A data de nascimento não pode estar no futuro.")
    idade = date.today().year - data_nascimento.year - (
        (date.today().month, date.today().day) < (data_nascimento.month, data_nascimento.day)
    )
    if idade < 16:
        raise ValidationError("O aluno deve ter 16 anos completos ou mais para realizar o cadastro.")
    mae = texto(data, "nome_mae", "Nome completo da mãe")
    pai = data.get("nome_pai", "")
    if not isinstance(pai, str):
        raise ValidationError("Nome completo do pai inválido.")
    pai = pai.strip()
    if len(pai) > 200:
        raise ValidationError("Nome completo do pai deve ter no máximo 200 caracteres.")
    cidade = texto(data, "cidade_nascimento", "Cidade de nascimento")
    estado = texto(data, "estado_nascimento", "Estado (UF)", 2).upper()
    if len(estado) != 2 or not estado.isalpha():
        raise ValidationError("Informe a sigla do Estado com duas letras.")
    nacionalidade = texto(data, "nacionalidade", "País de nascimento (Nacionalidade)")
    estado_civil = texto(data, "estado_civil", "Estado civil", 30)
    genero = texto(data, "genero", "Gênero", 40)
    status_matricula = str(data.get("status_matricula") or "ativo").strip().lower()
    if status_matricula not in STATUS_ALUNO:
        raise ValidationError("Selecione um status de matrícula válido.")
    if estado_civil not in {"Solteiro(a)", "Casado(a)", "Divorciado(a)", "Viúvo(a)"}:
        raise ValidationError("Selecione uma opção válida de estado civil.")
    if genero not in {"Feminino", "Masculino", "Outro", "Prefiro não informar"}:
        raise ValidationError("Selecione uma opção válida de gênero.")
    return {
        "nome": nome, "email": email, "cpf": cpf, "data_nascimento": nascimento,
        "nome_mae": mae, "nome_pai": pai, "cidade_nascimento": cidade,
        "estado_nascimento": estado, "nacionalidade": nacionalidade,
        "estado_civil": estado_civil, "genero": genero,
        "status_matricula": status_matricula,
    }


def validar_curso(data):
    turnos = data.get("turnos")
    if not isinstance(turnos, list):
        turnos = [turnos] if isinstance(turnos, str) else []
    turnos = list(dict.fromkeys(str(turno) for turno in turnos if turno))
    if not turnos or any(turno not in TURNOS for turno in turnos):
        raise ValidationError("Selecione pelo menos um turno válido para o curso.")
    vagas_por_turno = inteiro_positivo(data, "vagas_por_turno", "Vagas por turno")
    return {
        "titulo": texto(data, "titulo", "Título", 200),
        "carga_horaria": inteiro_positivo(data, "carga_horaria", "Carga horária"),
        "turnos": turnos, "vagas_por_turno": str(vagas_por_turno),
        "vagas": str(vagas_por_turno * len(turnos)),
        "valor": valor_monetario(data.get("valor")),
    }


def validar_matricula(data, matricula_id=None):
    aluno_id = texto(data, "aluno_id", "Aluno", 64)
    curso_id = texto(data, "curso_id", "Curso", 64)
    status = texto(data, "status", "Status", 30).lower()
    if not aluno_buscar(aluno_id):
        raise ValidationError("O aluno selecionado não existe.")
    curso = curso_buscar(curso_id)
    if not curso:
        raise ValidationError("O curso selecionado não existe.")
    matricula_atual = matricula_buscar(matricula_id) if matricula_id else None
    turno = texto(data, "turno", "Turno", 20).lower()
    if turno not in TURNOS or turno not in curso.get("turnos", []):
        raise ValidationError("Selecione um turno disponível para o curso.")
    if matricula_atual and matricula_atual.get("curso_id") == curso_id and matricula_atual.get("valor_contratado"):
        valor_contratado = matricula_atual["valor_contratado"]
    else:
        valor_contratado = valor_monetario(curso.get("valor"), "O curso selecionado ainda não tem valor configurado")
    permitidos = {"ativa", "concluída", "desistente", "cancelada"}
    if status not in permitidos:
        raise ValidationError("Selecione um status de matrícula válido.")
    for outra in matriculas_listar():
        if outra["id"] != matricula_id and outra["aluno_id"] == aluno_id and outra["curso_id"] == curso_id:
            raise ValidationError("Este aluno já está matriculado neste curso.")
    ocupadas_no_turno = [m for m in matriculas_do_curso(curso_id)
                         if m["id"] != matricula_id and m.get("turno") == turno and m["status"] == "ativa"]
    if status == "ativa" and len(ocupadas_no_turno) >= int(curso.get("vagas_por_turno", 40)):
        raise ValidationError("Este turno já atingiu o limite de vagas do curso.")
    data_matricula = data.get("data_matricula") or date.today().isoformat()
    if not isinstance(data_matricula, str):
        raise ValidationError("Data da matrícula inválida.")
    try:
        date.fromisoformat(data_matricula)
    except ValueError:
        raise ValidationError("Data da matrícula inválida.")
    return {"aluno_id": aluno_id, "curso_id": curso_id, "turno": turno,
            "data_matricula": data_matricula, "status": status,
            "valor_contratado": valor_contratado}


def sincronizar_status_aluno(matricula):
    aluno = aluno_buscar(matricula.get("aluno_id"))
    if not aluno:
        return
    dados = {k: v for k, v in aluno.items() if k != "id"}
    dados["status_matricula"] = STATUS_DA_MATRICULA.get(matricula.get("status"), "cancelado")
    dados["turno"] = matricula.get("turno", "")
    aluno_salvar(dados, aluno["id"])


def sincronizar_matricula_do_aluno(aluno):
    matriculas = sorted(matriculas_do_aluno(aluno["id"]), key=lambda m: m.get("data_matricula", ""), reverse=True)
    if not matriculas:
        return
    matricula = matriculas[0]
    matricula["status"] = STATUS_PARA_MATRICULA[aluno["status_matricula"]]
    matricula["turno"] = aluno.get("turno") or matricula.get("turno", "noite")
    matricula_salvar(matricula, matricula["id"])


@app.errorhandler(ValidationError)
def erro_validacao(exc):
    return jsonify(error=str(exc)), 400


@app.errorhandler(StorageError)
def erro_armazenamento(exc):
    app.logger.exception("Falha ao acessar os arquivos de dados")
    return jsonify(error="Não foi possível salvar os dados. Verifique os arquivos de armazenamento."), 500


@app.get("/")
def inicio():
    return render_template("index.html")


@app.get("/api/alunos")
def api_alunos_listar():
    return jsonify(alunos_listar())


@app.get("/api/alunos/proximo-numero")
def api_proximo_numero_matricula():
    return jsonify(numero_matricula=proximo_numero_matricula())


@app.get("/api/alunos/<aluno_id>")
def api_aluno_detalhes(aluno_id):
    aluno = aluno_buscar(aluno_id)
    if not aluno:
        return jsonify(error="Aluno não encontrado."), 404
    return jsonify(aluno)


@app.post("/api/alunos")
def api_alunos_criar():
    dados = validar_aluno(payload())
    dados["turno"] = ""
    return jsonify(aluno_salvar(dados)), 201


@app.put("/api/alunos/<aluno_id>")
def api_alunos_atualizar(aluno_id):
    if not aluno_buscar(aluno_id):
        return jsonify(error="Aluno não encontrado."), 404
    aluno = aluno_salvar(validar_aluno(payload()), aluno_id)
    sincronizar_matricula_do_aluno(aluno)
    return jsonify(aluno)


@app.delete("/api/alunos/<aluno_id>")
def api_alunos_excluir(aluno_id):
    if not aluno_buscar(aluno_id):
        return jsonify(error="Aluno não encontrado."), 404
    aluno_excluir(aluno_id)  # Remove também suas matrículas relacionadas.
    return "", 204


@app.get("/api/cursos")
def api_cursos_listar():
    cursos = cursos_listar()
    matriculas = matriculas_listar()
    for curso in cursos:
        curso["ocupacao_por_turno"] = {
            turno: {
                "ocupadas": sum(1 for m in matriculas if m.get("curso_id") == curso["id"] and m.get("turno") == turno and m.get("status") == "ativa"),
                "disponiveis": max(0, int(curso.get("vagas_por_turno", 40)) - sum(1 for m in matriculas if m.get("curso_id") == curso["id"] and m.get("turno") == turno and m.get("status") == "ativa")),
            } for turno in curso.get("turnos", [])
        }
    return jsonify(cursos)


@app.post("/api/cursos")
def api_cursos_criar():
    return jsonify(curso_salvar(validar_curso(payload()))), 201


@app.put("/api/cursos/<curso_id>")
def api_cursos_atualizar(curso_id):
    if not curso_buscar(curso_id):
        return jsonify(error="Curso não encontrado."), 404
    dados = validar_curso(payload())
    matriculas = matriculas_do_curso(curso_id)
    for turno in dados["turnos"]:
        ocupadas = sum(1 for m in matriculas if m.get("turno") == turno and m.get("status") == "ativa")
        if ocupadas > int(dados["vagas_por_turno"]):
            raise ValidationError(f"As vagas do turno {TURNOS[turno]['nome']} não podem ficar abaixo das {ocupadas} matrículas ativas.")
    removidos = set(curso_buscar(curso_id).get("turnos", [])) - set(dados["turnos"])
    if any(m.get("turno") in removidos and m.get("status") == "ativa" for m in matriculas):
        raise ValidationError("Não é possível remover um turno que possui matrículas ativas.")
    return jsonify(curso_salvar(dados, curso_id))


@app.delete("/api/cursos/<curso_id>")
def api_cursos_excluir(curso_id):
    if not curso_buscar(curso_id):
        return jsonify(error="Curso não encontrado."), 404
    curso_excluir(curso_id)  # Remove também suas matrículas relacionadas.
    return "", 204


@app.get("/api/matriculas")
def api_matriculas_listar():
    alunos = {a["id"]: a for a in alunos_listar()}
    cursos = {c["id"]: c for c in cursos_listar()}
    resultado = []
    for m in matriculas_listar():
        aluno, curso = alunos.get(m["aluno_id"]), cursos.get(m["curso_id"])
        resultado.append({**m,
                          "aluno_nome": aluno["nome"] if aluno else "Aluno removido",
                          "aluno_numero_matricula": aluno.get("numero_matricula", "") if aluno else "",
                          "aluno_status_matricula": aluno.get("status_matricula", "") if aluno else "",
                          "curso_titulo": curso["titulo"] if curso else "Curso removido",
                          "curso_carga_horaria": curso["carga_horaria"] if curso else "",
                          "turno_nome": TURNOS.get(m.get("turno"), {}).get("nome", ""),
                          "turno_horario": TURNOS.get(m.get("turno"), {}).get("horario", ""),
                          "valor_contratado": m.get("valor_contratado", "")})
    return jsonify(resultado)


@app.post("/api/matriculas")
def api_matriculas_criar():
    matricula = matricula_salvar(validar_matricula(payload()))
    sincronizar_status_aluno(matricula)
    return jsonify(matricula), 201


@app.put("/api/matriculas/<matricula_id>")
def api_matriculas_atualizar(matricula_id):
    if not matricula_buscar(matricula_id):
        return jsonify(error="Matrícula não encontrada."), 404
    matricula = matricula_salvar(validar_matricula(payload(), matricula_id), matricula_id)
    sincronizar_status_aluno(matricula)
    return jsonify(matricula)


@app.delete("/api/matriculas/<matricula_id>")
def api_matriculas_excluir(matricula_id):
    matricula = matricula_buscar(matricula_id)
    if not matricula:
        return jsonify(error="Matrícula não encontrada."), 404
    matricula_excluir(matricula_id)
    aluno = aluno_buscar(matricula.get("aluno_id"))
    restantes = sorted(matriculas_do_aluno(matricula.get("aluno_id")), key=lambda m: m.get("data_matricula", ""), reverse=True)
    if aluno:
        dados = {k: v for k, v in aluno.items() if k != "id"}
        dados["status_matricula"] = STATUS_DA_MATRICULA.get(restantes[0].get("status"), "cancelado") if restantes else "cancelado"
        dados["turno"] = restantes[0].get("turno", "") if restantes else ""
        aluno_salvar(dados, aluno["id"])
    return "", 204


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=False)
