import { consultar } from '../dados/base.js';
import {
  CIVIS, ESTADOS, SAIRAM, SEXOS, VINCULOS, apagarMembro, guardarMembro, listarMembros, nomeEstado, obterMembro,
  procurarParecidos, rotulosUsados,
} from '../dados/repositorio_membros.js';
import { obterOpcoes } from '../dados/repositorio_opcoes.js';
import { dataCurta, hoje, idade } from '../nucleo/datas.js';
import { avisar, el, perguntar } from '../nucleo/dom.js';
import { enderecoFoto, reduzirFoto } from '../nucleo/foto.js';
import { podeSair, vigiar } from '../nucleo/rascunho.js';
import { podeGerir } from '../nucleo/sessao.js';
import { ligacaoWhatsApp, mostrar as mostrarTelefone, normalizar } from '../nucleo/telefones.js';
import { arrumar, arrumarNome, simplificar } from '../nucleo/texto.js';
import { formulario } from './acesso.js';

const filtro = { texto: '', estado: 'presentes' };

/** A classificação vem da idade; a partir dos 18 anos não há nada a dizer. */
export function classificacao(nascimento) {
  if (!nascimento) return null;
  const anos = idade(nascimento);
  if (anos < 0 || anos > 17) return null;
  return anos <= 12 ? 'Criança' : 'Adolescente / Jovem';
}

export async function listaMembros(ir) {
  const membros = await listarMembros();
  for (const m of membros) m.busca = simplificar(m.nome);
  const linhas = el('ul', { class: 'linhas clicavel' });
  const total = el('p', { class: 'leve', role: 'status' });

  function desenhar() {
    const texto = simplificar(filtro.texto);
    const numeros = filtro.texto.replace(/\D/g, '');
    const vistos = membros.filter((m) => (filtro.estado === 'todos' || m.status === filtro.estado
      || (filtro.estado === 'presentes' && !SAIRAM.includes(m.status)))
      && (!texto || m.busca.includes(texto) || (numeros.length >= 3 && m.telefone?.includes(numeros))
        || (numeros && String(m.matricula) === filtro.texto.trim())));
    total.textContent = `${vistos.length} ${vistos.length === 1 ? 'pessoa' : 'pessoas'}`;
    linhas.replaceChildren(...(vistos.length ? vistos.map((m) => el('li', {},
      el('button', { type: 'button', onclick: () => ir.ver(m.id) },
        el('span', { class: 'nome' }, m.nome),
        el('span', { class: 'leve' }, classificacao(m.data_nascimento) ?? m.cargos ?? 'Sem cargo'),
        el('span', { class: 'leve' }, mostrarTelefone(m.telefone)),
        el('span', { class: 'leve' }, nomeEstado(m.status))))) : [
      el('li', { class: 'leve' }, membros.length
        ? 'Ninguém corresponde a esta pesquisa.'
        : podeGerir() ? 'Ainda não há membros. Adicione o primeiro.' : 'Ainda não há membros registados.')]));
  }
  desenhar();

  return [
    podeGerir() && el('div', { class: 'acoes' },
      el('button', { type: 'button', class: 'principal', onclick: ir.novo }, 'Cadastro de Membro')),
    el('div', { class: 'procura' },
      el('div', {}, el('label', { for: 'procurar' }, 'Procurar por nome, telefone ou matrícula'),
        el('input', { id: 'procurar', type: 'search', autocomplete: 'off', value: filtro.texto, oninput: (e) => { filtro.texto = e.target.value; desenhar(); } })),
      el('div', {}, el('label', { for: 'estado' }, 'Estado'),
        escolha('estado', [['presentes', 'Todos, menos quem saiu'], ...Object.entries(ESTADOS), ['todos', 'Todos']], filtro.estado, (v) => { filtro.estado = v; desenhar(); }))),
    total,
    linhas,
  ];
}

const escolha = (id, opcoes, valor, aoMudar) => el('select', { id, onchange: (e) => aoMudar?.(e.target.value) },
  opcoes.map(([v, nome]) => el('option', { value: v, selected: v === valor }, nome)));

const nomes = (lista) => lista.map((x) => x.nome).join(', ');

function foto(bytes, nome) {
  if (!bytes) return null;
  const endereco = enderecoFoto(bytes);
  return el('img', { class: 'foto', src: endereco, alt: `Foto de ${nome}`, onload: () => URL.revokeObjectURL(endereco) });
}

export async function verMembro(id, ir) {
  const [m, usar, congregacoes] = await Promise.all([obterMembro(id), obterOpcoes(), consultar('SELECT id FROM congregacoes WHERE ativo = 1')]);
  const campos = [
    ['Matrícula', m.matricula],
    ['Estado', nomeEstado(m.status)],
    ['Congregação', congregacoes.length > 1 ? m.congregacao : null],
    ['Nascimento', `${dataCurta(m.data_nascimento)} (${idade(m.data_nascimento)} anos)`],
    ['Classificação', classificacao(m.data_nascimento)],
    ['Sexo', SEXOS[m.sexo]],
    ['Estado civil', CIVIS[m.estado_civil]],
    ['Batismo nas águas', m.batismo_aguas ? (m.data_batismo ? `Sim, em ${dataCurta(m.data_batismo)}` : 'Sim, sem data') : 'Não'],
    ['Cargo Ministerial', nomes(m.cargos)],
    ['Lidera', nomes(m.departamentos)],
    ['Ministérios', usar.usar_ministerios ? nomes(m.ministerios) : null],
    ['Grupo ou célula', usar.usar_grupos ? m.grupo : null],
    ['Morada', m.morada],
    ['Telefone', mostrarTelefone(m.telefone)],
    ['E-mail', m.email],
    ...m.extras.map((e) => [e.rotulo, e.valor]),
    ['Registado em', dataCurta(m.data_cadastro)],
    ['Autorizou guardar os dados em', dataCurta(m.data_consentimento)],
  ].filter(([, v]) => v !== null && v !== undefined && v !== '');

  const familia = [
    ...m.vinculos.map((v) => [VINCULOS[v.tipo], v]),
    ...m.inversos.map((v) => [v.tipo === 'conjuge' ? 'Cônjuge' : ({ M: 'Filho', F: 'Filha' }[v.sexo] ?? 'Filho(a)'), v]),
  ];

  const apagar = async () => {
    const resposta = await perguntar({
      titulo: `Apagar a ficha de ${m.nome}?`,
      texto: 'Apaga a ficha, a foto, o histórico e as cartas desta pessoa, e não se pode desfazer. Se ela só saiu ou deixou de vir, mude antes o estado, por exemplo para Desligado ou Falecido.',
      opcoes: [{ nome: 'Cancelar', valor: '', principal: true }, { nome: 'Apagar ficha', valor: 'sim' }],
    });
    if (resposta !== 'sim') return;
    try {
      await apagarMembro(id);
      avisar('Ficha apagada.');
      await ir.lista();
    } catch (e) { avisar(e.message, true); }
  };

  return [
    el('button', { type: 'button', class: 'ligacao', onclick: ir.lista, 'data-inicio': true }, 'Voltar à lista'),
    el('section', { class: 'ficha' },
      foto(m.foto, m.nome),
      el('h2', {}, m.nome),
      el('div', { class: 'acoes' },
        podeGerir() && el('button', { type: 'button', class: 'principal', onclick: () => ir.editar(id) }, 'Alterar ficha'),
        m.telefone && el('a', { class: 'botao', href: ligacaoWhatsApp(m.telefone), target: '_blank', rel: 'noopener noreferrer' }, 'Abrir WhatsApp'),
        podeGerir() && el('button', { type: 'button', onclick: apagar }, 'Apagar ficha')),
      el('dl', {}, campos.flatMap(([n, v]) => [el('dt', {}, n), el('dd', {}, String(v))]))),
    (familia.length > 0 || m.responsavel_externo) && el('section', {},
      el('h2', {}, 'Vínculo familiar'),
      el('ul', { class: 'linhas familiares' },
        familia.map(([nome, v]) => el('li', {}, el('span', { class: 'leve ao-lado' }, nome),
          el('button', { type: 'button', class: 'ligacao', onclick: () => ir.ver(v.id) }, v.nome))),
        m.responsavel_externo && el('li', {}, el('span', { class: 'leve ao-lado' }, 'Responsável'), el('span', {}, m.responsavel_externo)))),
    el('section', {},
      el('h2', {}, 'Mudanças de estado'),
      el('ul', { class: 'linhas' }, m.historico.map((h) => el('li', {},
        el('span', {}, h.status_anterior ? `De ${nomeEstado(h.status_anterior)} para ${nomeEstado(h.status_novo)}` : `Registo como ${nomeEstado(h.status_novo)}`),
        el('span', { class: 'leve ao-lado' }, dataLocal(h.alterado_em)))))),
  ];
}

const dataLocal = (utc) => new Date(`${utc.replace(' ', 'T')}Z`).toLocaleDateString('pt-PT');

/** Opções ativas da lista, mais as que a ficha já usa mesmo que estejam desativadas. */
const opcoes = async (tabela, usadas) => (await consultar(
  `SELECT id, nome, ativo${tabela === 'cargos' ? ', exige_departamento' : ''} FROM ${tabela} ORDER BY ordem, nome COLLATE NOCASE`))
  .filter((o) => o.ativo || usadas.includes(o.id));

function grupoCaixas(titulo, nome, lista, marcadas, vazio) {
  return el('fieldset', { class: 'caixas' }, el('legend', {}, titulo),
    lista.length ? lista.map((o) => el('label', { class: 'opcao' },
      el('input', { type: 'checkbox', name: nome, value: o.id, checked: marcadas.includes(o.id) }), o.nome))
      : el('p', { class: 'leve' }, vazio));
}

/** Ficha para adicionar, alterar ou converter um visitante. */
export async function fichaMembro({ id, visitante }, ir) {
  const m = id ? await obterMembro(id) : {
    nome: visitante?.nome ?? '', telefone: visitante?.telefone ?? '', status: 'congregando', batismo_aguas: 0,
    data_cadastro: hoje(), cargos: [], departamentos: [], ministerios: [], extras: [], foto: null, vinculos: [], inversos: [],
  };
  const ids = (l) => l.map((x) => x.id);
  const [cargos, departamentos, ministerios, grupos, congregacoes, rotulos, usar, pessoas] = await Promise.all([
    opcoes('cargos', ids(m.cargos)), opcoes('departamentos', ids(m.departamentos)),
    opcoes('ministerios', ids(m.ministerios)), opcoes('grupos', [m.grupo_id]),
    opcoes('congregacoes', [m.congregacao_id]), rotulosUsados(), obterOpcoes(), listarMembros(),
  ]);

  const campo = (chave, nome, tipo = 'text', extra = {}) => el('div', {},
    el('label', { for: chave }, nome),
    el('input', { id: chave, type: tipo, value: m[chave] ?? '', autocomplete: 'off', ...extra }));

  // Foto
  let novaFoto;
  const vistaFoto = el('div', { class: 'vista-foto' });
  const mostrarFoto = (bytes) => {
    vistaFoto.replaceChildren(...[foto(bytes, m.nome || 'novo membro'),
      bytes && el('button', { type: 'button', class: 'pequeno', onclick: () => { novaFoto = null; form.dataset.mexido = '1'; mostrarFoto(null); } }, 'Tirar foto da ficha')].filter(Boolean));
  };
  mostrarFoto(m.foto);

  // Batismo: quem ainda não é batizado começa como Congregando
  let estadoEscolhido = !!id;
  const opcaoBatismo = (valor, nome) => el('label', { class: 'opcao' },
    el('input', { type: 'radio', name: 'batismo', value: valor, checked: !!m.batismo_aguas === (valor === 'sim') }), nome);
  const batismo = el('fieldset', {}, el('legend', {}, 'Batismo nas águas'),
    el('div', { class: 'acoes' }, opcaoBatismo('sim', 'Sim'), opcaoBatismo('nao', 'Não')));
  const batizado = () => batismo.querySelector(':checked')?.value === 'sim';
  const dataBatismo = campo('data_batismo', 'Data do batismo (opcional)', 'date', { max: hoje() });
  const estado = escolha('status', Object.entries(ESTADOS), m.status, () => { estadoEscolhido = true; });

  // Família: escolhe-se entre as fichas de adultos já registados
  const etiqueta = (p) => `${p.nome} (matrícula ${p.matricula})`;
  const adultos = pessoas.filter((p) => p.id !== id && idade(p.data_nascimento) >= 18);
  const candidatos = { pai: adultos.filter((p) => p.sexo === 'M'), mae: adultos.filter((p) => p.sexo === 'F'), conjuge: adultos };
  const semSexo = adultos.filter((p) => !p.sexo);
  const familiares = {};
  const campoFamiliar = (tipo) => {
    const atual = m.vinculos.find((x) => x.tipo === tipo) ?? (tipo === 'conjuge' ? m.inversos.find((x) => x.tipo === tipo) : null);
    familiares[tipo] = el('div', {}, el('label', { for: `v-${tipo}` }, VINCULOS[tipo]),
      el('input', { id: `v-${tipo}`, type: 'text', list: `l-${tipo}`, autocomplete: 'off', placeholder: 'Escreva o nome e escolha na lista', value: atual ? etiqueta(atual) : '' }),
      el('datalist', { id: `l-${tipo}` }, candidatos[tipo].map((p) => el('option', { value: etiqueta(p) }))));
    return familiares[tipo];
  };
  const responsavelExterno = campo('responsavel_externo', 'Responsável que não está registado (nome e contacto)');
  const notaSexo = el('p', { class: 'leve' }, `Não aparecem na lista por faltar o sexo na ficha: ${semSexo.slice(0, 5).map((p) => p.nome).join(', ')}${semSexo.length > 5 ? ` e mais ${semSexo.length - 5}` : ''}.`);
  const tituloFamilia = el('h3', {});
  const notaMenor = el('p', { class: 'nota' }, 'Tem menos de 18 anos. Indique pelo menos uma pessoa. Se os pais não estiverem registados na igreja, use o campo do responsável.');
  const notaFilhos = el('p', { class: 'leve' }, 'Os filhos ligam-se na ficha de cada filho e aparecem aqui sozinhos.');
  const civil = el('div', {}, el('label', { for: 'estado_civil' }, 'Estado civil'),
    escolha('estado_civil', [['', 'Por indicar'], ...Object.entries(CIVIS)], m.estado_civil ?? ''));
  const sexo = el('div', {}, el('label', { for: 'sexo' }, 'Sexo'),
    escolha('sexo', [...(m.sexo ? [] : [['', 'Escolha']]), ...Object.entries(SEXOS)], m.sexo ?? ''));
  const classe = el('div', {}, el('span', { class: 'etiqueta' }, 'Classificação'), el('strong', { class: 'classe', role: 'status' }));
  const menor = () => classificacao(form.querySelector('#data_nascimento').value) !== null;

  const congregacao = el('div', {}, el('label', { for: 'congregacao_id' }, 'Congregação'),
    escolha('congregacao_id', [...(m.congregacao_id ? [] : [['', 'Por indicar']]), ...congregacoes.map((c) => [c.id, c.nome])], m.congregacao_id ?? ''));
  const variasCongregacoes = congregacoes.length > 1;

  // Cargos: o departamento e o cargo da carteirinha dependem do que estiver marcado
  const caixaCargos = grupoCaixas('Cargo Ministerial', 'cargo', cargos, ids(m.cargos), 'A lista de cargos está vazia. Preencha-a em Configurações.');
  const caixaDepartamentos = grupoCaixas('Departamentos que lidera', 'departamento', departamentos, ids(m.departamentos),
    'A lista de departamentos está vazia. Preencha-a em Configurações.');
  const principal = el('select', { id: 'principal' });
  const zonaPrincipal = el('div', {}, el('label', { for: 'principal' }, 'Cargo que aparece na carteirinha'), principal);
  let escolhido = m.cargos.find((c) => c.principal)?.id;
  principal.addEventListener('change', () => { escolhido = principal.value; });

  const marcadas = (nome) => [...form.querySelectorAll(`[name=${nome}]:checked`)].map((c) => c.value);

  function ajustar() {
    dataBatismo.hidden = !batizado();
    if (!estadoEscolhido) estado.value = batizado() ? 'ativo' : 'congregando';
    const nascimento = form.querySelector('#data_nascimento').value;
    const crianca = menor();
    const casado = !crianca && !!nascimento && form.querySelector('#estado_civil').value === 'casado';
    civil.hidden = crianca;
    classe.hidden = !crianca;
    classe.querySelector('strong').textContent = crianca ? `${classificacao(nascimento)}, ${idade(nascimento)} anos` : '';
    tituloFamilia.textContent = crianca ? 'Pai, mãe ou responsável' : 'Vínculo familiar';
    // Nos adultos só há cônjuge, e só para quem é casado.
    tituloFamilia.hidden = zonaFamilia.hidden = !crianca && !casado;
    notaMenor.hidden = familiares.pai.hidden = familiares.mae.hidden = responsavelExterno.hidden = !crianca;
    notaSexo.hidden = !crianca || !semSexo.length;
    notaFilhos.hidden = familiares.conjuge.hidden = !casado;
    form.querySelector('label[for=telefone]').textContent = `Telefone ou WhatsApp${crianca ? ' (opcional)' : ''}`;
    const ligados = cargos.filter((c) => marcadas('cargo').includes(c.id));
    caixaDepartamentos.hidden = !ligados.some((c) => c.exige_departamento);
    zonaPrincipal.hidden = ligados.length < 2;
    if (!ligados.some((c) => c.id === escolhido)) escolhido = ligados[0]?.id;
    principal.replaceChildren(...ligados.map((c) => el('option', { value: c.id, selected: c.id === escolhido }, c.nome)));
  }

  // Campos extras
  const extras = el('div', { class: 'extras' });
  const linhaExtra = (e = { rotulo: '', valor: '' }) => {
    const linha = el('div', { class: 'extra' },
      el('input', { type: 'text', 'aria-label': 'Nome do campo', placeholder: 'Ex.: Profissão', list: 'rotulos', value: e.rotulo, autocomplete: 'off' }),
      el('input', { type: 'text', 'aria-label': 'Valor do campo', value: e.valor, autocomplete: 'off' }),
      el('button', { type: 'button', class: 'pequeno', onclick: () => { linha.remove(); form.dataset.mexido = '1'; } }, 'Tirar'));
    return linha;
  };
  extras.append(...m.extras.map(linhaExtra));

  const zonaFamilia = el('div', { class: 'familia' },
    notaMenor,
    el('div', { class: 'par' }, campoFamiliar('pai'), campoFamiliar('mae'), campoFamiliar('conjuge')),
    notaSexo,
    responsavelExterno,
    notaFilhos);

  const form = formulario([
    el('h3', {}, 'Dados Pessoais'),
    campo('nome', 'Nome completo', 'text', { 'data-inicio': true }),
    el('div', { class: 'par' }, campo('data_nascimento', 'Data de nascimento', 'date', { max: hoje(), min: '1900-01-01' }), sexo, civil, classe),
    el('div', {}, el('label', { for: 'foto' }, 'Foto (opcional)'), vistaFoto,
      el('input', {
        id: 'foto', type: 'file', accept: 'image/*',
        onchange: async (ev) => {
          const [f] = ev.target.files;
          if (!f) return;
          try { novaFoto = await reduzirFoto(f); mostrarFoto(novaFoto); } catch (e) { ev.target.value = ''; avisar(e.message, true); }
        },
      })),
    el('div', { class: 'par' }, batismo, dataBatismo),
    tituloFamilia,
    zonaFamilia,
    el('h3', {}, 'Contacto'),
    campo('morada', 'Morada (opcional)'),
    el('div', { class: 'par' }, campo('telefone', 'Telefone ou WhatsApp', 'tel', { value: mostrarTelefone(m.telefone) }),
      campo('email', 'E-mail (opcional)', 'email')),
    el('h3', {}, 'Situação Eclesiástica'),
    el('div', { class: 'par' }, el('div', {}, el('label', { for: 'status' }, 'Estado'), estado), variasCongregacoes && congregacao),
    caixaCargos,
    zonaPrincipal,
    caixaDepartamentos,
    usar.usar_ministerios && grupoCaixas('Ministérios', 'ministerio', ministerios, ids(m.ministerios), 'A lista de ministérios está vazia. Preencha-a em Configurações.'),
    usar.usar_grupos && el('div', {}, el('label', { for: 'grupo_id' }, 'Grupo ou célula'),
      escolha('grupo_id', [['', 'Nenhum'], ...grupos.map((g) => [g.id, g.nome])], m.grupo_id ?? '')),
    el('h3', {}, 'Outras informações'),
    extras,
    el('datalist', { id: 'rotulos' }, rotulos.map((r) => el('option', { value: r }))),
    el('div', { class: 'acoes' }, el('button', {
      type: 'button',
      onclick: () => { const l = linhaExtra(); extras.append(l); l.querySelector('input').focus(); },
    }, 'Adicionar campo')),
    campo('data_cadastro', 'Data de registo', 'date', { max: hoje() }),
    campo('data_consentimento', 'Autorizou guardar os seus dados em (opcional)', 'date', { max: hoje() }),
  ].filter(Boolean), visitante ? 'Converter em membro' : 'Guardar cadastro', async () => {
    const v = (c) => form.querySelector(`#${c}`).value;
    const data = (c, nome, obrigatoria) => {
      const no = form.querySelector(`#${c}`);
      // Uma data escrita a meio chega vazia: sem isto, perdia-se em silêncio.
      if (no.validity.badInput) throw new Error(`Complete a ${nome}.`);
      if (!no.value) {
        if (obrigatoria) throw new Error(`Escreva a ${nome}.`);
        return null;
      }
      if (no.value > hoje()) throw new Error(`A ${nome} está no futuro.`);
      if (no.value < '1900') throw new Error(`Confirme o ano da ${nome}.`);
      return no.value;
    };
    const dados = {
      id,
      visitanteId: visitante?.id,
      nome: arrumarNome(v('nome')),
      sexo: v('sexo') || null,
      data_nascimento: null,
      morada: arrumar(v('morada')) || null,
      telefone: null,
      email: v('email').trim() || null,
      batismo_aguas: batizado() ? 1 : 0,
      status: v('status'),
      grupo_id: usar.usar_grupos ? v('grupo_id') || null : m.grupo_id ?? null,
      congregacao_id: variasCongregacoes ? v('congregacao_id') || null : m.congregacao_id ?? congregacoes[0]?.id ?? null,
      estado_civil: null,
      responsavel_externo: null,
      vinculos: {},
      cargos: marcadas('cargo'),
      departamentos: caixaDepartamentos.hidden ? [] : marcadas('departamento'),
      ministerios: usar.usar_ministerios ? marcadas('ministerio') : ids(m.ministerios),
      foto: novaFoto,
    };
    if (!dados.nome) throw new Error('Escreva o nome completo.');
    dados.data_nascimento = data('data_nascimento', 'data de nascimento', true);
    if (!dados.sexo) throw new Error('Escolha o sexo.');
    const crianca = menor();
    dados.estado_civil = crianca ? null : v('estado_civil') || null;
    dados.responsavel_externo = crianca ? arrumar(v('responsavel_externo')) || null : null;
    if (!crianca) {
      // Quem cresce na igreja continua ligado aos pais, mesmo sem os campos na ficha.
      for (const x of m.vinculos) if (x.tipo !== 'conjuge') dados.vinculos[x.tipo] = x.id;
    }
    for (const tipo of crianca ? ['pai', 'mae'] : dados.estado_civil === 'casado' ? ['conjuge'] : []) {
      const escrito = arrumar(v(`v-${tipo}`));
      if (!escrito) continue;
      const parente = candidatos[tipo].find((p) => arrumar(etiqueta(p)) === escrito);
      if (!parente) throw new Error(`Em “${VINCULOS[tipo]}”, escolha uma pessoa da lista. ${crianca ? 'Se não estiver registada, use o campo do responsável.' : 'Se não estiver registada, deixe vazio.'}`);
      if (tipo !== 'conjuge' && parente.data_nascimento >= dados.data_nascimento) {
        throw new Error(`${parente.nome} não pode ser ${VINCULOS[tipo].toLowerCase()}: é mais novo(a).`);
      }
      if (Object.values(dados.vinculos).includes(parente.id)) throw new Error(`${parente.nome} está em dois lugares da família.`);
      dados.vinculos[tipo] = parente.id;
    }
    if (crianca && !dados.responsavel_externo && !Object.keys(dados.vinculos).length) {
      throw new Error('Indique o pai, a mãe ou um responsável.');
    }
    dados.telefone = normalizar(v('telefone'));
    if (!dados.telefone && !crianca) throw new Error('Escreva o telefone ou WhatsApp.');
    if (dados.email && !/^\S+@\S+\.\S+$/.test(dados.email)) throw new Error('Confirme o e-mail.');
    dados.data_batismo = batizado() ? data('data_batismo', 'data do batismo') : null;
    if (dados.data_batismo && dados.data_batismo < dados.data_nascimento) throw new Error('O batismo não pode ser antes do nascimento.');
    dados.data_cadastro = data('data_cadastro', 'data de registo', true);
    dados.data_consentimento = data('data_consentimento', 'data da autorização');
    dados.principal = dados.cargos.includes(escolhido) ? escolhido : dados.cargos[0];
    dados.extras = [...extras.children].map((l) => {
      const [rotulo, valor] = [...l.querySelectorAll('input')].map((i) => arrumar(i.value));
      if (!rotulo !== !valor) throw new Error('Em “Outras informações”, preencha o nome e o valor de cada campo.');
      return { rotulo, valor };
    }).filter((e) => e.rotulo);
    const vistos = new Set();
    for (const e of dados.extras) {
      if (vistos.has(simplificar(e.rotulo))) throw new Error(`O campo “${e.rotulo}” está repetido.`);
      vistos.add(simplificar(e.rotulo));
    }

    const parecidos = await procurarParecidos(dados);
    if (parecidos.length) {
      const resposta = await perguntar({
        titulo: 'Esta pessoa já está registada?',
        texto: 'Há fichas com o mesmo nome ou telefone. Numa família, é normal partilhar o telefone.',
        detalhes: parecidos.slice(0, 4).map((p) => [`Matrícula ${p.matricula}`, `${p.nome}, ${mostrarTelefone(p.telefone)}`]),
        opcoes: [{ nome: 'Voltar à ficha', valor: '', principal: true }, { nome: 'É outra pessoa, guardar', valor: 'sim' }],
      });
      if (resposta !== 'sim') return;
    }
    if (id && dados.batismo_aguas && !m.batismo_aguas && dados.status === 'congregando') {
      const resposta = await perguntar({
        titulo: 'Passar o estado a Ativo?',
        texto: `${dados.nome} passou a estar batizado(a), mas o estado ainda é Congregando.`,
        opcoes: [{ nome: 'Passar a Ativo', valor: 'sim', principal: true }, { nome: 'Manter Congregando', valor: 'nao' }],
      });
      if (!resposta) return;
      if (resposta === 'sim') dados.status = 'ativo';
    }
    const guardado = await guardarMembro(dados);
    avisar(visitante ? 'Visitante convertido em membro.' : 'Ficha guardada.');
    delete form.dataset.mexido;
    await ir.ver(guardado);
  });

  const campoNome = form.querySelector('#nome');
  campoNome.addEventListener('change', () => { campoNome.value = arrumarNome(campoNome.value); });
  form.addEventListener('change', ajustar);
  form.querySelector('#data_nascimento').addEventListener('input', ajustar);
  form.querySelector(':scope > .acoes:last-child').append(el('button', {
    type: 'button',
    onclick: async () => { if (await podeSair()) await (id ? ir.ver(id) : visitante ? ir.visitantes() : ir.lista()); },
  }, 'Cancelar'));
  ajustar();
  vigiar(form);
  return el('section', {}, el('h2', {}, id ? m.nome : visitante ? 'Converter visitante em membro' : 'Cadastro de Membro'), form);
}
