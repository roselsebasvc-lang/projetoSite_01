const state = { alunos: [], cursos: [], matriculas: [] };
const formIds = { alunos: 'aluno-form', cursos: 'curso-form', matriculas: 'matricula-form' };
const labels = { ativa: 'Ativo (Cursando)', concluída: 'Concluído', desistente: 'Desistente', cancelada: 'Cancelado' };
const statusAlunoLabels = { ativo: 'Ativo (Cursando)', concluido: 'Concluído', desistente: 'Desistente', cancelado: 'Cancelado' };
const turnosInfo = {
  manha: { nome: 'Manhã', horario: '08:00 às 11:30' },
  tarde: { nome: 'Tarde', horario: '13:30 às 17:00' },
  noite: { nome: 'Noite', horario: '19:00 às 22:00' }
};
const moedaBRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const paginacaoAlunos = { pagina: 1, tamanho: 50, busca: '' };
const paginacaoMatriculas = { pagina: 1, tamanho: 50 };
const dashboardCharts = {};
const pageTitles = {
  'dashboard-pane': 'Painel Geral', 'matriculas-pane': 'Nova Matrícula',
  'alunos-pane': 'Alunos Matriculados', 'cursos-pane': 'Catálogo de Cursos',
  'certificados-pane': 'Certificados'
};
const perfilLabels = {
  numero_matricula: 'Número de matrícula', nome: 'Nome completo', status_matricula: 'Status da matrícula', turno: 'Turno atual', data_nascimento: 'Data de nascimento',
  idade: 'Idade', nome_mae: 'Nome completo da mãe', nome_pai: 'Nome completo do pai',
  cidade_nascimento: 'Cidade de nascimento', estado_nascimento: 'Estado (UF)',
  nacionalidade: 'País de nascimento (Nacionalidade)', estado_civil: 'Estado civil', genero: 'Gênero',
  email: 'E-mail', cpf: 'CPF'
};
let alunoDoPerfil = null;

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[char]));
}
function aviso(message, type = 'success') {
  document.querySelector('#alertas').innerHTML = `<div class="alert alert-${type} alert-dismissible fade show" role="alert">${escapeHtml(message)}<button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Fechar"></button></div>`;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
async function api(url, options = {}) {
  const response = await fetch(url, { ...options, headers: { 'Content-Type': 'application/json', ...(options.headers || {}) } });
  if (response.status === 204) return null;
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Não foi possível concluir a operação.');
  return data;
}
const actionButton = (action, id, text, style) => `<button class="btn btn-sm btn-outline-${style} me-1" data-action="${action}" data-id="${escapeHtml(id)}">${text}</button>`;
const statusClass = status => ({ ativo: 'status-positive', ativa: 'status-positive', concluido: 'status-blue', concluída: 'status-blue', desistente: 'status-orange', cancelado: 'status-red', cancelada: 'status-red' }[status] || 'status-neutral');
const nomeTurno = turno => turnosInfo[turno] ? `${turnosInfo[turno].nome} (${turnosInfo[turno].horario})` : 'Sem turno';
function render() {
  document.querySelector('#alunos-count').textContent = state.alunos.length;
  document.querySelector('#cursos-count').textContent = state.cursos.length;
  document.querySelector('#matriculas-count').textContent = state.matriculas.length;
  renderAlunosTable();
  document.querySelector('#cursos-table').innerHTML = state.cursos.length ? state.cursos.map(c => {
    const arte = ilustracaoCurso(c);
    const turnos = (c.turnos || []).map(turno => {
      const ocupacao = c.ocupacao_por_turno?.[turno] || { ocupadas: 0, disponiveis: c.vagas_por_turno || 40 };
      return `<span class="course-shift-badge" title="${escapeHtml(nomeTurno(turno))}: ${ocupacao.ocupadas} ocupadas, ${ocupacao.disponiveis} disponíveis"><strong>${escapeHtml(turnosInfo[turno]?.nome || turno)}</strong> ${ocupacao.ocupadas}/${escapeHtml(c.vagas_por_turno || 40)} • ${ocupacao.disponiveis} livres</span>`;
    }).join('');
    return `<article class="course-card"><div class="course-card-image"><img src="/static/images/courses/${arte}.jpeg" alt="${escapeHtml(c.titulo)}" loading="lazy"></div><div class="course-card-content"><div class="course-card-meta"><span class="badge-soft badge-soft-blue">${escapeHtml(c.carga_horaria)} horas</span><span class="course-vacancies">${escapeHtml(c.vagas)} vagas totais</span></div><h3>${escapeHtml(c.titulo)}</h3><div class="course-shift-list">${turnos}</div><div class="course-card-price"><small>Investimento</small><strong>${escapeHtml(formatarMoeda(c.valor))}</strong></div><div class="course-card-actions">${actionButton('edit-curso', c.id, 'Editar curso', 'primary')}${actionButton('delete-curso', c.id, 'Excluir', 'danger')}</div></div></article>`;
  }).join('') : '<div class="empty-courses">Nenhum curso cadastrado.</div>';
  renderMatriculasTable();
  const concluidas = state.matriculas.filter(m => m.status === 'concluída');
  const certificados = concluidas.filter(m => state.alunos.some(a => a.id === m.aluno_id && a.status_matricula === 'concluido'));
  document.getElementById('certificados-count').textContent = certificados.length;
  document.getElementById('certificados-table').innerHTML = certificados.length ? certificados.map(m => `<tr><td><strong class="table-primary-text">${escapeHtml(m.aluno_nome)}</strong></td><td>${escapeHtml(m.curso_titulo)}</td><td><span class="badge-soft badge-soft-violet">${escapeHtml(m.curso_carga_horaria || '—')} h</span></td><td><span class="badge-soft badge-soft-blue">${escapeHtml(nomeTurno(m.turno))}</span></td><td>${escapeHtml(formatarMoeda(m.valor_contratado))}</td><td class="actions">${actionButton('print-certificado', m.id, 'Emitir certificado', 'primary')}</td></tr>`).join('') : '<tr><td class="empty-row" colspan="6">Ainda não há alunos com matrícula concluída para emitir certificado.</td></tr>';
  document.getElementById('hero-alunos').textContent = state.alunos.length;
  document.getElementById('hero-cursos').textContent = state.cursos.length;
  renderDashboard();
  fillSelect('matricula-aluno', state.alunos, 'Selecione um aluno', a => a.nome);
  fillSelect('matricula-curso', state.cursos, 'Selecione um curso', c => c.titulo);
  atualizarResumoCurso();
  atualizarResumoAluno();
}
function renderDashboard() {
  const concluidas = state.matriculas.filter(m => m.status === 'concluída');
  const ativos = state.matriculas.filter(m => m.status === 'ativa');
  const receita = ativos.reduce((soma, m) => soma + (Number(m.valor_contratado) || 0), 0);
  const mediaIdade = state.alunos.reduce((acc, aluno) => {
    const idade = idadeNumero(aluno.data_nascimento);
    if (idade !== null) { acc.soma += idade; acc.quantidade++; }
    return acc;
  }, { soma: 0, quantidade: 0 });
  const vagas = state.cursos.reduce((soma, curso) => soma + (parseInt(curso.vagas, 10) || 0), 0);
  const cargaTotal = state.cursos.reduce((soma, curso) => soma + (parseInt(curso.carga_horaria, 10) || 0), 0);
  document.getElementById('dashboard-alunos').textContent = state.alunos.length.toLocaleString('pt-BR');
  document.getElementById('dashboard-alunos-note').textContent = `${new Set(ativos.map(m => m.aluno_id)).size.toLocaleString('pt-BR')} com matrícula ativa`;
  document.getElementById('dashboard-cursos').textContent = state.cursos.length.toLocaleString('pt-BR');
  document.getElementById('dashboard-vagas').textContent = `${vagas.toLocaleString('pt-BR')} vagas • ${cargaTotal.toLocaleString('pt-BR')} h no catálogo`;
  document.getElementById('dashboard-receita').textContent = moedaBRL.format(receita);
  document.getElementById('dashboard-ticket').textContent = moedaBRL.format(ativos.length ? receita / ativos.length : 0);
  document.getElementById('dashboard-media-idade').textContent = `Média de idade: ${mediaIdade.quantidade ? (mediaIdade.soma / mediaIdade.quantidade).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : '—'} anos`;
  document.getElementById('dashboard-ativas').textContent = ativos.length.toLocaleString('pt-BR');
  document.getElementById('dashboard-concluidas').textContent = `${concluidas.length.toLocaleString('pt-BR')} concluídas`;
  renderCursosChart();
  renderDemografiaChart();
  renderIdadesChart();
  renderTurnoStatusChart();
  renderReceitaChart(ativos);
  renderUltimasMatriculas();
}
function criarGraficoDashboard(chave, containerId, tipo, dados, opcoes, altura) {
  if (!window.Chart) return false;
  dashboardCharts[chave]?.destroy();
  const container = document.getElementById(containerId);
  container.classList.remove('age-chart', 'horizontal-chart', 'revenue-chart');
  container.innerHTML = `<div class="chart-canvas-wrap" style="height:${altura}px"><canvas aria-label="Gráfico de dados acadêmicos" role="img"></canvas></div>`;
  dashboardCharts[chave] = new window.Chart(container.querySelector('canvas'), {
    type: tipo, data: dados,
    options: { responsive: true, maintainAspectRatio: false, animation: { duration: 350 }, ...opcoes }
  });
  return true;
}
function chartBasePlugins(legenda = false) {
  return {
    legend: { display: legenda, position: 'bottom', labels: { color: '#475569', boxWidth: 12, padding: 12, font: { size: 12 } } },
    tooltip: { enabled: true, backgroundColor: '#0B1E40', padding: 11, titleFont: { weight: '600' }, bodyFont: { size: 13 } }
  };
}
function renderCursosChart() {
  const dados = state.cursos.map(curso => {
    const vinculadas = state.matriculas.filter(m => m.curso_id === curso.id);
    return { titulo: curso.titulo, carga: curso.carga_horaria, total: vinculadas.length, ativas: vinculadas.filter(m => m.status === 'ativa').length };
  }).sort((a, b) => b.total - a.total || a.titulo.localeCompare(b.titulo, 'pt-BR'));
  const maximo = Math.max(1, ...dados.map(x => x.total));
  if (criarGraficoDashboard('cursos', 'chart-cursos', 'bar', {
    labels: dados.map(x => x.titulo),
    datasets: [{ label: 'Alunos vinculados', data: dados.map(x => x.total), backgroundColor: '#0099CC', hoverBackgroundColor: '#F97316', borderRadius: 7, barThickness: 17 }]
  }, {
    indexAxis: 'y', plugins: { ...chartBasePlugins(), tooltip: { ...chartBasePlugins().tooltip, callbacks: { title: items => `${items[0].label} • ${dados[items[0].dataIndex].carga} h`, label: ctx => `${ctx.parsed.x} vínculos (${dados[ctx.dataIndex].ativas} ativos)` } } },
    scales: { x: { beginAtZero: true, suggestedMax: maximo, ticks: { precision: 0, color: '#64748b' }, grid: { color: '#edf2f7' } }, y: { ticks: { color: '#34435a', font: { size: 12 }, callback(value) { const label = this.getLabelForValue(value); return label.length > 34 ? `${label.slice(0, 32)}…` : label; } }, grid: { display: false } } }
  }, Math.max(430, dados.length * 35))) return;
  document.getElementById('chart-cursos').classList.add('horizontal-chart');
  document.getElementById('chart-cursos').innerHTML = dados.length ? dados.map((d, i) => {
    const largura = d.total ? Math.max(2, d.total / maximo * 100) : 0;
    return `<div class="horizontal-chart-row" title="${escapeHtml(d.titulo)}: ${d.total} vínculos, ${d.ativas} ativos"><span class="chart-row-label">${escapeHtml(d.titulo)}</span><span class="chart-track"><span class="chart-bar ${i === 0 ? 'chart-bar-accent' : ''}" style="width:${largura}%"></span></span><strong class="chart-row-value">${d.total}</strong></div>`;
  }).join('') : '<p class="chart-empty">Nenhum curso cadastrado.</p>';
}
function renderDemografiaChart() {
  const coresGenero = ['#0099CC', '#F97316', '#0B1E40', '#10B981'];
  const coresCivil = ['#0099CC', '#0B1E40', '#F97316', '#10B981'];
  const genero = ['Feminino', 'Masculino', 'Outro', 'Prefiro não informar'].map(rotulo => ({ rotulo, valor: state.alunos.filter(a => a.genero === rotulo).length })).filter(x => x.valor);
  const civil = ['Solteiro(a)', 'Casado(a)', 'Divorciado(a)', 'Viúvo(a)'].map(rotulo => ({ rotulo, valor: state.alunos.filter(a => a.estado_civil === rotulo).length })).filter(x => x.valor);
  const criarRosca = (titulo, dados, cores) => {
    const total = dados.reduce((soma, item) => soma + item.valor, 0);
    let acumulado = 0;
    const gradiente = total ? dados.map((item, i) => {
      const inicio = acumulado / total * 100;
      acumulado += item.valor;
      return `${cores[i % cores.length]} ${inicio}% ${acumulado / total * 100}%`;
    }).join(', ') : '#e8edf3 0% 100%';
    const itens = dados.map((item, i) => `<li title="${escapeHtml(item.rotulo)}: ${item.valor} (${total ? (item.valor / total * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : 0}%)"><span class="legend-dot" style="--legend-color:${cores[i % cores.length]}"></span><span>${escapeHtml(item.rotulo)}</span><strong>${item.valor.toLocaleString('pt-BR')}</strong></li>`).join('');
    return `<section class="donut-panel"><h4>${titulo}</h4><div class="donut-layout"><div class="donut-graphic" style="--donut-gradient:conic-gradient(${gradiente})" title="${total.toLocaleString('pt-BR')} alunos"><span>${total.toLocaleString('pt-BR')}</span></div><ul class="donut-legend">${itens || '<li>Sem dados</li>'}</ul></div></section>`;
  };
  if (window.Chart) {
    dashboardCharts.genero?.destroy();
    dashboardCharts.civil?.destroy();
    document.getElementById('chart-demografia').innerHTML = `<section class="donut-panel"><h4>Gênero</h4><div class="chart-canvas-wrap donut-canvas-wrap"><canvas id="chart-genero-canvas" aria-label="Distribuição de gênero" role="img"></canvas></div></section><section class="donut-panel"><h4>Estado civil</h4><div class="chart-canvas-wrap donut-canvas-wrap"><canvas id="chart-civil-canvas" aria-label="Distribuição por estado civil" role="img"></canvas></div></section>`;
    const opcoesRosca = (dados, cores) => ({ responsive: true, maintainAspectRatio: false, cutout: '66%', plugins: { ...chartBasePlugins(true), tooltip: { ...chartBasePlugins().tooltip, callbacks: { label: ctx => {
      const total = ctx.dataset.data.reduce((soma, valor) => soma + valor, 0);
      return `${ctx.label}: ${ctx.raw.toLocaleString('pt-BR')} (${total ? (ctx.raw / total * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : 0}%)`;
    } } } } });
    dashboardCharts.genero = new window.Chart(document.getElementById('chart-genero-canvas'), { type: 'doughnut', data: { labels: genero.map(x => x.rotulo), datasets: [{ data: genero.map(x => x.valor), backgroundColor: coresGenero.slice(0, genero.length), hoverOffset: 7, borderWidth: 2, borderColor: '#fff' }] }, options: opcoesRosca(genero, coresGenero) });
    dashboardCharts.civil = new window.Chart(document.getElementById('chart-civil-canvas'), { type: 'doughnut', data: { labels: civil.map(x => x.rotulo), datasets: [{ data: civil.map(x => x.valor), backgroundColor: coresCivil.slice(0, civil.length), hoverOffset: 7, borderWidth: 2, borderColor: '#fff' }] }, options: opcoesRosca(civil, coresCivil) });
    return;
  }
  document.getElementById('chart-demografia').innerHTML = criarRosca('Gênero', genero, coresGenero) + criarRosca('Estado civil', civil, coresCivil);
}
function renderIdadesChart() {
  const faixas = [{ titulo: '16–20 anos', min: 16, max: 20 }, { titulo: '21–30 anos', min: 21, max: 30 }, { titulo: '31–40 anos', min: 31, max: 40 }, { titulo: '41–50 anos', min: 41, max: 50 }];
  const dados = faixas.map(faixa => ({ ...faixa, total: state.alunos.filter(a => {
    const idade = idadeNumero(a.data_nascimento);
    return idade !== null && idade >= faixa.min && idade <= faixa.max;
  }).length }));
  const maximo = Math.max(1, ...dados.map(x => x.total));
  if (criarGraficoDashboard('idades', 'chart-idades', 'bar', {
    labels: dados.map(x => x.titulo), datasets: [{ label: 'Alunos', data: dados.map(x => x.total), backgroundColor: ['#0099CC', '#0B1E40', '#F97316', '#10B981'], hoverBackgroundColor: '#F97316', borderRadius: 8, maxBarThickness: 54 }]
  }, {
    plugins: { ...chartBasePlugins(), tooltip: { ...chartBasePlugins().tooltip, callbacks: { label: ctx => `${ctx.parsed.y.toLocaleString('pt-BR')} alunos` } } },
    scales: { y: { beginAtZero: true, ticks: { precision: 0, color: '#64748b' }, grid: { color: '#edf2f7' } }, x: { ticks: { color: '#34435a' }, grid: { display: false } } }
  }, 290)) return;
  document.getElementById('chart-idades').classList.add('age-chart');
  document.getElementById('chart-idades').innerHTML = dados.map(d => `<div class="age-bar-column" title="${d.titulo}: ${d.total} alunos"><strong>${d.total.toLocaleString('pt-BR')}</strong><span class="age-bar-track"><span class="age-bar-fill" style="height:${d.total ? Math.max(3, d.total / maximo * 100) : 0}%"></span></span><span>${d.titulo}</span></div>`).join('');
}
function renderTurnoStatusChart() {
  const charts = [
    { key: 'turnos', container: 'chart-turnos', titulo: 'Turno', labels: ['Manhã', 'Tarde', 'Noite'], values: ['manha', 'tarde', 'noite'].map(turno => state.alunos.filter(a => a.turno === turno).length), colors: ['#0099CC', '#0B1E40', '#F97316'] },
    { key: 'status', container: 'chart-status', titulo: 'Status', labels: ['Ativo (Cursando)', 'Concluído', 'Desistente', 'Cancelado'], values: ['ativo', 'concluido', 'desistente', 'cancelado'].map(status => state.alunos.filter(a => a.status_matricula === status).length), colors: ['#10B981', '#0099CC', '#F97316', '#DC3545'] }
  ];
  for (const item of charts) {
    const total = item.values.reduce((a, b) => a + b, 0);
    if (window.Chart) {
      dashboardCharts[item.key]?.destroy();
      const container = document.getElementById(item.container);
      container.innerHTML = `<div class="chart-canvas-wrap donut-canvas-wrap"><canvas aria-label="Distribuição de alunos por ${item.titulo.toLowerCase()}" role="img"></canvas></div>`;
      dashboardCharts[item.key] = new window.Chart(container.querySelector('canvas'), { type: 'doughnut', data: { labels: item.labels, datasets: [{ data: item.values, backgroundColor: item.colors, hoverOffset: 8, borderWidth: 2, borderColor: '#fff' }] }, options: { responsive: true, maintainAspectRatio: false, cutout: '66%', plugins: { ...chartBasePlugins(true), tooltip: { ...chartBasePlugins().tooltip, callbacks: { label: ctx => `${ctx.label}: ${ctx.raw.toLocaleString('pt-BR')} (${total ? (ctx.raw / total * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : 0}%)` } } } } });
    } else {
      let acumulado = 0;
      const gradiente = item.values.map((value, i) => { const inicio = total ? acumulado / total * 100 : 0; acumulado += value; return `${item.colors[i]} ${inicio}% ${total ? acumulado / total * 100 : 100}%`; }).join(', ');
      document.getElementById(item.container).innerHTML = `<div class="donut-graphic" style="--donut-gradient:conic-gradient(${gradiente})"><span>${total.toLocaleString('pt-BR')}</span></div><ul class="donut-legend">${item.labels.map((label, i) => `<li><span class="legend-dot" style="--legend-color:${item.colors[i]}"></span><span>${label}</span><strong>${item.values[i].toLocaleString('pt-BR')}</strong></li>`).join('')}</ul>`;
    }
  }
}
function renderReceitaChart(faturaveis) {
  const dados = state.cursos.map(curso => ({
    titulo: curso.titulo, carga: curso.carga_horaria,
    receita: faturaveis.filter(m => m.curso_id === curso.id).reduce((soma, m) => soma + (Number(m.valor_contratado) || 0), 0)
  })).sort((a, b) => b.receita - a.receita || a.titulo.localeCompare(b.titulo, 'pt-BR'));
  const maximo = Math.max(1, ...dados.map(x => x.receita));
  if (criarGraficoDashboard('receita', 'chart-receita', 'bar', {
    labels: dados.map(x => x.titulo), datasets: [{ label: 'Receita contratada', data: dados.map(x => x.receita), backgroundColor: '#0B1E40', hoverBackgroundColor: '#F97316', borderRadius: 7, barThickness: 17 }]
  }, {
    indexAxis: 'y', plugins: { ...chartBasePlugins(), tooltip: { ...chartBasePlugins().tooltip, callbacks: { title: items => `${items[0].label} • ${dados[items[0].dataIndex].carga} h`, label: ctx => moedaBRL.format(ctx.parsed.x) } } },
    scales: { x: { beginAtZero: true, suggestedMax: maximo, ticks: { color: '#64748b', callback: value => new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 }).format(value) }, grid: { color: '#edf2f7' } }, y: { ticks: { color: '#34435a', font: { size: 12 }, callback(value) { const label = this.getLabelForValue(value); return label.length > 34 ? `${label.slice(0, 32)}…` : label; } }, grid: { display: false } } }
  }, Math.max(430, dados.length * 35))) return;
  document.getElementById('chart-receita').classList.add('horizontal-chart', 'revenue-chart');
  document.getElementById('chart-receita').innerHTML = dados.length ? dados.map((d, i) => `<div class="horizontal-chart-row" title="${escapeHtml(d.titulo)}: ${moedaBRL.format(d.receita)}"><span class="chart-row-label">${escapeHtml(d.titulo)}</span><span class="chart-track"><span class="chart-bar ${i === 0 ? 'chart-bar-accent' : ''}" style="width:${d.receita ? Math.max(2, d.receita / maximo * 100) : 0}%"></span></span><strong class="chart-row-value chart-revenue-value">${moedaBRL.format(d.receita)}</strong></div>`).join('') : '<p class="chart-empty">Nenhum curso cadastrado.</p>';
}
function renderUltimasMatriculas() {
  const ordem = [...state.matriculas].sort((a, b) => String(b.data_matricula || '').localeCompare(String(a.data_matricula || ''))).slice(0, 5);
  document.getElementById('dashboard-enrollments').innerHTML = ordem.length ? ordem.map(m => {
    const aluno = state.alunos.find(a => a.id === m.aluno_id);
    const acao = m.status === 'concluída' && aluno?.status_matricula === 'concluido' ? actionButton('print-certificado', m.id, 'Certificado', 'primary') : actionButton('view-aluno', m.aluno_id, 'Ver aluno', 'secondary');
    return `<tr><td><span class="badge-soft badge-soft-blue">${escapeHtml(aluno?.numero_matricula || '—')}</span></td><td><strong class="table-primary-text">${escapeHtml(m.aluno_nome)}</strong></td><td>${escapeHtml(m.curso_titulo)}</td><td><strong>${escapeHtml(formatarMoeda(m.valor_contratado))}</strong></td><td>${acao}</td></tr>`;
  }).join('') : '<tr><td class="empty-row" colspan="5">Nenhuma matrícula registrada.</td></tr>';
}
function renderAlunosTable() {
  const termo = paginacaoAlunos.busca.trim().toLocaleLowerCase('pt-BR');
  const turnoFiltro = document.getElementById('alunos-filtro-turno').value;
  const statusFiltro = document.getElementById('alunos-filtro-status').value;
  const filtrados = state.alunos.filter(a => (!termo || [a.numero_matricula, a.nome, a.email, a.cpf].some(v => String(v || '').toLocaleLowerCase('pt-BR').includes(termo))) && (!turnoFiltro || a.turno === turnoFiltro) && (!statusFiltro || a.status_matricula === statusFiltro));
  const paginas = Math.max(1, Math.ceil(filtrados.length / paginacaoAlunos.tamanho));
  paginacaoAlunos.pagina = Math.min(paginacaoAlunos.pagina, paginas);
  const inicio = (paginacaoAlunos.pagina - 1) * paginacaoAlunos.tamanho;
  const linhas = filtrados.slice(inicio, inicio + paginacaoAlunos.tamanho);
  document.querySelector('#alunos-table').innerHTML = linhas.length ? linhas.map(a => `<tr><td><span class="badge-soft badge-soft-blue">${escapeHtml(a.numero_matricula)}</span></td><td><strong class="table-primary-text">${escapeHtml(a.nome)}</strong></td><td>${escapeHtml(a.email)}</td><td>${escapeHtml(a.cpf)}</td><td><span class="status-badge ${statusClass(a.status_matricula)}">${escapeHtml(statusAlunoLabels[a.status_matricula] || 'Sem status')}</span></td><td><span class="badge-soft badge-soft-blue">${escapeHtml(turnosInfo[a.turno]?.nome || 'Sem turno')}</span></td><td class="actions">${actionButton('view-aluno', a.id, 'Ver detalhes', 'secondary')}${actionButton('edit-aluno', a.id, 'Editar', 'primary')}</td></tr>`).join('') : '<tr><td class="empty-row" colspan="7">Nenhum aluno encontrado.</td></tr>';
  atualizarPaginacao('alunos-pagination', inicio, linhas.length, filtrados.length, paginacaoAlunos.pagina, paginas, 'alunos');
}
function renderMatriculasTable() {
  const paginas = Math.max(1, Math.ceil(state.matriculas.length / paginacaoMatriculas.tamanho));
  paginacaoMatriculas.pagina = Math.min(paginacaoMatriculas.pagina, paginas);
  const inicio = (paginacaoMatriculas.pagina - 1) * paginacaoMatriculas.tamanho;
  const linhas = state.matriculas.slice(inicio, inicio + paginacaoMatriculas.tamanho);
  document.querySelector('#matriculas-table').innerHTML = linhas.length ? linhas.map(m => `<tr><td><strong class="table-primary-text">${escapeHtml(m.aluno_nome)}</strong></td><td><span class="course-name-chip">${escapeHtml(m.curso_titulo)}</span></td><td><span class="badge-soft badge-soft-blue">${escapeHtml(nomeTurno(m.turno))}</span></td><td><strong>${escapeHtml(formatarMoeda(m.valor_contratado))}</strong></td><td>${escapeHtml(dataPt(m.data_matricula))}</td><td><span class="status-badge ${statusClass(m.status)}">${escapeHtml(labels[m.status] || m.status)}</span></td><td class="actions">${actionButton('print-comprovante', m.id, 'Comprovante', 'secondary')}${actionButton('edit-matricula', m.id, 'Editar', 'primary')}${actionButton('delete-matricula', m.id, 'Excluir', 'danger')}</td></tr>`).join('') : '<tr><td class="empty-row" colspan="7">Nenhuma matrícula cadastrada.</td></tr>';
  atualizarPaginacao('matriculas-pagination', inicio, linhas.length, state.matriculas.length, paginacaoMatriculas.pagina, paginas, 'matriculas');
}
function atualizarPaginacao(id, inicio, visiveis, total, pagina, paginas, lista) {
  const elemento = document.getElementById(id);
  elemento.innerHTML = `<span>Exibindo ${total ? inicio + 1 : 0}–${inicio + visiveis} de ${total}</span><div class="pagination-actions"><button class="btn btn-quiet btn-sm" data-list-page="${lista}" data-page="${pagina - 1}" ${pagina <= 1 ? 'disabled' : ''} aria-label="Página anterior">‹</button><span>Página ${pagina} de ${paginas}</span><button class="btn btn-quiet btn-sm" data-list-page="${lista}" data-page="${pagina + 1}" ${pagina >= paginas ? 'disabled' : ''} aria-label="Próxima página">›</button></div>`;
}
function formatarMoeda(valor) {
  const numero = Number(valor);
  return valor !== '' && valor != null && Number.isFinite(numero) ? moedaBRL.format(numero) : '—';
}
function ilustracaoCurso(curso) {
  const titulo = String(curso.titulo || '').toLocaleLowerCase('pt-BR');
  if (titulo.includes('recursos humanos')) return 'human-resources';
  if (titulo.includes('financeiro') || titulo.includes('contábil')) return 'finance-accounting';
  if (titulo.includes('power bi') || titulo.includes('análise de dados')) return 'power-bi-data';
  if (titulo.includes('marketing') || titulo.includes('redes sociais')) return 'digital-marketing';
  if (titulo.includes('design gráfico') || titulo.includes('canva')) return 'graphic-design';
  if (titulo.includes('programação') || titulo.includes('desenvolvimento web')) return 'web-development';
  if (titulo.includes('manutenção') || titulo.includes('computadores e redes')) return 'computer-maintenance';
  if (titulo.includes('logística') || titulo.includes('estoque')) return 'logistics-inventory';
  if (titulo.includes('vendas') || titulo.includes('negociação')) return 'sales-negotiation';
  if (titulo.includes('secretariado') || titulo.includes('rotinas de escritório')) return 'executive-secretariat';
  if (titulo.includes('inteligência artificial') || titulo.includes('produtividade')) return 'artificial-intelligence';
  if (titulo.includes('excel') || titulo.includes('planilha')) return 'excel-advanced';
  if (titulo.includes('informática básica')) return 'computer-basics';
  if (titulo.includes('auxiliar administrativo')) return 'administrative-assistant';
  if (titulo.includes('atendimento') || titulo.includes('cliente')) return 'customer-service';
  return 'computer-basics';
}
function fillSelect(id, rows, placeholder, label) {
  const select = document.getElementById(id), current = select.value;
  select.innerHTML = `<option value="">${placeholder}</option>` + rows.map(r => `<option value="${escapeHtml(r.id)}">${escapeHtml(label(r))}</option>`).join('');
  if ([...select.options].some(o => o.value === current)) select.value = current;
}
function atualizarResumoCurso() {
  const curso = state.cursos.find(c => c.id === document.getElementById('matricula-curso').value);
  const resumo = document.getElementById('matricula-curso-resumo');
  const turnoSelect = document.getElementById('matricula-turno');
  const anterior = turnoSelect.value;
  turnoSelect.innerHTML = curso
    ? '<option value="">Selecione um turno</option>' + (curso.turnos || []).map(turno => {
      const vagas = curso.ocupacao_por_turno?.[turno]?.disponiveis ?? curso.vagas_por_turno ?? 40;
      return `<option value="${turno}">${escapeHtml(nomeTurno(turno))} — ${vagas} vagas disponíveis</option>`;
    }).join('')
    : '<option value="">Selecione um curso primeiro</option>';
  if (curso && [...turnoSelect.options].some(o => o.value === anterior)) turnoSelect.value = anterior;
  else if (curso && turnoSelect.options.length > 1) turnoSelect.selectedIndex = 1;
  const turno = curso?.turnos?.includes(turnoSelect.value) ? turnoSelect.value : '';
  const vagas = turno ? curso.ocupacao_por_turno?.[turno]?.disponiveis : null;
  resumo.textContent = curso
    ? `Carga horária: ${curso.carga_horaria} h • Valor: ${formatarMoeda(curso.valor)}${turno ? ` • ${nomeTurno(turno)} • ${vagas ?? curso.vagas_por_turno} vagas disponíveis` : ' • Selecione o turno.'}`
    : 'Selecione um curso para ver carga horária, valor e turnos disponíveis.';
}
function atualizarResumoAluno() {
  const aluno = state.alunos.find(a => a.id === document.getElementById('matricula-aluno').value);
  document.getElementById('matricula-numero-destaque').textContent = aluno?.numero_matricula || 'Selecione aluno';
  document.getElementById('matricula-info-nome').textContent = aluno?.nome || 'Selecione um aluno';
  document.getElementById('matricula-info-cpf').textContent = aluno?.cpf || '—';
  document.getElementById('matricula-info-nascimento').textContent = aluno ? dataPt(aluno.data_nascimento) : '—';
  document.getElementById('matricula-info-idade').textContent = aluno ? (idadeEm(aluno.data_nascimento) || '—') : '—';
  document.getElementById('matricula-info-mae').textContent = aluno?.nome_mae || '—';
  document.getElementById('matricula-info-pai').textContent = aluno?.nome_pai || '—';
  document.getElementById('matricula-info-cidade').textContent = aluno?.cidade_nascimento || '—';
  document.getElementById('matricula-info-local').textContent = aluno ? [aluno.estado_nascimento, aluno.nacionalidade].filter(Boolean).join(' • ') || '—' : '—';
}
function navegarPara(viewId) {
  document.querySelectorAll('.page-section').forEach(section => section.classList.toggle('active', section.id === viewId));
  document.querySelectorAll('.top-link').forEach(link => link.classList.toggle('active', link.dataset.view === viewId));
  document.getElementById('page-title').textContent = pageTitles[viewId] || 'InovaTech Cursos';
  document.body.classList.remove('top-nav-open');
  document.getElementById('mobile-menu').setAttribute('aria-expanded', 'false');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
async function refresh() {
  [state.alunos, state.cursos, state.matriculas] = await Promise.all([api('/api/alunos'), api('/api/cursos'), api('/api/matriculas')]);
  render();
  const proximo = await api('/api/alunos/proximo-numero');
  if (!document.getElementById('aluno-form').elements.id.value) {
    document.getElementById('aluno-form').elements.numero_matricula.value = proximo.numero_matricula;
  }
}
function formData(form) {
  const dados = Object.fromEntries(new FormData(form).entries());
  form.querySelectorAll('select[multiple][name]').forEach(select => { dados[select.name] = [...select.selectedOptions].map(option => option.value); });
  return dados;
}
function recalcularVagasCurso() {
  const turnos = [...document.getElementById('curso-turnos').selectedOptions];
  const porTurno = parseInt(document.getElementById('curso-vagas-turno').value, 10) || 0;
  document.getElementById('curso-vagas').value = turnos.length * porTurno;
}
function idadeNumero(dataString) {
  if (!dataString) return null;
  const [ano, mes, dia] = dataString.split('-').map(Number);
  const nascimento = new Date(ano, mes - 1, dia), hoje = new Date();
  if (nascimento.getFullYear() !== ano || nascimento.getMonth() !== mes - 1 || nascimento.getDate() !== dia || nascimento > hoje) return null;
  let idade = hoje.getFullYear() - ano;
  if (hoje.getMonth() < mes - 1 || (hoje.getMonth() === mes - 1 && hoje.getDate() < dia)) idade--;
  return idade;
}
function idadeEm(dataString) {
  const idade = idadeNumero(dataString);
  return idade === null ? '' : `${idade} anos`;
}
function cpfValido(valor) {
  const cpf = valor.replace(/\D/g, '');
  if (cpf.length !== 11 || /^([0-9])\1{10}$/.test(cpf)) return false;
  const numeros = [...cpf].map(Number);
  const primeiro = (numeros.slice(0, 9).reduce((soma, n, i) => soma + n * (10 - i), 0) * 10) % 11 % 10;
  const segundo = (numeros.slice(0, 10).reduce((soma, n, i) => soma + n * (11 - i), 0) * 10) % 11 % 10;
  return numeros[9] === primeiro && numeros[10] === segundo;
}
function mascararCpf(valor) {
  const digitos = valor.replace(/\D/g, '').slice(0, 11);
  if (digitos.length <= 3) return digitos;
  if (digitos.length <= 6) return `${digitos.slice(0, 3)}.${digitos.slice(3)}`;
  if (digitos.length <= 9) return `${digitos.slice(0, 3)}.${digitos.slice(3, 6)}.${digitos.slice(6)}`;
  return `${digitos.slice(0, 3)}.${digitos.slice(3, 6)}.${digitos.slice(6, 9)}-${digitos.slice(9)}`;
}
function atualizarErro(elemento, invalido) {
  elemento.classList.toggle('is-invalid', invalido);
}
function dataPt(dataString) {
  if (!dataString) return '—';
  const [ano, mes, dia] = dataString.split('-');
  return `${dia}/${mes}/${ano}`;
}
function mostrarPerfil(aluno) {
  alunoDoPerfil = aluno;
  const idade = idadeEm(aluno.data_nascimento);
  document.getElementById('perfil-aluno-titulo').textContent = aluno.nome || 'Perfil do aluno';
  document.getElementById('perfil-aluno-numero').textContent = `Matrícula ${aluno.numero_matricula || '—'}`;
  const dados = { ...aluno, idade };
  const ordem = ['numero_matricula', 'nome', 'status_matricula', 'turno', 'data_nascimento', 'idade', 'nome_mae', 'nome_pai', 'cidade_nascimento', 'estado_nascimento', 'nacionalidade', 'estado_civil', 'genero', 'email', 'cpf'];
  document.getElementById('perfil-aluno-dados').innerHTML = ordem.map(chave => {
    const valor = chave === 'data_nascimento' ? dataPt(dados[chave]) : chave === 'status_matricula' ? statusAlunoLabels[dados[chave]] : chave === 'turno' ? nomeTurno(dados[chave]) : dados[chave];
    return `<dt class="col-sm-5 text-secondary">${perfilLabels[chave]}</dt><dd class="col-sm-7">${escapeHtml(valor || '—')}</dd>`;
  }).join('');
  const matriculasAluno = state.matriculas.filter(m => m.aluno_id === aluno.id);
  document.getElementById('perfil-aluno-matriculas').innerHTML = matriculasAluno.length
    ? matriculasAluno.map(m => `<tr><td>${escapeHtml(m.curso_titulo)}</td><td>${escapeHtml(m.curso_carga_horaria ? `${m.curso_carga_horaria} h` : '—')}</td><td>${escapeHtml(nomeTurno(m.turno))}</td><td>${escapeHtml(formatarMoeda(m.valor_contratado))}</td><td>${escapeHtml(labels[m.status] || m.status)}</td></tr>`).join('')
    : '<tr><td class="empty-row" colspan="5">Nenhuma matrícula cadastrada.</td></tr>';
  const concluidas = aluno.status_matricula === 'concluido' ? matriculasAluno.filter(m => m.status === 'concluída') : [];
  const select = document.getElementById('certificado-matricula');
  select.innerHTML = concluidas.length ? concluidas.map(m => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.curso_titulo)} • ${escapeHtml(nomeTurno(m.turno))} — ${escapeHtml(dataPt(m.data_matricula))}</option>`).join('') : '<option value="">Nenhuma matrícula concluída</option>';
  document.getElementById('emitir-certificado').disabled = concluidas.length === 0;
  document.getElementById('certificado-ajuda').textContent = concluidas.length ? 'O certificado será montado com os dados do perfil do aluno.' : 'Certificados podem ser emitidos após concluir uma matrícula.';
  bootstrap.Modal.getOrCreateInstance(document.getElementById('perfil-aluno-modal')).show();
}
function imprimirCertificado(matriculaId = null) {
  const matricula = state.matriculas.find(m => m.id === (matriculaId || document.getElementById('certificado-matricula').value));
  if (!matricula) { aviso('A matrícula selecionada não foi encontrada.', 'warning'); return; }
  const aluno = matriculaId ? state.alunos.find(a => a.id === matricula.aluno_id) : alunoDoPerfil;
  if (!matricula || matricula.status !== 'concluída' || !aluno || aluno.status_matricula !== 'concluido') {
    aviso('O certificado só pode ser emitido para aluno com matrícula concluída.', 'warning');
    return;
  }
  const campos = [
    ['Número de matrícula', aluno.numero_matricula], ['Nome completo', aluno.nome],
    ['Status da matrícula', statusAlunoLabels[aluno.status_matricula]], ['Turno / horário', nomeTurno(matricula.turno)],
    ['Data de nascimento', dataPt(aluno.data_nascimento)], ['Idade', idadeEm(aluno.data_nascimento)],
    ['Nome completo da mãe', aluno.nome_mae], ['Nome completo do pai', aluno.nome_pai || '—'],
    ['Cidade de nascimento', aluno.cidade_nascimento], ['Estado (UF)', aluno.estado_nascimento],
    ['País de nascimento (Nacionalidade)', aluno.nacionalidade], ['Estado civil', aluno.estado_civil], ['Gênero', aluno.genero]
  ];
  document.getElementById('certificado').innerHTML = `<article class="certificado-pagina"><div class="certificado-moldura"><div class="certificado-org"><img src="/static/images/inovatech-logo.png" alt="InovaTech Cursos Profissionalizantes"></div><h1>Certificado de Conclusão</h1><p class="certificado-intro">Certificamos que</p><h2>${escapeHtml(aluno.nome)}</h2><p>concluiu o curso <strong>${escapeHtml(matricula.curso_titulo)}</strong>, com carga horária de <strong>${escapeHtml(matricula.curso_carga_horaria || '—')} horas</strong>, no turno <strong>${escapeHtml(nomeTurno(matricula.turno))}</strong>, com matrícula em ${escapeHtml(dataPt(matricula.data_matricula))}.</p><h3>Dados do aluno</h3><dl class="certificado-dados">${campos.map(([label, valor]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(valor || '—')}</dd></div>`).join('')}</dl><div class="certificado-assinatura"><span>InovaTech Educação Profissional</span></div></div></article>`;
  window.print();
}
function imprimirComprovante(matriculaId) {
  const matricula = state.matriculas.find(m => m.id === matriculaId);
  if (!matricula) return;
  const aluno = state.alunos.find(a => a.id === matricula.aluno_id);
  if (!aluno) return;
  document.getElementById('certificado').innerHTML = `<article class="certificado-pagina"><div class="certificado-moldura"><div class="certificado-org"><img src="/static/images/inovatech-logo.png" alt="InovaTech Cursos Profissionalizantes"></div><h1>Comprovante de Matrícula</h1><p class="certificado-intro">Comprovamos o registro acadêmico de</p><h2>${escapeHtml(aluno.nome)}</h2><dl class="comprovante-dados"><div><dt>Número de matrícula do aluno</dt><dd>${escapeHtml(aluno.numero_matricula || '—')}</dd></div><div><dt>Curso</dt><dd>${escapeHtml(matricula.curso_titulo)}</dd></div><div><dt>Carga horária</dt><dd>${escapeHtml(matricula.curso_carga_horaria || '—')} horas</dd></div><div><dt>Turno / horário</dt><dd>${escapeHtml(nomeTurno(matricula.turno))}</dd></div><div><dt>Valor contratado</dt><dd>${escapeHtml(formatarMoeda(matricula.valor_contratado))}</dd></div><div><dt>Data da matrícula</dt><dd>${escapeHtml(dataPt(matricula.data_matricula))}</dd></div><div><dt>Status</dt><dd>${escapeHtml(labels[matricula.status] || matricula.status)}</dd></div></dl><div class="documento-emissor">Documento emitido por <strong>InovaTech Educação Profissional</strong>.</div><div class="certificado-assinatura"><span>InovaTech Educação Profissional</span></div></div></article>`;
  window.print();
}
function resetForm(form) {
  const formId = form.getAttribute('id');
  form.reset(); form.elements.namedItem('id').value = '';
  form.querySelectorAll('.is-invalid').forEach(elemento => elemento.classList.remove('is-invalid'));
  const formName = { 'aluno-form': 'aluno', 'curso-form': 'curso', 'matricula-form': 'matrícula' }[formId];
  document.getElementById(`${formId}-title`).textContent = `Novo ${formName}`;
  form.querySelector('[data-cancel]')?.classList.add('d-none');
  if (formId === 'matricula-form') atualizarResumoCurso();
  if (formId === 'curso-form') recalcularVagasCurso();
}
function edit(formId, record, title) {
  const form = document.getElementById(formId);
  Object.entries(record).forEach(([key, value]) => {
    if (!form.elements[key]) return;
    const campo = form.elements[key];
    if (campo instanceof HTMLSelectElement && campo.multiple) [...campo.options].forEach(option => { option.selected = Array.isArray(value) && value.includes(option.value); });
    else campo.value = value;
  });
  if (formId === 'aluno-form') {
    document.getElementById('aluno-idade').value = idadeEm(form.elements.data_nascimento.value);
    atualizarErro(document.getElementById('aluno-cpf'), !cpfValido(form.elements.cpf.value));
    const idade = idadeNumero(form.elements.data_nascimento.value);
    atualizarErro(document.getElementById('aluno-nascimento'), idade !== null && idade < 16);
  }
  document.getElementById(`${formId}-title`).textContent = `Editar ${title}`;
  if (formId === 'matricula-form') { atualizarResumoCurso(); form.elements.turno.value = record.turno || ''; atualizarResumoCurso(); }
  if (formId === 'curso-form') recalcularVagasCurso();
  form.querySelector('[data-cancel]').classList.remove('d-none');
  const secao = { 'aluno-form': 'alunos-pane', 'curso-form': 'cursos-pane', 'matricula-form': 'matriculas-pane' }[formId];
  navegarPara(secao);
}
for (const [entity, formId] of Object.entries(formIds)) {
  const form = document.getElementById(formId);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (entity === 'alunos') {
      const cpfInput = document.getElementById('aluno-cpf');
      const nascimentoInput = document.getElementById('aluno-nascimento');
      const cpfOk = cpfValido(cpfInput.value);
      const idade = idadeNumero(nascimentoInput.value);
      const idadeOk = idade === null || idade >= 16;
      atualizarErro(cpfInput, !cpfOk);
      atualizarErro(nascimentoInput, !idadeOk);
      if (!cpfOk) { cpfInput.focus(); return; }
      if (!idadeOk) { nascimentoInput.focus(); return; }
    }
    const data = formData(form), id = data.id; delete data.id;
    try {
      await api(`/api/${entity}${id ? `/${encodeURIComponent(id)}` : ''}`, { method: id ? 'PUT' : 'POST', body: JSON.stringify(data) });
      resetForm(form); await refresh(); aviso('Registro salvo com sucesso.');
    } catch (error) { aviso(error.message, 'danger'); }
  });
  form.querySelector('[data-cancel]').addEventListener('click', () => resetForm(form));
}
document.getElementById('aluno-nascimento').addEventListener('input', event => {
  document.getElementById('aluno-idade').value = idadeEm(event.target.value);
  const idade = idadeNumero(event.target.value);
  atualizarErro(event.target, idade !== null && idade < 16);
});
document.getElementById('aluno-nascimento').addEventListener('invalid', event => {
  if (event.target.value) atualizarErro(event.target, true);
}, true);
document.getElementById('aluno-cpf').addEventListener('input', event => {
  const input = event.target;
  input.value = mascararCpf(input.value);
  const digitos = input.value.replace(/\D/g, '');
  atualizarErro(input, digitos.length === 11 && !cpfValido(input.value));
});
document.getElementById('aluno-cpf').addEventListener('blur', event => {
  if (event.target.value) atualizarErro(event.target, !cpfValido(event.target.value));
});
document.getElementById('aluno-cpf').addEventListener('invalid', event => atualizarErro(event.target, true), true);
document.getElementById('aluno-estado').addEventListener('input', event => {
  event.target.value = event.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2);
});
document.getElementById('emitir-certificado').addEventListener('click', imprimirCertificado);
document.getElementById('alunos-busca').addEventListener('input', event => {
  paginacaoAlunos.busca = event.target.value;
  paginacaoAlunos.pagina = 1;
  renderAlunosTable();
});
document.getElementById('alunos-filtro-turno').addEventListener('change', () => { paginacaoAlunos.pagina = 1; renderAlunosTable(); });
document.getElementById('alunos-filtro-status').addEventListener('change', () => { paginacaoAlunos.pagina = 1; renderAlunosTable(); });
document.getElementById('matricula-curso').addEventListener('change', atualizarResumoCurso);
document.getElementById('matricula-turno').addEventListener('change', atualizarResumoCurso);
document.getElementById('matricula-aluno').addEventListener('change', atualizarResumoAluno);
document.getElementById('curso-turnos').addEventListener('change', recalcularVagasCurso);
document.getElementById('curso-vagas-turno').addEventListener('input', recalcularVagasCurso);
document.querySelectorAll('[data-view]').forEach(control => control.addEventListener('click', event => {
  event.preventDefault();
  navegarPara(control.dataset.view);
}));
document.getElementById('mobile-menu').addEventListener('click', event => {
  const aberto = document.body.classList.toggle('top-nav-open');
  event.currentTarget.setAttribute('aria-expanded', String(aberto));
});
document.getElementById('sidebar-scrim').addEventListener('click', () => {
  document.body.classList.remove('top-nav-open');
  document.getElementById('mobile-menu').setAttribute('aria-expanded', 'false');
});
document.addEventListener('click', async event => {
  const pageButton = event.target.closest('[data-list-page]');
  if (pageButton) {
    const config = pageButton.dataset.listPage === 'alunos' ? paginacaoAlunos : paginacaoMatriculas;
    config.pagina = Number(pageButton.dataset.page);
    pageButton.dataset.listPage === 'alunos' ? renderAlunosTable() : renderMatriculasTable();
    return;
  }
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const { action, id } = button.dataset;
  if (action === 'print-certificado') { imprimirCertificado(id); return; }
  if (action === 'print-comprovante') { imprimirComprovante(id); return; }
  if (action === 'view-aluno') {
    const aluno = state.alunos.find(row => row.id === id);
    if (aluno) mostrarPerfil(aluno);
    return;
  }
  const map = {
    'edit-aluno': [state.alunos, 'aluno-form', 'aluno'], 'edit-curso': [state.cursos, 'curso-form', 'curso'],
    'edit-matricula': [state.matriculas, 'matricula-form', 'matrícula']
  };
  if (map[action]) { const [rows, formId, title] = map[action]; edit(formId, rows.find(row => row.id === id), title); return; }
  if (!action.startsWith('delete-')) return;
  const entity = action.slice('delete-'.length);
  if (!confirm('Excluir este registro? As matrículas relacionadas também serão removidas ao excluir aluno ou curso.')) return;
  try { await api(`/api/${entity === 'matricula' ? 'matriculas' : `${entity}s`}/${encodeURIComponent(id)}`, { method: 'DELETE' }); await refresh(); aviso('Registro excluído.'); }
  catch (error) { aviso(error.message, 'danger'); }
});
refresh().catch(error => aviso(error.message, 'danger'));
