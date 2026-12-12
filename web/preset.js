// Presets por URL (?seed=3&colonias=2&noise=0.4&aba=experimento): links do guia abrem o
// simulador já configurado. Só aceita chaves conhecidas com valor numérico; o resto é ignorado.
export const PARAMS = ['evaporation', 'sensor_angle', 'sensor_dist', 'turn', 'aggression', 'noise', 'drift'];
const NUMBERS = ['seed', 'colonias', 'formigas', 'vel', ...PARAMS];

export function readPreset(search) {
  const q = new URLSearchParams(search);
  const out = {};
  for (const k of NUMBERS) {
    const v = q.get(k);
    if (v !== null && v.trim() !== '' && Number.isFinite(Number(v))) out[k] = Number(v);
  }
  if (q.has('crescimento')) out.crescimento = q.get('crescimento') !== '0';
  if (q.get('aba') === 'experimento') out.aba = 'experimento';
  return out;
}

// Monta a URL de um preset, para os links do guia.
export const presetUrl = (p) => `sim.html?${new URLSearchParams(Object.entries(p).map(([k, v]) => [k, typeof v === 'boolean' ? Number(v) : v]))}`;
