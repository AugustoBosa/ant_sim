// Perfis de comportamento: o que muda em relação ao padrão. Com 2 ou mais colônias, cada uma começa
// com um dos quatro primeiros, na ordem azul, laranja, verde-água e ocre.
export const PROFILES = {
  disciplinada: { name: 'Disciplinada', hint: 'Anda quase sem ruído, vira firme e a trilha dura mais.', set: { evaporation: 0.998, turn: 0.5, noise: 0.05 } },
  farejadora: { name: 'Farejadora', hint: 'Cheira longe e em ângulo fechado.', set: { deposit: 0.01, sensor_angle: 0.45, sensor_dist: 8 } },
  cautelosa: { name: 'Cautelosa', hint: 'Cheira perto e vira forte, sem largar a trilha.', set: { deposit: 0.012, sensor_dist: 3, turn: 0.6 } },
  teimosa: { name: 'Teimosa', hint: 'A trilha quase não evapora; demora a abandonar um caminho.', set: { evaporation: 0.999, deposit: 0.003, noise: 0.2 } },
  exploradora: { name: 'Exploradora', hint: 'Muito ruído e trilha curta: espalha mais e entrega menos.', set: { evaporation: 0.992, deposit: 0.008, noise: 0.4 } },
  equilibrada: { name: 'Equilibrada', hint: 'Os valores padrão, os mesmos de uma colônia só.', set: {} },
};
/** Perfil inicial da colônia `c` (0 a 3). */
export const startProfile = (c) => Object.keys(PROFILES)[c];
