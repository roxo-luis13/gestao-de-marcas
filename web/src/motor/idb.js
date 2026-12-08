// Armazenamento simples chave → valor no IndexedDB do navegador (funciona na tela e no worker).
const NOME = 'gestao-de-marcas';
const LOJA = 'kv';

function abrir() {
  return new Promise((ok, falha) => {
    const req = indexedDB.open(NOME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(LOJA);
    req.onsuccess = () => ok(req.result);
    req.onerror = () => falha(req.error);
  });
}

async function transacao(modo, fn) {
  const db = await abrir();
  try {
    return await new Promise((ok, falha) => {
      const tx = db.transaction(LOJA, modo);
      const req = fn(tx.objectStore(LOJA));
      tx.oncomplete = () => ok(req?.result);
      tx.onerror = () => falha(tx.error);
      tx.onabort = () => falha(tx.error);
    });
  } finally {
    db.close();
  }
}

export const idbLer = (chave) => transacao('readonly', (s) => s.get(chave));
export const idbGravar = (chave, valor) => transacao('readwrite', (s) => s.put(valor, chave));
export const idbApagar = (chave) => transacao('readwrite', (s) => s.delete(chave));
