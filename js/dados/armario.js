/** Pequenas ligações deste navegador: a pasta de backups e a conta do Drive. */
const abrir = () => new Promise((resolver, rejeitar) => {
  const pedido = indexedDB.open('gestao-igreja', 1);
  pedido.onupgradeneeded = () => pedido.result.createObjectStore('ligacoes');
  pedido.onsuccess = () => resolver(pedido.result);
  pedido.onerror = () => rejeitar(pedido.error);
});

async function usar(modo, acao) {
  const db = await abrir();
  try {
    return await new Promise((resolver, rejeitar) => {
      const t = db.transaction('ligacoes', modo);
      const r = acao(t.objectStore('ligacoes'));
      t.oncomplete = () => resolver(r.result ?? null);
      t.onerror = () => rejeitar(t.error);
    });
  } finally {
    db.close();
  }
}

export const guardar = (chave, valor) => usar('readwrite', (l) => l.put(valor, chave));
export const ler = (chave) => usar('readonly', (l) => l.get(chave));
export const apagar = (chave) => usar('readwrite', (l) => l.delete(chave));
