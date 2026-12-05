import csv
import json
import os
import tempfile
import threading
import uuid
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent / "data"
ALUNOS_FILE = DATA_DIR / "alunos.json"
CURSOS_FILE = DATA_DIR / "cursos.csv"
MATRICULAS_FILE = DATA_DIR / "matriculas.json"
SEQUENCIA_MATRICULA_FILE = DATA_DIR / "sequencia_matricula.json"
CSV_FIELDS = ["id", "titulo", "carga_horaria", "vagas", "valor", "vagas_por_turno", "turnos"]
TURNOS_PADRAO = ["manha", "tarde", "noite"]
SEED_MARKER = DATA_DIR / "catalogo_cursos_inicializado.json"
CURSOS_EXTRA_MARKER = DATA_DIR / "catalogo_cursos_15_migrado.json"
CURSOS_INICIAIS = [
    {"titulo": "Atendimento ao Cliente", "carga_horaria": "20", "vagas": "30", "valor": "149.90"},
    {"titulo": "Excel Avançado", "carga_horaria": "30", "vagas": "25", "valor": "249.90"},
    {"titulo": "Informática Básica", "carga_horaria": "40", "vagas": "30", "valor": "299.90"},
    {"titulo": "Auxiliar Administrativo", "carga_horaria": "80", "vagas": "25", "valor": "499.90"},
]
CURSOS_NOVOS = [
    {"titulo": "Assistente de Recursos Humanos (RH)", "carga_horaria": "60", "vagas": "25", "valor": "399.90"},
    {"titulo": "Assistente Financeiro e Contábil", "carga_horaria": "60", "vagas": "25", "valor": "419.90"},
    {"titulo": "Power BI e Análise de Dados", "carga_horaria": "40", "vagas": "25", "valor": "379.90"},
    {"titulo": "Marketing Digital e Gestão de Redes Sociais", "carga_horaria": "40", "vagas": "25", "valor": "329.90"},
    {"titulo": "Design Gráfico com Canva e Photoshop", "carga_horaria": "50", "vagas": "25", "valor": "349.90"},
    {"titulo": "Lógica de Programação e Desenvolvimento Web", "carga_horaria": "80", "vagas": "25", "valor": "549.90"},
    {"titulo": "Manutenção de Computadores e Redes", "carga_horaria": "60", "vagas": "25", "valor": "429.90"},
    {"titulo": "Logística e Controle de Estoque", "carga_horaria": "50", "vagas": "25", "valor": "359.90"},
    {"titulo": "Técnicas de Vendas e Negociação", "carga_horaria": "30", "vagas": "25", "valor": "249.90"},
    {"titulo": "Secretariado Executivo e Rotinas de Escritório", "carga_horaria": "45", "vagas": "25", "valor": "319.90"},
    {"titulo": "Inteligência Artificial Aplicada à Produtividade", "carga_horaria": "25", "vagas": "25", "valor": "279.90"},
]
_LOCK = threading.RLock()


class StorageError(Exception):
    pass


def inicializar_arquivos():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    if not ALUNOS_FILE.exists():
        ALUNOS_FILE.write_text("[]\n", encoding="utf-8")
    if not MATRICULAS_FILE.exists():
        MATRICULAS_FILE.write_text("[]\n", encoding="utf-8")
    if not SEQUENCIA_MATRICULA_FILE.exists():
        SEQUENCIA_MATRICULA_FILE.write_text("0\n", encoding="utf-8")
    if not CURSOS_FILE.exists():
        with CURSOS_FILE.open("w", encoding="utf-8-sig", newline="") as arquivo:
            csv.DictWriter(arquivo, fieldnames=CSV_FIELDS, delimiter=";").writeheader()


def _atomic_text(path, content, encoding="utf-8"):
    fd, nome_temp = tempfile.mkstemp(prefix=f".{path.name}.", dir=path.parent)
    try:
        with os.fdopen(fd, "w", encoding=encoding, newline="") as arquivo:
            arquivo.write(content)
            arquivo.flush()
            os.fsync(arquivo.fileno())
        try:
            os.replace(nome_temp, path)
        except PermissionError:
            # Windows may deny replacing a CSV that another reader briefly has open.
            # Fall back to updating the file in place; the temp file is still fully written first.
            with path.open("w", encoding=encoding, newline="") as destino:
                destino.write(content)
                destino.flush()
                os.fsync(destino.fileno())
    finally:
        if os.path.exists(nome_temp):
            os.unlink(nome_temp)


def _ler_json(path):
    inicializar_arquivos()
    try:
        with path.open("r", encoding="utf-8") as arquivo:
            dados = json.load(arquivo)
        if not isinstance(dados, list):
            raise ValueError("O conteúdo precisa ser uma lista JSON.")
        return dados
    except (OSError, json.JSONDecodeError, ValueError) as exc:
        raise StorageError(str(exc)) from exc


def _gravar_json(path, dados):
    try:
        _atomic_text(path, json.dumps(dados, ensure_ascii=False, indent=2) + "\n")
    except OSError as exc:
        raise StorageError(str(exc)) from exc


def _ler_sequencia_matricula():
    try:
        valor = int(SEQUENCIA_MATRICULA_FILE.read_text(encoding="utf-8").strip() or "0")
        return max(valor, 0)
    except (OSError, ValueError) as exc:
        raise StorageError("O contador de números de matrícula está inválido.") from exc


def _gravar_sequencia_matricula(valor):
    try:
        _atomic_text(SEQUENCIA_MATRICULA_FILE, f"{valor}\n")
    except OSError as exc:
        raise StorageError(str(exc)) from exc


def _normalizar_numero_matricula(valor):
    try:
        numero = int(str(valor).strip())
        return f"{numero:04d}" if numero > 0 else None
    except (TypeError, ValueError):
        return None


def migrar_numeros_matricula():
    """Atualiza campos adicionados depois da criação dos arquivos de alunos."""
    with _LOCK:
        alunos = _ler_json(ALUNOS_FILE)
        usados = set()
        maior = _ler_sequencia_matricula()
        alterado = False
        for aluno in alunos:
            for campo in ("nome_mae", "nome_pai", "cidade_nascimento", "estado_nascimento",
                          "nacionalidade", "estado_civil", "genero", "turno"):
                if campo not in aluno:
                    aluno[campo] = ""
                    alterado = True
            if aluno.get("status_matricula") not in {"ativo", "concluido", "desistente", "cancelado"}:
                aluno["status_matricula"] = "ativo"
                alterado = True
            original = aluno.get("numero_matricula")
            numero = _normalizar_numero_matricula(original)
            if numero is None or numero in usados:
                maior += 1
                numero = f"{maior:04d}"
                aluno["numero_matricula"] = numero
                alterado = True
            else:
                aluno["numero_matricula"] = numero
                maior = max(maior, int(numero))
                if original != numero:
                    alterado = True
            usados.add(numero)
        if alterado:
            _gravar_json(ALUNOS_FILE, alunos)
        if maior != _ler_sequencia_matricula():
            _gravar_sequencia_matricula(maior)


def proximo_numero_matricula():
    with _LOCK:
        alunos = _ler_json(ALUNOS_FILE)
        maior_aluno = max((int(n) for a in alunos
                           if (n := _normalizar_numero_matricula(a.get("numero_matricula"))) is not None),
                          default=0)
        return f"{max(_ler_sequencia_matricula(), maior_aluno) + 1:04d}"


def _ler_cursos():
    inicializar_arquivos()
    try:
        with CURSOS_FILE.open("r", encoding="utf-8-sig", newline="") as arquivo:
            leitor = csv.DictReader(arquivo, delimiter=";")
            cursos = list(leitor)
            for curso in cursos:
                curso.setdefault("valor", "")
                curso["vagas_por_turno"] = str(max(1, int(curso.get("vagas_por_turno") or 40)))
                try:
                    turnos = json.loads(curso.get("turnos") or "[]")
                except (json.JSONDecodeError, TypeError):
                    turnos = []
                curso["turnos"] = [turno for turno in turnos if turno in TURNOS_PADRAO] or TURNOS_PADRAO.copy()
                curso["vagas"] = str(int(curso["vagas_por_turno"]) * len(curso["turnos"]))
            return cursos
    except OSError as exc:
        raise StorageError(str(exc)) from exc


def _gravar_cursos(cursos):
    import io
    saida = io.StringIO(newline="")
    gravador = csv.DictWriter(saida, fieldnames=CSV_FIELDS, delimiter=";", lineterminator="\n")
    gravador.writeheader()
    for curso in cursos:
        linha = {campo: curso.get(campo, "") for campo in CSV_FIELDS}
        turnos = curso.get("turnos", TURNOS_PADRAO)
        linha["turnos"] = json.dumps(turnos if isinstance(turnos, list) else TURNOS_PADRAO, ensure_ascii=False)
        linha["vagas_por_turno"] = curso.get("vagas_por_turno", "40")
        linha["vagas"] = str(int(linha["vagas_por_turno"]) * len(turnos if isinstance(turnos, list) else TURNOS_PADRAO))
        gravador.writerow(linha)
    try:
        _atomic_text(CURSOS_FILE, saida.getvalue(), encoding="utf-8-sig")
    except OSError as exc:
        raise StorageError(str(exc)) from exc


def _salvar_lista_json(path, registro, registro_id=None):
    dados = _ler_json(path)
    if registro_id:
        for i, item in enumerate(dados):
            if item.get("id") == registro_id:
                dados[i] = {**item, **registro, "id": registro_id}
                _gravar_json(path, dados)
                return dados[i]
        raise StorageError("Registro não encontrado.")
    novo = {"id": str(uuid.uuid4()), **registro}
    dados.append(novo)
    _gravar_json(path, dados)
    return novo


def alunos_listar():
    with _LOCK:
        return _ler_json(ALUNOS_FILE)


def aluno_buscar(aluno_id):
    return next((x for x in alunos_listar() if x.get("id") == aluno_id), None)


def aluno_salvar(dados, aluno_id=None):
    with _LOCK:
        if not aluno_id:
            alunos = _ler_json(ALUNOS_FILE)
            maior_aluno = max((int(n) for a in alunos
                               if (n := _normalizar_numero_matricula(a.get("numero_matricula"))) is not None),
                              default=0)
            numero = max(_ler_sequencia_matricula(), maior_aluno) + 1
            _gravar_sequencia_matricula(numero)
            dados = {"turno": "", **dados, "numero_matricula": f"{numero:04d}"}
        return _salvar_lista_json(ALUNOS_FILE, dados, aluno_id)


def aluno_excluir(aluno_id):
    with _LOCK:
        alunos = [a for a in _ler_json(ALUNOS_FILE) if a.get("id") != aluno_id]
        matriculas = [m for m in _ler_json(MATRICULAS_FILE) if m.get("aluno_id") != aluno_id]
        _gravar_json(ALUNOS_FILE, alunos)
        _gravar_json(MATRICULAS_FILE, matriculas)


def cursos_listar():
    with _LOCK:
        garantir_catalogo_inicial()
        return _ler_cursos()


def garantir_catalogo_inicial():
    """Carrega os cursos de demonstração uma vez, sem recriá-los após exclusão."""
    with _LOCK:
        if not SEED_MARKER.exists():
            cursos = _ler_cursos()
            if not cursos:
                _gravar_cursos([{"id": str(uuid.uuid4()), **curso} for curso in CURSOS_INICIAIS])
            try:
                _atomic_text(SEED_MARKER, "true\n")
            except OSError as exc:
                raise StorageError(str(exc)) from exc
        if not CURSOS_EXTRA_MARKER.exists():
            cursos = _ler_cursos()
            existentes = {str(curso.get("titulo", "")).strip().casefold() for curso in cursos}
            novos = [{"id": str(uuid.uuid4()), **curso} for curso in CURSOS_NOVOS
                     if curso["titulo"].strip().casefold() not in existentes]
            if novos:
                _gravar_cursos([*cursos, *novos])
            try:
                _atomic_text(CURSOS_EXTRA_MARKER, "true\n")
            except OSError as exc:
                raise StorageError(str(exc)) from exc


def curso_buscar(curso_id):
    return next((x for x in cursos_listar() if x.get("id") == curso_id), None)


def curso_salvar(dados, curso_id=None):
    with _LOCK:
        cursos = _ler_cursos()
        registro = {k: str(v) for k, v in dados.items() if k != "turnos"}
        registro["turnos"] = dados.get("turnos", TURNOS_PADRAO.copy())
        registro["vagas"] = str(int(registro.get("vagas_por_turno", 40)) * len(registro["turnos"]))
        if curso_id:
            for i, item in enumerate(cursos):
                if item.get("id") == curso_id:
                    cursos[i] = {"id": curso_id, **registro}
                    _gravar_cursos(cursos)
                    return cursos[i]
            raise StorageError("Curso não encontrado.")
        novo = {"id": str(uuid.uuid4()), **registro}
        cursos.append(novo)
        _gravar_cursos(cursos)
        return novo


def curso_excluir(curso_id):
    with _LOCK:
        _gravar_cursos([c for c in _ler_cursos() if c.get("id") != curso_id])
        _gravar_json(MATRICULAS_FILE, [m for m in _ler_json(MATRICULAS_FILE) if m.get("curso_id") != curso_id])


def matriculas_listar():
    with _LOCK:
        return _ler_json(MATRICULAS_FILE)


def matriculas_do_curso(curso_id):
    return [m for m in matriculas_listar() if m.get("curso_id") == curso_id]


def matriculas_do_aluno(aluno_id):
    return [m for m in matriculas_listar() if m.get("aluno_id") == aluno_id]


def matricula_buscar(matricula_id):
    return next((m for m in matriculas_listar() if m.get("id") == matricula_id), None)


def matricula_salvar(dados, matricula_id=None):
    with _LOCK:
        return _salvar_lista_json(MATRICULAS_FILE, dados, matricula_id)


def matricula_excluir(matricula_id):
    with _LOCK:
        _gravar_json(MATRICULAS_FILE, [m for m in _ler_json(MATRICULAS_FILE) if m.get("id") != matricula_id])


inicializar_arquivos()
migrar_numeros_matricula()
garantir_catalogo_inicial()
