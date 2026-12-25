// Quantas formigas este aparelho aguenta: um teste rápido ao abrir e uma guarda que vigia os quadros depois.
const TARGET = 11; // ms por tick; o resto dos 16,7 ms do quadro fica para o navegador
const LIMIT = 14; // acima disso não dá 60 ticks por segundo
export const LEAST = 500; // formigas no total

/** n formigas levaram `ms` por tick: quantas cabem em TARGET, com 2 algarismos significativos. */
export function estimate(n, ms, max) {
  const fit = n * TARGET / Math.max(ms, 0.01), unit = 10 ** (Math.floor(Math.log10(fit)) - 1);
  return Math.max(LEAST, Math.min(max, Math.floor(fit / unit) * unit));
}

/** `tick(n, fresh)` roda 1 tick com n formigas (numa simulação nova se `fresh`) e devolve quantos ms levou. Cresce ×4
 *  até pesar, para um aparelho rápido não ser julgado por um teste leve demais. */
export async function measure(tick, from, max, clock = () => performance.now()) {
  await tick(from, true); // compila: pode levar mais que o teste inteiro, por isso o relógio começa depois
  const start = clock();
  while (clock() - start < 200) await tick(from, false); // o aparelho sai da economia de energia
  for (let n = from; ; n = Math.min(max, n * 4)) {
    await tick(n, true);
    const times = [];
    for (let i = 0; i < 9; i++) times.push(await tick(n, false));
    const ms = times.sort((a, b) => a - b)[4];
    if (ms > TARGET / 2 || n >= max || clock() - start > 1000) return estimate(n, ms, max);
  }
}

/** Recebe os ms por tick de cada quadro; devolve true após uns 30 quadros pesados. Um engasgo isolado não conta. */
export function createGuard() {
  let over = 0;
  return (ms) => {
    over = Math.max(0, over + (ms > LIMIT ? 1 : -1));
    if (over < 30) return false;
    over = 0;
    return true;
  };
}
