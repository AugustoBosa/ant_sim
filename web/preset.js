import { MAPS } from './mapas.js';

// Presets por URL (?colonias=2&noise=0.4): links do guia abrem o
// simulador já configurado. Só aceita chaves conhecidas com valor numérico e `mapa` com um id de MAPS;
// o resto é ignorado.
export const PARAMS = ['evaporation', 'deposit', 'sensor_angle', 'sensor_dist', 'turn', 'aggression', 'noise', 'drift'];
// n0x, n0y ... n3y: posição do ninho de cada colônia (células).
export const NEST_KEYS = [0, 1, 2, 3].flatMap((c) => [`n${c}x`, `n${c}y`]);
// Opções de ligar e desligar.
export const SWITCHES = ['crescimento', 'colisao', 'renasce', 'chuva', 'soldados'];
// gpu=1 liga o modo GPU.
const NUMBERS = ['gpu', 'colonias', 'formigas', 'vel', ...PARAMS, ...NEST_KEYS];

export function readPreset(search) {
  const q = new URLSearchParams(search);
  const out = {};
  for (const k of NUMBERS) {
    const v = q.get(k);
    if (v !== null && v.trim() !== '' && Number.isFinite(Number(v))) out[k] = Number(v);
  }
  for (const k of SWITCHES) if (q.has(k)) out[k] = q.get(k) !== '0';
  if (Object.hasOwn(MAPS, q.get('mapa') ?? '')) out.mapa = q.get('mapa');
  return out;
}

/** O que muda em `now` em relação a `base`: o link só leva o que não é o padrão. */
export const diff = (now, base) => Object.fromEntries(Object.entries(now).filter(([k, v]) => v !== base[k]));

// Monta a URL de um preset, para os links do guia e o botão "Copiar link".
export const presetUrl = (p) => `sim.html?${new URLSearchParams(Object.entries(p).map(([k, v]) => [k, typeof v === 'boolean' ? Number(v) : v]))}`;
