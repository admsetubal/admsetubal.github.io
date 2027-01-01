/** Ponte entre os ecrãs e o SQLite. Os módulos usam só estas funções. */
let trabalhador;
let proximo = 1;
const pedidos = new Map();
const ouvintes = new Set();

export class ErroBase extends Error {
  constructor({ codigo, texto }) { super(texto); this.codigo = codigo; }
}

function falharTudo(texto) {
  for (const { rejeitar } of pedidos.values()) rejeitar(new ErroBase({ codigo: 'interno', texto }));
  pedidos.clear();
}

export function iniciar() {
  trabalhador = new Worker(new URL('./trabalhador.js', import.meta.url), { type: 'module' });
  trabalhador.onerror = () => falharTudo('A base de dados parou. Feche a app e abra-a de novo.');
  trabalhador.onmessage = ({ data: { id, resultado, erro } }) => {
    const pedido = pedidos.get(id);
    pedidos.delete(id);
    if (erro) pedido?.rejeitar(new ErroBase(erro));
    else pedido?.resolver(resultado);
  };
}

function pedir(comando, dados) {
  return new Promise((resolver, rejeitar) => {
    const id = proximo++;
    pedidos.set(id, { resolver, rejeitar });
    trabalhador.postMessage({ id, comando, dados });
  });
}

export const estado = () => pedir('estado');
export const criar = (senha) => pedir('criar', { senha });
export const abrir = (senha) => pedir('abrir', { senha });
export const fechar = () => pedir('fechar');
export const pessoas = () => pedir('pessoas');
export const entrar = (id, senha) => pedir('entrar', { id, senha });
export const bloquear = () => pedir('bloquear');
export const inspecionar = (bytes, senha) => pedir('inspecionar', { bytes, senha });
export const consultar = (sql, valores) => pedir('consultar', { sql, valores });
export const situacao = () => pedir('situacao');
export const exportar = () => pedir('exportar');
export const esquecerDrive = () => pedir('esquecerDrive');
export const registarBackup = (dados) => pedir('registarBackup', dados);
export const restaurar = (bytes, senha) => pedir('restaurar', { bytes, senha });
export const verificar = () => pedir('verificar');

async function mudar(comando, dados) {
  const resultado = await pedir(comando, dados);
  for (const f of ouvintes) f();
  return resultado;
}

export const alterar = (...instrucoes) => mudar('alterar', { instrucoes });
export const criarPrimeiraPessoa = (nome, senha) => mudar('criarPrimeiraPessoa', { nome, senha });
export const recuperarSenha = (id, mestra, senha) => mudar('recuperarSenha', { id, mestra, senha });
export const chaveRececao = () => pedir('chaveRececao');
export const receberLote = (dados) => mudar('receberLote', dados);
export const guardarPessoa = (dados) => mudar('guardarPessoa', dados);

/** Chama a função sempre que os dados mudam. */
export const aoAlterar = (f) => ouvintes.add(f);
