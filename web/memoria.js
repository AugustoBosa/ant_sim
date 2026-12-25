// Escolhas guardadas no navegador. Com o armazenamento bloqueado, só acessá-lo já lança erro: aí nada fica
// salvo, e a página segue com o padrão.
export function recall(key, where = 'localStorage') {
  try { return globalThis[where].getItem(key); } catch { return null; }
}
export function remember(key, value, where = 'localStorage') {
  try { globalThis[where].setItem(key, value); } catch { /* vale até recarregar */ }
}
