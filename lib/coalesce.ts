/**
 * Junta chamadas iguais que acontecem ao mesmo tempo numa única requisição.
 * Quem chama enquanto uma já está em andamento recebe a mesma promessa. Com `rerun`, um pedido feito no meio
 * do caminho garante mais uma rodada no fim (para ler o que acabou de ser gravado), mas só uma, não N.
 */
export function coalesce<T>(fn: () => Promise<T>, opts: { rerun?: boolean } = {}): () => Promise<T> {
  let running: Promise<T> | null = null;
  let again = false;
  return () => {
    if (running) {
      if (opts.rerun) again = true;
      return running;
    }
    running = (async () => {
      let out: T;
      do {
        again = false;
        out = await fn();
      } while (again);
      return out;
    })().finally(() => {
      running = null;
    });
    return running;
  };
}
