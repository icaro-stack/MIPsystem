'use strict';

let usuarioAtual = null, csrfToken = '', tipoUsuario = 'produtor', agronomos = [], agronomoSelecionado = null;
let fazendas = [], planos = [], visitas = [], ocorrencias = [];
let fazendaEditandoId = null, planoEditandoId = null, visitaEditandoId = null, ocorrenciaEditandoId = null;
let conversas = [], conversaAtualId = null;

const el = id => document.getElementById(id);
const val = id => el(id)?.value?.trim() ?? '';
const set = (id, value) => { if (el(id)) el(id).value = value ?? ''; };
const txt = (id, value) => { if (el(id)) el(id).textContent = value ?? ''; };
const safe = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));

function statusBadge(status) {
    const s = String(status || '').toLowerCase();
    return `<span class="status-badge status-${safe(s)}">${safe(status)}</span>`;
}

function showToast(message, isError = false) {
    const container = el('toast-container');
    if (!container) { alert(message); return; }
    const toast = document.createElement('div');
    toast.className = `toast ${isError ? 'error' : ''}`;
    toast.textContent = message;
    container.append(toast);
    requestAnimationFrame(() => toast.classList.add('show'));
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 400);
    }, 3500);
}

async function api(acao, data = null) {
    const options = { credentials: 'same-origin', cache: 'no-store' };
    if (data) {
        options.method = 'POST';
        options.body = new URLSearchParams({ ...data, csrf: csrfToken });
    }
    const res = await fetch(`api.php?acao=${encodeURIComponent(acao)}`, options);
    let result;
    try {
        result = await res.json();
    } catch {
        throw new Error('Resposta inválida do servidor. Verifique o PHP.');
    }
    if (!res.ok || result.erro) throw new Error(result.erro || `Erro HTTP ${res.status}`);
    return result;
}

async function run(fn) {
    try {
        await fn();
    } catch (e) {
        showToast(e.message, true);
    }
}

function showSection(id) {
    if (!usuarioAtual && !['view-auth', 'view-agronomos', 'view-profile'].includes(id)) {
        showToast('Faça login para acessar.', true);
        id = 'view-auth';
    }
    document.querySelectorAll('.view-section').forEach(s => s.classList.toggle('active', s.id === id));
    window.scrollTo(0, 0);
}

function atualizarInterfaceAutenticada() {
    const link = document.querySelector('.btn-profile');
    if (link) {
        link.textContent = usuarioAtual ? `👤 ${usuarioAtual.nome.split(' ')[0]}` : 'Perfil / Entrar';
        link.onclick = e => {
            e.preventDefault();
            showSection(usuarioAtual ? 'view-user-profile' : 'view-auth');
        };
    }
    document.querySelectorAll('.navbar nav a:not(.btn-profile)').forEach(a => a.classList.toggle('disabled', !usuarioAtual));

    // Oculta botões de criação exclusivos de produtores quando logado como agrônomo
    const ehProdutor = usuarioAtual?.tipo === 'produtor';
    document.querySelectorAll('.only-produtor').forEach(btn => btn.classList.toggle('hidden', !ehProdutor));
}

function obterIniciais(nome) {
    return String(nome || 'US').split(' ').filter(Boolean).slice(0, 2).map(n => n[0]).join('').toUpperCase();
}

function atualizarPerfilUsuario() {
    if (!usuarioAtual) return;
    const tipo = usuarioAtual.tipo === 'agronomo' ? 'Engenheiro Agrônomo' : 'Produtor Rural';
    txt('userProfileName', usuarioAtual.nome);
    txt('userProfileType', tipo);
    txt('userInfoName', usuarioAtual.nome);
    txt('userInfoEmail', usuarioAtual.email);
    txt('userInfoType', tipo);
    txt('userAvatar', obterIniciais(usuarioAtual.nome));
}

function mudarModoAuth(modo) {
    el('loginForm').classList.toggle('hidden', modo !== 'login');
    el('cadastroForm').classList.toggle('hidden', modo === 'login');
    el('btnLoginMode').classList.toggle('active', modo === 'login');
    el('btnCadastroMode').classList.toggle('active', modo !== 'login');
}

function selecionarTipo(tipo) {
    tipoUsuario = tipo;
    document.querySelectorAll('.btn-type').forEach(b => b.classList.toggle('active', b.dataset.type === tipo));
    el('agronomoFields').classList.toggle('hidden', tipo !== 'agronomo');
}

async function realizarLogin(event) {
    event.preventDefault();
    await run(async () => {
        const result = await api('login', {
            tipo: tipoUsuario,
            email: val('loginEmail'),
            senha: val('loginSenha')
        });
        usuarioAtual = result.usuario;
        csrfToken = result.csrf;
        atualizarPerfilUsuario();
        atualizarInterfaceAutenticada();
        showToast('Login realizado com sucesso!');
        await carregarAgronomos();
        showSection('view-agronomos');
    });
}

async function realizarCadastro(event) {
    event.preventDefault();
    await run(async () => {
        const payload = {
            tipo: tipoUsuario,
            nome: val('cadNome'),
            email: val('cadEmail'),
            cpf: val('cadCpf'),
            telefone: val('cadTelefone'),
            senha: val('cadSenha')
        };
        if (tipoUsuario === 'agronomo') {
            payload.crea = val('cadCrea');
            payload.especialidade = val('cadEspecialidade');
            payload.uf = val('cadUf') || 'SP';
        }
        await api('cadastro', payload);
        showToast('Cadastro realizado. Faça login.');
        mudarModoAuth('login');
        set('loginEmail', payload.email);
    });
}

async function logout() {
    await run(async () => {
        await api('logout', {});
        usuarioAtual = null;
        csrfToken = '';
        fazendas = [];
        planos = [];
        visitas = [];
        ocorrencias = [];
        conversas = [];
        conversaAtualId = null;
        atualizarInterfaceAutenticada();
        showSection('view-auth');
        showToast('Você saiu da conta.');
    });
}

function togglePassword(id, button) {
    const input = el(id);
    input.type = input.type === 'password' ? 'text' : 'password';
    button.textContent = input.type === 'password' ? '👁' : '🙈';
}

function mascaraCPF(input) {
    let v = input.value.replace(/\D/g, '').slice(0, 11);
    v = v.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
    input.value = v;
}

function mascaraTelefone(input) {
    let v = input.value.replace(/\D/g, '').slice(0, 11);
    if (v.length > 2) v = `(${v.slice(0, 2)}) ${v.slice(2)}`;
    input.value = v;
}

// ============================================================================
// VITRINE E PERFIL DO AGRÔNOMO
// ============================================================================

async function carregarAgronomos() {
    agronomos = await api('agronomos');
    renderAgronomos();
}

function renderAgronomos(lista = agronomos) {
    const grid = el('agronomosGrid');
    if (!grid) return;
    grid.innerHTML = lista.map(a => `
        <div class="agronomo-card">
            <div class="card-top">
                <div class="card-avatar">${safe(obterIniciais(a.nome))}</div>
                <div>
                    <h3 class="card-name">${safe(a.nome)}</h3>
                    <p class="card-specialty">${safe(a.especialidade)}</p>
                </div>
            </div>
            <div class="card-info">
                <p>📍 ${safe(a.estado)}</p>
                <p>📋 ${safe(a.crea)}</p>
            </div>
            <div class="card-actions">
                <button class="btn-view" onclick="verPerfil(${Number(a.id)})">Ver Perfil</button>
                <button class="btn-plan" onclick="abrirPlano(${Number(a.id)})">Solicitar Plano</button>
            </div>
        </div>
    `).join('');
    el('noResults')?.classList.toggle('hidden', lista.length !== 0);
}

function filtrarAgronomos() {
    const busca = val('searchInput').toLowerCase(), uf = val('stateFilter'), esp = val('specialtyFilter');
    renderAgronomos(agronomos.filter(a =>
        (`${a.nome} ${a.especialidade}`.toLowerCase().includes(busca)) &&
        (!uf || a.estado === uf) &&
        (!esp || a.especialidade === esp)
    ));
}

function verPerfil(id) {
    const a = agronomos.find(x => Number(x.id) === Number(id));
    if (!a) return;
    agronomoSelecionado = a;
    [
        ['profileName', a.nome],
        ['profileSpecialty', a.especialidade],
        ['profileSpecialtyDetail', a.especialidade],
        ['profileCrea', a.crea],
        ['profileCreaDetail', a.crea],
        ['profileState', a.estado],
        ['profileDescription', a.descricao || 'Engenheiro Agrônomo habilitado para consultoria e manejo integrado de pragas.'],
        ['profileAvatar', obterIniciais(a.nome)]
    ].forEach(([id, v]) => txt(id, v));
    showSection('view-profile');
}

// ============================================================================
// CHAT INTEGRADO AO BANCO DE DADOS
// ============================================================================

async function carregarConversas() {
    await run(async () => {
        conversas = await api('conversas');
        const select = el('chatConversaSelect');
        if (select) {
            if (!conversas.length) {
                select.innerHTML = '<option value="">Nenhuma conversa iniciada</option>';
                el('chatMessages').innerHTML = '<div class="message received">Inicie uma conversa pelo perfil de um agrônomo na vitrine.</div>';
                txt('chatAgronomoNome', 'Sem conversas ativas');
                return;
            }
            select.innerHTML = conversas.map(c =>
                `<option value="${Number(c.id_conversa)}">${safe(c.contato_nome)} (${safe(c.contato_detalhe || '')})</option>`
            ).join('');
            if (!conversaAtualId || !conversas.some(c => Number(c.id_conversa) === Number(conversaAtualId))) {
                conversaAtualId = Number(conversas[0].id_conversa);
            }
            select.value = String(conversaAtualId);
            await selecionarConversa(conversaAtualId);
        }
    });
}

async function selecionarConversa(idConv) {
    conversaAtualId = Number(idConv);
    const conv = conversas.find(c => Number(c.id_conversa) === conversaAtualId);
    if (conv) txt('chatAgronomoNome', `Conversa com ${conv.contato_nome}`);
    await carregarMensagens();
}

async function carregarMensagens() {
    if (!conversaAtualId) return;
    await run(async () => {
        const msgs = await api(`mensagens&id_conversa=${conversaAtualId}`);
        const box = el('chatMessages');
        const meuTipo = usuarioAtual.tipo === 'produtor' ? 'FAZENDEIRO' : 'AGRONOMO';
        if (!msgs.length) {
            box.innerHTML = '<div class="message received">Envie a primeira mensagem para iniciar o atendimento técnico.</div>';
            return;
        }
        box.innerHTML = msgs.map(m => `
            <div class="message ${m.remetente === meuTipo ? 'sent' : 'received'}">
                <div>${safe(m.mensagem)}</div>
                <small style="display:block;font-size:11px;opacity:0.75;margin-top:4px;">${safe(m.data_envio)}</small>
            </div>
        `).join('');
        box.scrollTop = box.scrollHeight;
    });
}

async function abrirChatDoAgronomo() {
    if (!agronomoSelecionado) return;
    if (!usuarioAtual) {
        showToast('Faça login para conversar com o agrônomo.', true);
        showSection('view-auth');
        return;
    }
    if (usuarioAtual.tipo !== 'produtor') {
        showToast('Apenas produtores podem iniciar novas conversas pela vitrine.', true);
        return;
    }
    await run(async () => {
        const res = await api('iniciar_conversa', { id_agronomo: agronomoSelecionado.id });
        conversaAtualId = Number(res.id_conversa);
        showSection('view-chat');
        await carregarConversas();
    });
}

async function enviarMensagem() {
    const texto = val('chatInput');
    if (!texto || !conversaAtualId) return;
    await run(async () => {
        await api('enviar_mensagem', { id_conversa: conversaAtualId, mensagem: texto });
        set('chatInput', '');
        await carregarMensagens();
    });
}

// ============================================================================
// SOLICITAÇÃO RÁPIDA DE PLANO (VITRINE -> BANCO)
// ============================================================================

function abrirPlano(id) {
    const a = agronomos.find(x => Number(x.id) === Number(id));
    if (!a) return;
    agronomoSelecionado = a;
    if (!usuarioAtual) {
        showToast('Faça login para solicitar um plano.', true);
        showSection('view-auth');
        return;
    }
    if (usuarioAtual.tipo !== 'produtor') {
        showToast('Somente produtores podem solicitar planos.', true);
        return;
    }
    run(async () => {
        await carregarFazendas();
        if (!fazendas.length) throw new Error('Cadastre uma fazenda antes de solicitar um plano.');
        txt('modalAgronomoNome', a.nome);
        options('planoRapidoFazenda', fazendas.map(f => ({ id: f.id_fazenda, nome: `${f.nome_fazenda} (${f.area_total} ha)` })), x => x.nome);
        set('planoRapidoValor', '');
        set('planoRapidoVisitas', '4');
        set('planoRapidoDescricao', '');
        abrir('planModal');
    });
}

function abrirPlanoDoAgronomo() {
    if (agronomoSelecionado) abrirPlano(agronomoSelecionado.id);
}

function fecharModal(event) {
    if (!event || event.target === el('planModal')) el('planModal').classList.remove('show');
}

async function enviarSolicitacaoPlano(event) {
    event.preventDefault();
    if (!agronomoSelecionado) return;
    await run(async () => {
        await api('planos', {
            operacao: 'create',
            id_fazenda: val('planoRapidoFazenda'),
            id_agronomo: agronomoSelecionado.id,
            valor: val('planoRapidoValor'),
            quantidade_visitas: val('planoRapidoVisitas'),
            periodicidade_visita: 'Mensal',
            data_inicio: new Date().toISOString().slice(0, 10),
            descricao: val('planoRapidoDescricao'),
            status: 'NEGOCIACAO'
        });
        fecharModal();
        showToast('Solicitação de plano registrada no banco de dados!');
        showSection('view-crud-planos');
        await renderPlanos();
    });
}

// ============================================================================
// HELPERS DE MODAIS E SELECTS
// ============================================================================

function abrir(id) { el(id).classList.add('show'); }
function fechar(id, event) { if (!event || event.target === el(id)) el(id).classList.remove('show'); }
function fecharModalFazenda(e) { fechar('modalCrudFazenda', e); }
function fecharModalPlano(e) { fechar('modalCrudPlano', e); }
function fecharModalVisita(e) { fechar('modalCrudVisita', e); }
function fecharModalOcorrencia(e) { fechar('modalCrudOcorrencia', e); }

function options(id, items, makeLabel) {
    const target = el(id);
    if (target) {
        target.innerHTML = '<option value="">Selecione...</option>' +
            items.map(x => `<option value="${Number(x.id)}">${safe(makeLabel(x))}</option>`).join('');
    }
}

// ============================================================================
// CRUD FAZENDAS
// ============================================================================

async function carregarFazendas() {
    fazendas = await api('fazendas');
    return fazendas;
}

async function renderFazendas() {
    await run(async () => {
        await carregarFazendas();
        const ehProdutor = usuarioAtual?.tipo === 'produtor';
        el('tabelaFazendasBody').innerHTML = fazendas.map(f => `
            <tr>
                <td>${f.id_fazenda}</td>
                <td>${safe(f.nome_fazenda)}</td>
                <td>${safe(f.municipio)}/${safe(f.uf)}</td>
                <td>${safe(f.area_total)}</td>
                <td>${statusBadge(f.status)}</td>
                <td>${ehProdutor ? `
                    <button class="btn-edit" onclick="editarFazenda(${f.id_fazenda})">Editar</button>
                    <button class="btn-delete" onclick="excluirFazenda(${f.id_fazenda})">Excluir</button>
                ` : '<span style="color:var(--texto-mutado);font-size:12px;">Somente leitura</span>'}</td>
            </tr>
        `).join('');
    });
}

function abrirModalFazenda() {
    fazendaEditandoId = null;
    ['fazendaNome', 'fazendaMunicipio', 'fazendaUf', 'fazendaArea'].forEach(x => set(x, ''));
    set('fazendaStatus', 'ATIVA');
    txt('tituloModalFazenda', 'Cadastrar Fazenda');
    abrir('modalCrudFazenda');
}

function editarFazenda(id) {
    const f = fazendas.find(x => Number(x.id_fazenda) === id);
    if (!f) return;
    fazendaEditandoId = id;
    set('fazendaNome', f.nome_fazenda);
    set('fazendaMunicipio', f.municipio);
    set('fazendaUf', f.uf);
    set('fazendaArea', f.area_total);
    set('fazendaStatus', f.status);
    txt('tituloModalFazenda', 'Editar Fazenda');
    abrir('modalCrudFazenda');
}

async function salvarFazenda(event) {
    event.preventDefault();
    await run(async () => {
        await api('fazendas', {
            operacao: fazendaEditandoId ? 'update' : 'create',
            id: fazendaEditandoId || '',
            nome: val('fazendaNome'),
            municipio: val('fazendaMunicipio'),
            uf: val('fazendaUf').toUpperCase(),
            area: val('fazendaArea'),
            status: val('fazendaStatus')
        });
        fecharModalFazenda();
        showToast('Fazenda salva.');
        await renderFazendas();
    });
}

async function excluirFazenda(id) {
    if (!confirm('Excluir esta fazenda?')) return;
    await run(async () => {
        await api('fazendas', { operacao: 'delete', id });
        showToast('Fazenda excluída.');
        await renderFazendas();
    });
}

// ============================================================================
// CRUD PLANOS DE MANEJO
// ============================================================================

async function carregarPlanos() {
    planos = await api('planos');
    return planos;
}

async function renderPlanos() {
    await run(async () => {
        await carregarPlanos();
        const ehProdutor = usuarioAtual?.tipo === 'produtor';
        el('tabelaPlanosBody').innerHTML = planos.map(p => `
            <tr>
                <td>${p.id_plano}</td>
                <td>${safe(p.nome_fazenda)}</td>
                <td>${safe(ehProdutor ? p.nome_agronomo : p.nome_produtor)}</td>
                <td>R$ ${safe(p.valor)}</td>
                <td>${p.quantidade_visitas}</td>
                <td>${statusBadge(p.status)}</td>
                <td>
                    <button class="btn-edit" onclick="editarPlano(${p.id_plano})">${ehProdutor ? 'Editar' : 'Alterar Status'}</button>
                    ${ehProdutor ? `<button class="btn-delete" onclick="excluirPlano(${p.id_plano})">Excluir</button>` : ''}
                </td>
            </tr>
        `).join('');
    });
}

async function abrirModalPlano() {
    await run(async () => {
        await Promise.all([carregarFazendas(), carregarAgronomos()]);
        if (!fazendas.length) throw new Error('Cadastre uma fazenda primeiro.');
        if (!agronomos.length) throw new Error('Cadastre um agrônomo primeiro.');
        planoEditandoId = null;
        options('planoNomeFazenda', fazendas.map(f => ({ id: f.id_fazenda, nome: f.nome_fazenda })), x => x.nome);
        options('planoNomeAgronomo', agronomos, x => x.nome);
        set('planoValor', '');
        set('planoQtdVisitas', '');
        set('planoStatus', 'NEGOCIACAO');
        set('planoDataInicio', new Date().toISOString().slice(0, 10));
        set('planoPeriodicidade', 'Mensal');
        txt('tituloModalPlano', 'Novo Plano de Manejo');
        abrir('modalCrudPlano');
    });
}

async function editarPlano(id) {
    await run(async () => {
        await Promise.all([carregarFazendas(), carregarAgronomos()]);
        const p = planos.find(x => Number(x.id_plano) === id);
        if (!p) return;
        planoEditandoId = id;
        options('planoNomeFazenda', fazendas.map(f => ({ id: f.id_fazenda, nome: f.nome_fazenda })), x => x.nome);
        options('planoNomeAgronomo', agronomos, x => x.nome);
        set('planoNomeFazenda', p.id_fazenda);
        set('planoNomeAgronomo', p.id_agronomo);
        set('planoValor', p.valor);
        set('planoQtdVisitas', p.quantidade_visitas);
        set('planoStatus', p.status);
        set('planoDataInicio', p.data_inicio);
        set('planoPeriodicidade', p.periodicidade_visita);
        txt('tituloModalPlano', 'Editar Plano');
        abrir('modalCrudPlano');
    });
}

async function salvarPlano(event) {
    event.preventDefault();
    await run(async () => {
        await api('planos', {
            operacao: planoEditandoId ? 'update' : 'create',
            id: planoEditandoId || '',
            id_fazenda: val('planoNomeFazenda'),
            id_agronomo: val('planoNomeAgronomo'),
            valor: val('planoValor'),
            quantidade_visitas: val('planoQtdVisitas'),
            status: val('planoStatus'),
            data_inicio: val('planoDataInicio'),
            periodicidade_visita: val('planoPeriodicidade')
        });
        fecharModalPlano();
        showToast('Plano salvo.');
        await renderPlanos();
    });
}

async function excluirPlano(id) {
    if (!confirm('Excluir este plano? Registros relacionados podem impedir a exclusão.')) return;
    await run(async () => {
        await api('planos', { operacao: 'delete', id });
        await renderPlanos();
        showToast('Plano excluído.');
    });
}

// ============================================================================
// CRUD VISITAS TÉCNICAS
// ============================================================================

async function carregarVisitas() {
    visitas = await api('visitas');
    return visitas;
}

async function renderVisitas() {
    await run(async () => {
        await carregarVisitas();
        el('tabelaVisitasBody').innerHTML = visitas.map(v => `
            <tr>
                <td>${v.id_visita}</td>
                <td>${safe(v.nome_fazenda)} (Plano ${v.id_plano})</td>
                <td>${safe(v.data_agendada)}</td>
                <td>${safe(v.diagnostico)}</td>
                <td>${statusBadge(v.status)}</td>
                <td>
                    <button class="btn-edit" onclick="editarVisita(${v.id_visita})">Editar</button>
                    <button class="btn-delete" onclick="excluirVisita(${v.id_visita})">Excluir</button>
                </td>
            </tr>
        `).join('');
    });
}

async function abrirModalVisita() {
    await run(async () => {
        await carregarPlanos();
        if (!planos.length) throw new Error('Nenhum plano encontrado.');
        visitaEditandoId = null;
        options('visitaPlano', planos.map(p => ({ id: p.id_plano, nome: p.nome_fazenda })), x => `Plano ${x.id} - ${x.nome}`);
        set('visitaData', '');
        set('visitaDiagnostico', '');
        set('visitaStatus', 'AGENDADA');
        txt('tituloModalVisita', 'Agendar Visita Técnica');
        abrir('modalCrudVisita');
    });
}

async function editarVisita(id) {
    await run(async () => {
        await carregarPlanos();
        const v = visitas.find(x => Number(x.id_visita) === id);
        if (!v) return;
        visitaEditandoId = id;
        options('visitaPlano', planos.map(p => ({ id: p.id_plano, nome: p.nome_fazenda })), x => `Plano ${x.id} - ${x.nome}`);
        set('visitaPlano', v.id_plano);
        set('visitaData', v.data_agendada.slice(0, 10));
        set('visitaDiagnostico', v.diagnostico);
        set('visitaStatus', v.status);
        txt('tituloModalVisita', 'Editar Visita');
        abrir('modalCrudVisita');
    });
}

async function salvarVisita(event) {
    event.preventDefault();
    await run(async () => {
        await api('visitas', {
            operacao: visitaEditandoId ? 'update' : 'create',
            id: visitaEditandoId || '',
            id_plano: val('visitaPlano'),
            data_agendada: val('visitaData'),
            diagnostico: val('visitaDiagnostico'),
            status: val('visitaStatus')
        });
        fecharModalVisita();
        showToast('Visita salva.');
        await renderVisitas();
    });
}

async function excluirVisita(id) {
    if (!confirm('Excluir visita?')) return;
    await run(async () => {
        await api('visitas', { operacao: 'delete', id });
        await renderVisitas();
        showToast('Visita excluída.');
    });
}

// ============================================================================
// CRUD OCORRÊNCIAS DA LAVOURA
// ============================================================================

async function carregarOcorrencias() {
    ocorrencias = await api('ocorrencias');
    return ocorrencias;
}

async function renderOcorrencias() {
    await run(async () => {
        await carregarOcorrencias();
        const ehProdutor = usuarioAtual?.tipo === 'produtor';
        el('tabelaOcorrenciasBody').innerHTML = ocorrencias.map(o => `
            <tr>
                <td>${o.id_ocorrencia}</td>
                <td>${safe(o.nome_fazenda)}</td>
                <td>${safe(o.data_abertura)}</td>
                <td>${safe(o.descricao)}</td>
                <td>${statusBadge(o.status)}</td>
                <td>
                    <button class="btn-edit" onclick="editarOcorrencia(${o.id_ocorrencia})">Editar</button>
                    ${ehProdutor ? `<button class="btn-delete" onclick="excluirOcorrencia(${o.id_ocorrencia})">Excluir</button>` : ''}
                </td>
            </tr>
        `).join('');
    });
}

async function abrirModalOcorrencia() {
    await run(async () => {
        await carregarPlanos();
        if (!planos.length) throw new Error('Cadastre um plano primeiro.');
        ocorrenciaEditandoId = null;
        options('ocorrenciaFazenda', planos.map(p => ({ id: p.id_plano, nome: p.nome_fazenda })), x => `Plano ${x.id} - ${x.nome}`);
        set('ocorrenciaDescricao', '');
        set('ocorrenciaStatus', 'ABERTA');
        txt('tituloModalOcorrencia', 'Registrar Ocorrência');
        abrir('modalCrudOcorrencia');
    });
}

async function editarOcorrencia(id) {
    await run(async () => {
        await carregarPlanos();
        const o = ocorrencias.find(x => Number(x.id_ocorrencia) === id);
        if (!o) return;
        ocorrenciaEditandoId = id;
        options('ocorrenciaFazenda', planos.map(p => ({ id: p.id_plano, nome: p.nome_fazenda })), x => `Plano ${x.id} - ${x.nome}`);
        set('ocorrenciaFazenda', o.id_plano);
        set('ocorrenciaDescricao', o.descricao);
        set('ocorrenciaStatus', o.status);
        txt('tituloModalOcorrencia', 'Editar Ocorrência');
        abrir('modalCrudOcorrencia');
    });
}

async function salvarOcorrencia(event) {
    event.preventDefault();
    await run(async () => {
        await api('ocorrencias', {
            operacao: ocorrenciaEditandoId ? 'update' : 'create',
            id: ocorrenciaEditandoId || '',
            id_plano: val('ocorrenciaFazenda'),
            descricao: val('ocorrenciaDescricao'),
            status: val('ocorrenciaStatus')
        });
        fecharModalOcorrencia();
        showToast('Ocorrência salva.');
        await renderOcorrencias();
    });
}

async function excluirOcorrencia(id) {
    if (!confirm('Excluir ocorrência?')) return;
    await run(async () => {
        await api('ocorrencias', { operacao: 'delete', id });
        await renderOcorrencias();
        showToast('Ocorrência excluída.');
    });
}

// ============================================================================
// RELATÓRIOS (VIEWS BD II)
// ============================================================================

async function renderRelatorios() {
    await run(async () => {
        const dados = await api('relatorios');
        const box = el('relatorioConteudo');
        if (!dados.length) {
            box.textContent = 'Nenhum registro encontrado.';
            return;
        }
        const keys = Object.keys(dados[0]);
        box.innerHTML = `
            <div style="overflow-x:auto">
                <table class="crud-table">
                    <thead><tr>${keys.map(k => `<th>${safe(k)}</th>`).join('')}</tr></thead>
                    <tbody>${dados.map(row => `<tr>${keys.map(k => `<td>${safe(row[k])}</td>`).join('')}</tr>`).join('')}</tbody>
                </table>
            </div>
        `;
    });
}

// ============================================================================
// BOOTSTRAP DA APLICAÇÃO
// ============================================================================

document.addEventListener('DOMContentLoaded', async () => {
    await run(async () => {
        const s = await api('sessao');
        if (s.autenticado) {
            usuarioAtual = s.usuario;
            csrfToken = s.csrf;
            atualizarPerfilUsuario();
            showSection('view-agronomos');
        } else {
            csrfToken = await initCsrf();
            showSection('view-auth');
        }
        atualizarInterfaceAutenticada();
        await carregarAgronomos();
    });
});

async function initCsrf() {
    const response = await api('token');
    return response.csrf;
}
