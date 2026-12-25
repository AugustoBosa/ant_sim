use std::f32::consts::{PI, TAU};

pub mod wasm;

pub const W: usize = 256;
pub const H: usize = 144;
const NEST_RADIUS: i32 = 4;
/// Com colisão, as formigas podem se sobrepor até esta distância do centro do ninho (bem além do disco do
/// ninho, para a entrada e a saída não formarem uma muralha).
const FREE_ZONE: f32 = 10.0;
/// Quem carrega comida há mais que isto (ticks) está perdido: para de marcar trilha de comida, senão as
/// formigas sem comida seguem o rastro dela em vez de achar comida de verdade.
const LOST_AGE: u32 = 200;
const FOOD_PER_CELL: u16 = 20;
/// Máximo numa célula: cabe no byte do mapa (3 + n). Comida largada pode passar de FOOD_PER_CELL.
const MAX_FOOD: u16 = 252;
const MAX_ANTS: usize = 5000;
/// Colônias por mapa. Cabe em `Cell::Nest(u8)` e nas paletas do render.
pub const MAX_COLONIES: usize = 4;
/// Ninhos por número de colônias, todos à mesma distância (~50 células) do centro do mapa,
/// onde nasce a comida: dá chance igual a todas. Com 2 mantém a posição de sempre (64).
const NESTS: [&[(i32, i32)]; MAX_COLONIES] = [
    &[(128, 72)],
    &[(64, 72), (192, 72)],
    &[(128, 22), (171, 97), (85, 97)],
    &[(91, 35), (165, 35), (91, 109), (165, 109)],
];
/// Com crescimento, a colônia só se reproduz com reserva para este número de ticks de custo.
const RESERVE_TICKS: f32 = 3000.0;
/// Abaixo disto o feromônio não conta como trilha (some no ruído da evaporação).
const TRAIL_MIN: f32 = 0.02;
/// Giro aleatório mínimo de quem não tem trilha para seguir.
const EXPLORE_NOISE: f32 = 0.35;
/// Na trilha, meia-volta só se o melhor sensor cheira menos que esta fração da posição atual:
/// com folga, para não travar virando em cada pico pequeno do campo.
const DOWNHILL: f32 = 0.4;
/// Giro máximo por tick em direção ao ninho de quem carrega comida (integração de caminho).
const HOME_PULL: f32 = 0.3;
/// Até quantas células à frente uma parede no rumo do ninho desliga a integração de caminho.
const WALL_LOOK: i32 = 40;
/// Ticks carregando comida depois dos quais a formiga se considera presa e usa o vetor do ninho mesmo com trilha.
const STUCK_AGE: u32 = 100;
/// Giro de cada tentativa de contornar a parede em que bateu (radianos).
const WALL_TURN: f32 = 0.3;
/// Na lama, a formiga anda um tick a cada tantos.
const MUD_SLOW: u64 = 3;
/// Na areia, sobra esta fração do feromônio a mais por tick.
const SAND_KEEP: f32 = 0.97;
/// No mato, o sensor alcança a metade, mas nunca menos que isto (células).
const GRASS_MIN: f32 = 2.0;
/// Nos espinhos, chance de morrer a cada tick.
const THORN_DEATH: f32 = 0.002;
/// Altura do relevo: `STEPS` unidades por célula, no máximo `HEIGHT_MAX`.
pub const STEPS: f32 = 8.0;
const HEIGHT_MAX: f32 = 200.0;
/// Inclinação (células de altura por célula andada) a partir da qual a formiga sobe a 1/2 e a 1/3 da
/// velocidade. Na descida, a primeira vale para o passo extra em metade dos ticks.
const SLOPE: f32 = 0.2;
const STEEP: f32 = 0.6;
/// Soldado: distância do ninho (células) e tempo fora (ticks) que o fazem voltar.
const PATROL_DIST: f32 = 40.0;
const PATROL_TICKS: u32 = 300;
/// Quanto a agressividade de um soldado vale mais que a da colônia.
const SOLDIER_AGGRESSION: f32 = 2.0;
/// Com o alarme no máximo, esta fração da colônia vira soldado.
const SOLDIER_SHARE: f32 = 0.3;
/// Alarme: quanto sobe por morte em combate e quanto sobra a cada tick.
const ALARM_STEP: f32 = 0.1;
const ALARM_KEEP: f32 = 0.998;
/// Com o renascimento ligado, cada célula de comida ganha uma porção a cada tantos ticks.
const REGROW_TICKS: u64 = 600;
/// Chuva: começa a cada RAIN_EVERY ticks, dura RAIN_TICKS e deixa RAIN_KEEP do feromônio por tick.
const RAIN_EVERY: u64 = 1500;
const RAIN_TICKS: u64 = 300;
const RAIN_KEEP: f32 = 0.5;

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Cell {
    Empty,
    Wall,
    Food(u16),
    /// Ninho da colônia indicada.
    Nest(u8),
}

/// Tipos de chão, um por célula, por baixo da comida. 0 é chão comum. Dentro do ninho nenhum vale.
pub const MUD: u8 = 1;
pub const SAND: u8 = 2;
pub const GRASS: u8 = 3;
pub const THORNS: u8 = 4;
const GROUND_MAX: u8 = THORNS;

#[derive(Clone, Copy, PartialEq)]
pub enum Brush {
    Erase,
    Wall,
    Food,
    /// Um tipo de chão, de `MUD` a `THORNS`.
    Ground(u8),
    /// Morro arredondado, mais largo que o pincel. Só levanta: repetir no mesmo lugar não o aumenta.
    Hill,
    /// Contrário do morro: rebaixa o que havia no começo da pincelada (ver `begin_stroke`). Tira altura de
    /// um morro e, no chão plano, cava um vale.
    Valley,
}

#[derive(Clone, Copy)]
pub struct Ant {
    pub x: f32,
    pub y: f32,
    pub dir: f32,
    pub carrying: bool,
    pub age: u32,
    pub colony: u8,
    /// Identidade estável: entra no sorteio de cada formiga, que não depende da ordem do vetor.
    pub id: u32,
    /// Erro (rad) do rumo que ela acha que leva ao ninho. Cresce a cada passo, zera no ninho.
    pub drift: f32,
    /// Soldado: não pega comida, patrulha perto do ninho e ataca mais. Só muda no próprio ninho.
    pub soldier: bool,
}

/// Como a formiga escolheu o rumo neste tick.
#[derive(Clone, Copy, PartialEq, Debug, Default)]
pub enum Course {
    /// Na lama, sem andar neste tick.
    #[default]
    Stuck,
    /// Nenhum sensor cheira nada: gira ao acaso.
    Explore,
    /// A trilha piora à frente: meia-volta.
    TurnBack,
    Left,
    Right,
    Straight,
}

/// Vetor do ninho (integração de caminho) neste tick.
#[derive(Clone, Copy, PartialEq, Debug, Default)]
pub enum Homing {
    #[default]
    Unused,
    /// Girou em direção ao ninho.
    Used,
    /// Há parede nesse rumo: não usou.
    Blocked,
}

/// O que aconteceu com o passo.
#[derive(Clone, Copy, PartialEq, Debug, Default)]
pub enum Step {
    #[default]
    Walked,
    /// Bateu na parede e girou para contorná-la.
    Wall,
    /// Bateu na borda do mapa e mudou de rumo.
    Border,
}

/// O que uma formiga leu e decidiu num tick, para a lupa do simulador.
#[derive(Clone, Copy, Debug, Default)]
pub struct Decision {
    /// Leituras dos sensores: esquerda, frente e direita. -1 é parede; infinito, o alvo à vista.
    pub sensors: [f32; 3],
    /// Até onde cada sensor chegou (células).
    pub reach: [f32; 3],
    /// O mesmo cheiro na posição dela.
    pub here: f32,
    pub course: Course,
    pub homing: Homing,
    pub step: Step,
    /// Deu um passo a mais na descida.
    pub ran: bool,
}

/// Hash de 32 bits (lowbias32): só inteiros, igual em CPU, WASM e shader.
pub fn hash32(mut x: u32) -> u32 {
    x ^= x >> 16;
    x = x.wrapping_mul(0x7feb_352d);
    x ^= x >> 15;
    x = x.wrapping_mul(0x846c_a68b);
    x ^ (x >> 16)
}

/// SplitMix64 (serial): só para o que acontece fora do passo das formigas, como a direção de
/// uma formiga que nasce. Determinístico e igual em nativo e WASM.
struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }

    /// Valor em [0, 1).
    fn f32(&mut self) -> f32 {
        (self.next() >> 40) as f32 / (1u64 << 24) as f32
    }
}

#[derive(Clone, Copy)]
struct Params {
    /// Fração do feromônio que sobra a cada tick.
    evaporation: f32,
    /// Queda da marca por tick de viagem: a formiga deposita exp(-deposit * idade).
    deposit: f32,
    sensor_angle: f32,
    sensor_dist: f32,
    turn: f32,
    noise: f32,
    /// Comida que cada formiga gasta da reserva por tick (só com crescimento ligado).
    upkeep: f32,
    /// Chance de atacar uma formiga inimiga na mesma célula. 0 desliga o combate.
    aggression: f32,
    /// Erro máximo (rad) somado por passo ao rumo do ninho: passeio aleatório, cresce com a raiz
    /// dos passos. 0 dá integração de caminho perfeita.
    drift: f32,
}

const DEFAULT_PARAMS: Params = Params {
    evaporation: 0.995,
    deposit: 0.005,
    sensor_angle: 0.6,
    sensor_dist: 5.0,
    turn: 0.35,
    noise: 0.15,
    upkeep: 0.0005,
    aggression: 0.0,
    drift: 0.06,
};

/// Perto de algum ninho, onde a colisão não vale.
fn in_free_zone(nests: &[(f32, f32)], x: f32, y: f32) -> bool {
    // Pelo centro da célula, para a zona valer igual para todas as formigas da mesma célula.
    let (x, y) = (x.floor() + 0.5, y.floor() + 0.5);
    nests
        .iter()
        .any(|&(nx, ny)| (x - nx).hypot(y - ny) <= FREE_ZONE)
}

/// Marca (`set`) ou libera a célula da formiga `n` na grade de ocupação; o ninho nunca é ocupado.
fn occupy(occ: &mut [u32], a: &Ant, nests: &[(f32, f32)], n: usize, set: bool) {
    let i = a.y as usize * W + a.x as usize;
    if !in_free_zone(nests, a.x, a.y) {
        if set {
            occ[i] = n as u32;
        } else if occ[i] == n as u32 {
            occ[i] = u32::MAX;
        }
    }
}

fn index(x: f32, y: f32) -> Option<usize> {
    (x >= 0.0 && y >= 0.0 && x < W as f32 && y < H as f32).then(|| y as usize * W + x as usize)
}

/// Uma colônia: ninho, parâmetros, feromônios próprios e placar.
struct Colony {
    nest: (f32, f32),
    params: Params,
    home: Vec<f32>,
    food: Vec<f32>,
    /// Depósitos do tick em curso; viram `home`/`food` no fim do tick.
    home_dep: Vec<f32>,
    food_dep: Vec<f32>,
    collected: u32,
    /// Comida entregue e ainda não gasta. Só é usada com crescimento ligado.
    store: f32,
    /// Alarme (0 a 1): sobe a cada morte em combate e cai aos poucos. Chama soldados.
    alarm: f32,
    /// O que o ninho cobriu ao ser movido (célula, conteúdo): volta ao mapa quando ele sai dali.
    under: Vec<(usize, Cell)>,
}

pub struct Sim {
    colonies: Vec<Colony>,
    cells: Vec<Cell>,
    /// Tipo de chão de cada célula, por baixo da comida.
    ground: Vec<u8>,
    /// Altura de cada célula, em 1/`STEPS` de célula. O chão plano é 0; um vale é negativo.
    height: Vec<i16>,
    /// `height` no começo da pincelada: arrastar o pincel não acumula altura.
    stroke: Vec<i16>,
    /// Onde a comida foi posta: é ali que ela renasce.
    source: Vec<bool>,
    ants: Vec<Ant>,
    rng: Rng,
    /// Semente de 32 bits do sorteio por formiga.
    seed: u32,
    next_id: u32,
    tick: u64,
    growth: bool,
    collision: bool,
    regrow: bool,
    rain: bool,
    soldiers: bool,
    /// Células onde houve morte em combate no último tick. Só para o desenho.
    fights: Vec<u32>,
}

impl Sim {
    pub fn new(seed: u64, ants: usize) -> Self {
        Self::with_colonies(seed, ants, 1)
    }

    /// `colonies` entre 1 e `MAX_COLONIES`; `ants` é o número por colônia.
    pub fn with_colonies(seed: u64, ants: usize, colonies: usize) -> Self {
        let nests = NESTS[colonies.clamp(1, MAX_COLONIES) - 1];
        let mut cells = vec![Cell::Empty; W * H];
        for (c, &(cx, cy)) in nests.iter().enumerate() {
            for dy in -NEST_RADIUS..=NEST_RADIUS {
                for dx in -NEST_RADIUS..=NEST_RADIUS {
                    if dx * dx + dy * dy <= NEST_RADIUS * NEST_RADIUS {
                        cells[(cy + dy) as usize * W + (cx + dx) as usize] = Cell::Nest(c as u8);
                    }
                }
            }
        }
        let mut sim = Sim {
            colonies: nests
                .iter()
                .map(|&(cx, cy)| Colony {
                    nest: (cx as f32, cy as f32),
                    params: DEFAULT_PARAMS,
                    home: vec![0.0; W * H],
                    food: vec![0.0; W * H],
                    home_dep: vec![0.0; W * H],
                    food_dep: vec![0.0; W * H],
                    collected: 0,
                    // Começa com a reserva-alvo: folga contra a fome, sem nascimentos de saída.
                    store: ants.min(MAX_ANTS) as f32 * DEFAULT_PARAMS.upkeep * RESERVE_TICKS,
                    alarm: 0.0,
                    under: Vec::new(),
                })
                .collect(),
            cells,
            ground: vec![0; W * H],
            height: vec![0; W * H],
            stroke: vec![0; W * H],
            source: vec![false; W * H],
            ants: Vec::new(),
            rng: Rng(seed),
            seed: hash32(seed as u32 ^ (seed >> 32) as u32),
            next_id: 0,
            tick: 0,
            growth: false,
            collision: false,
            regrow: false,
            rain: false,
            soldiers: false,
            fights: Vec::new(),
        };
        sim.set_ants(ants);
        sim
    }

    /// `n` formigas por colônia. As novas entram alternando as colônias,
    /// para nenhuma colônia agir sempre primeiro.
    pub fn set_ants(&mut self, n: usize) {
        let n = n.min(MAX_ANTS);
        for c in 0..self.colonies.len() {
            while self.ants_of(c) > n {
                // A comida de uma formiga removida conta como entregue.
                if self.remove_ant(c) {
                    self.colonies[c].collected += 1;
                }
            }
        }
        while (0..self.colonies.len()).any(|c| self.ants_of(c) < n) {
            for c in 0..self.colonies.len() {
                if self.ants_of(c) < n {
                    self.spawn(c);
                }
            }
        }
        // Uma reserva feita para mais formigas não pode virar nascimentos de graça.
        for c in &mut self.colonies {
            c.store = c.store.min(n as f32 * c.params.upkeep * RESERVE_TICKS);
        }
    }

    /// `n` formigas só na colônia indicada. Colônia inexistente é ignorada.
    pub fn set_colony_ants(&mut self, colony: usize, n: usize) {
        if colony >= self.colonies.len() {
            return;
        }
        let n = n.min(MAX_ANTS);
        while self.ants_of(colony) > n {
            if self.remove_ant(colony) {
                self.colonies[colony].collected += 1;
            }
        }
        while self.ants_of(colony) < n {
            self.spawn(colony);
        }
        let c = &mut self.colonies[colony];
        let target = n as f32 * c.params.upkeep * RESERVE_TICKS;
        // Antes do primeiro tick a colônia está nascendo: começa com a reserva-alvo, como em `with_colonies`.
        c.store = if self.tick == 0 {
            target
        } else {
            c.store.min(target)
        };
    }

    /// Liga ou desliga o crescimento: comida entregue vira formigas, e a fome mata.
    pub fn set_growth(&mut self, on: bool) {
        self.growth = on;
    }

    /// Liga ou desliga a colisão: duas formigas não ocupam a mesma célula (exceto dentro do ninho).
    pub fn set_collision(&mut self, on: bool) {
        self.collision = on;
    }

    /// Liga ou desliga o renascimento: a comida volta aos poucos onde foi posta.
    pub fn set_regrow(&mut self, on: bool) {
        self.regrow = on;
    }

    /// Liga ou desliga a chuva periódica, que lava os feromônios.
    pub fn set_rain(&mut self, on: bool) {
        self.rain = on;
    }

    /// Liga ou desliga os soldados. Desligados, toda formiga volta a buscar comida.
    pub fn set_soldiers(&mut self, on: bool) {
        self.soldiers = on;
        if !on {
            self.ants.iter_mut().for_each(|a| a.soldier = false);
        }
    }

    pub fn soldiers_of(&self, colony: usize) -> usize {
        self.ants
            .iter()
            .filter(|a| a.soldier && a.colony as usize == colony)
            .count()
    }

    /// No ninho, a formiga vira soldado se o alarme da colônia passa do limiar dela, fixo e sorteado
    /// pela seed (limiar de resposta, Bonabeau et al. 1996).
    fn enlists(&self, a: &Ant) -> bool {
        let limit = (hash32(self.seed ^ hash32(a.id ^ hash32(1))) >> 8) as f32 / 16_777_216.0;
        self.colonies[a.colony as usize].alarm * SOLDIER_SHARE > limit
    }

    /// Células onde houve morte em combate no último tick.
    pub fn fights(&self) -> &[u32] {
        &self.fights
    }

    /// Está chovendo neste tick.
    pub fn raining(&self) -> bool {
        self.rain && self.tick >= RAIN_EVERY && self.tick % RAIN_EVERY < RAIN_TICKS
    }

    /// Ticks até a chuva começar ou, se está chovendo, até ela parar.
    pub fn rain_change(&self) -> u64 {
        let t = self.tick % RAIN_EVERY;
        if self.raining() {
            RAIN_TICKS - t
        } else {
            RAIN_EVERY - t
        }
    }

    pub fn ground(&self, x: usize, y: usize) -> u8 {
        self.ground[y * W + x]
    }

    /// Troca o chão do mapa, um tipo por célula. Ignora tamanho errado; tipo inválido vira chão comum.
    pub fn set_ground(&mut self, ground: &[u8]) {
        if ground.len() == W * H {
            let valid = |&g: &u8| if g <= GROUND_MAX { g } else { 0 };
            self.ground = ground.iter().map(valid).collect();
        }
    }

    pub fn heights(&self) -> &[i16] {
        &self.height
    }

    /// Troca o relevo do mapa. Ignora tamanho errado.
    pub fn set_heights(&mut self, height: &[i16]) {
        if height.len() == W * H {
            let max = HEIGHT_MAX as i16;
            self.height = height.iter().map(|h| (*h).clamp(-max, max)).collect();
            self.begin_stroke();
        }
    }

    /// Começa uma pincelada: morro e vale contam a altura a partir do relevo de agora.
    pub fn begin_stroke(&mut self) {
        self.stroke.clone_from(&self.height);
    }

    /// Morro (`up`) ou vale arredondado, com a mesma forma.
    fn sculpt(&mut self, x: i32, y: i32, r: i32, up: bool) {
        let radius = 4.0 + 2.0 * r as f32;
        for py in 0..H {
            for px in 0..W {
                let d = (px as f32 - x as f32).hypot(py as f32 - y as f32) / radius;
                if d < 1.0 {
                    let h = radius * 0.375 * (1.0 + libm::cosf(d * PI)) * STEPS;
                    let (i, h) = (py * W + px, h.min(HEIGHT_MAX) as i16);
                    let (now, start) = (self.height[i], self.stroke[i]);
                    self.height[i] = if up {
                        now.max(start.min(0) + h)
                    } else {
                        now.min((start - h).max(-(HEIGHT_MAX as i16)))
                    };
                }
            }
        }
    }

    /// Inclinação à frente da formiga: positiva na subida.
    fn slope(&self, a: &Ant) -> f32 {
        let at = |i: usize| self.height[i] as f32 / STEPS;
        let (x, y) = (a.x + libm::cosf(a.dir) * 2.0, a.y + libm::sinf(a.dir) * 2.0);
        let here = at(a.y as usize * W + a.x as usize);
        index(x, y).map_or(0.0, |i| (at(i) - here) / 2.0)
    }

    /// Chão que age sobre quem está na célula: dentro do ninho, nenhum.
    fn footing(&self, i: usize) -> u8 {
        match self.cells[i] {
            Cell::Nest(_) => 0,
            _ => self.ground[i],
        }
    }

    pub fn ants_of(&self, colony: usize) -> usize {
        self.ants
            .iter()
            .filter(|a| a.colony as usize == colony)
            .count()
    }

    fn spawn(&mut self, colony: usize) {
        let (x, y) = self.colonies[colony].nest;
        let dir = self.rng.f32() * TAU;
        self.ants.push(Ant {
            x,
            y,
            dir,
            carrying: false,
            age: 0,
            colony: colony as u8,
            id: self.next_id,
            drift: 0.0,
            soldier: false,
        });
        self.next_id += 1;
    }

    /// Remove a última formiga da colônia. Devolve se ela carregava comida.
    fn remove_ant(&mut self, colony: usize) -> bool {
        match self.ants.iter().rposition(|a| a.colony as usize == colony) {
            Some(i) => self.ants.remove(i).carrying,
            None => false,
        }
    }

    /// Paga o custo das formigas. Com reserva acima do alvo nasce uma; com dívida morre uma.
    /// No máximo um nascimento ou uma morte por colônia a cada tick.
    fn grow(&mut self) {
        for c in 0..self.colonies.len() {
            let n = self.ants_of(c);
            let col = &mut self.colonies[c];
            // Soldados comem mais: a agressividade encarece cada formiga.
            let cost = n as f32 * col.params.upkeep * (1.0 + col.params.aggression);
            col.store -= cost;
            if col.store >= cost * RESERVE_TICKS + 1.0 && n < MAX_ANTS {
                col.store -= 1.0;
                self.spawn(c);
            } else if col.store < 0.0 && n > 0 {
                col.store += 1.0;
                if let Some(k) = self.ants.iter().rposition(|a| a.colony as usize == c) {
                    let a = self.ants.remove(k);
                    self.bury(&a);
                }
            }
        }
    }

    /// Muda o ninho da colônia para (x, y), levando o centro para dentro do mapa. Recusa (false) se
    /// encostar em outro ninho. Parede e comida cobertas pelo ninho voltam quando ele sai dali; o
    /// feromônio de "casa" da colônia é zerado, pois apontava para o ninho antigo.
    pub fn move_nest(&mut self, colony: usize, x: i32, y: i32) -> bool {
        if colony >= self.colonies.len() {
            return false;
        }
        let m = NEST_RADIUS + 1;
        let (x, y) = (x.clamp(m, W as i32 - 1 - m), y.clamp(m, H as i32 - 1 - m));
        let far = |(nx, ny): (f32, f32)| (nx - x as f32).hypot(ny - y as f32) > (2 * m) as f32;
        if !(0..self.colonies.len()).all(|c| c == colony || far(self.colonies[c].nest)) {
            return false;
        }
        for cell in &mut self.cells {
            if *cell == Cell::Nest(colony as u8) {
                *cell = Cell::Empty;
            }
        }
        for (i, cell) in std::mem::take(&mut self.colonies[colony].under) {
            self.cells[i] = cell;
        }
        let mut under = Vec::new();
        for dy in -NEST_RADIUS..=NEST_RADIUS {
            for dx in -NEST_RADIUS..=NEST_RADIUS {
                if dx * dx + dy * dy <= NEST_RADIUS * NEST_RADIUS {
                    let i = (y + dy) as usize * W + (x + dx) as usize;
                    under.push((i, self.cells[i]));
                    self.cells[i] = Cell::Nest(colony as u8);
                }
            }
        }
        let col = &mut self.colonies[colony];
        col.nest = (x as f32, y as f32);
        col.home.fill(0.0);
        col.home_dep.fill(0.0);
        col.under = under;
        // Quem estava sobre uma parede que voltou ficaria preso nela: vai para o ninho novo.
        for a in &mut self.ants {
            if self.cells[a.y as usize * W + a.x as usize] == Cell::Wall {
                (a.x, a.y) = (x as f32, y as f32);
            }
        }
        true
    }

    pub fn paint(&mut self, x: i32, y: i32, r: i32, brush: Brush) {
        let r = r.clamp(0, 20);
        if matches!(brush, Brush::Hill | Brush::Valley) {
            return self.sculpt(x, y, r, brush == Brush::Hill);
        }
        for dy in -r..=r {
            for dx in -r..=r {
                if dx * dx + dy * dy > r * r {
                    continue;
                }
                let (px, py) = (x.saturating_add(dx), y.saturating_add(dy));
                if px < 0 || py < 0 || px >= W as i32 || py >= H as i32 {
                    continue;
                }
                let i = py as usize * W + px as usize;
                if brush == Brush::Erase {
                    (self.height[i], self.stroke[i]) = (0, 0);
                }
                if matches!(self.cells[i], Cell::Nest(_)) {
                    continue;
                }
                // Parede e borracha tiram o chão especial; comida fica por cima dele.
                match brush {
                    Brush::Ground(g) => {
                        self.ground[i] = g.min(GROUND_MAX);
                        if self.cells[i] == Cell::Wall {
                            self.cells[i] = Cell::Empty;
                        }
                        continue;
                    }
                    Brush::Food => self.source[i] = true,
                    Brush::Erase => (self.ground[i], self.source[i]) = (0, false),
                    Brush::Wall | Brush::Hill | Brush::Valley => {}
                }
                self.cells[i] = match brush {
                    Brush::Erase | Brush::Ground(_) | Brush::Hill | Brush::Valley => Cell::Empty,
                    Brush::Food => Cell::Food(FOOD_PER_CELL),
                    Brush::Wall => {
                        let occupied = self
                            .ants
                            .iter()
                            .any(|a| a.x as i32 == px && a.y as i32 == py);
                        if occupied {
                            continue;
                        }
                        for c in &mut self.colonies {
                            c.home[i] = 0.0;
                            c.food[i] = 0.0;
                        }
                        (self.ground[i], self.source[i]) = (0, false);
                        Cell::Wall
                    }
                };
            }
        }
    }

    /// Muda o parâmetro de todas as colônias.
    pub fn set_param(&mut self, name: &str, value: f32) {
        for c in 0..self.colonies.len() {
            self.set_colony_param(c, name, value);
        }
    }

    /// Muda o parâmetro de uma colônia. Colônia inexistente é ignorada.
    pub fn set_colony_param(&mut self, colony: usize, name: &str, value: f32) {
        if !value.is_finite() || colony >= self.colonies.len() {
            return;
        }
        let p = &mut self.colonies[colony].params;
        match name {
            "evaporation" => p.evaporation = value.clamp(0.9, 1.0),
            "deposit" => p.deposit = value.clamp(0.0, 0.1),
            "sensor_angle" => p.sensor_angle = value.clamp(0.1, 1.5),
            "sensor_dist" => p.sensor_dist = value.clamp(2.0, 15.0),
            "turn" => p.turn = value.clamp(0.05, 1.0),
            "noise" => p.noise = value.clamp(0.0, 1.0),
            "upkeep" => p.upkeep = value.clamp(0.0, 0.05),
            "aggression" => p.aggression = value.clamp(0.0, 1.0),
            "drift" => p.drift = value.clamp(0.0, 0.2),
            _ => {}
        }
    }

    /// Força do que a formiga procura em volta de um ponto. Parede vale -1. O soldado ignora
    /// a comida e a trilha dela.
    fn sense(&self, x: f32, y: f32, a: &Ant) -> f32 {
        let (carrying, colony) = (a.carrying, a.colony);
        match index(x, y) {
            Some(i) if self.cells[i] != Cell::Wall => {}
            _ => return -1.0,
        }
        let c = &self.colonies[colony as usize];
        let field = if carrying { &c.home } else { &c.food };
        let mut best = 0.0f32;
        for dy in -1..=1 {
            for dx in -1..=1 {
                let Some(i) = index(x + dx as f32, y + dy as f32) else {
                    continue;
                };
                // Vizinha na diagonal entre duas paredes: o cheiro também não passa pelo canto.
                if self.corner((x, y), (x + dx as f32, y + dy as f32)) {
                    continue;
                }
                let target = match self.cells[i] {
                    Cell::Nest(n) => carrying && n == colony,
                    Cell::Food(_) => !carrying && !a.soldier,
                    _ => false,
                };
                if target {
                    return f32::INFINITY;
                }
                if !a.soldier {
                    best = best.max(field[i]);
                }
            }
        }
        best
    }

    /// Número em [0, 1) de uma formiga num tick: hash de 32 bits de (seed, tick, id, k), sem estado.
    /// Não depende da ordem das formigas, então a fase 1 pode rodar em paralelo ou em shader.
    fn rnd(&self, id: u32, k: u32) -> f32 {
        let h = hash32(
            self.seed ^ hash32(self.tick as u32 ^ hash32(id ^ hash32(k.wrapping_add(0x5bd1_e995)))),
        );
        (h >> 8) as f32 / (1u32 << 24) as f32
    }

    /// Célula de destino do passo, ou None fora do mapa. `Some(None)` é parede: a própria célula ou
    /// duas paredes que se tocam pelo canto, entre as quais um passo na diagonal vazaria.
    fn step_to(&self, a: &Ant, nx: f32, ny: f32) -> Option<Option<usize>> {
        let i = index(nx, ny)?;
        let free = self.cells[i] != Cell::Wall && !self.corner((a.x, a.y), (nx, ny));
        Some(free.then_some(i))
    }

    /// Duas paredes que se tocam pelo canto, entre dois pontos do mapa em células vizinhas.
    fn corner(&self, (x0, y0): (f32, f32), (x1, y1): (f32, f32)) -> bool {
        let wall = |x: f32, y: f32| self.cells[y as usize * W + x as usize] == Cell::Wall;
        wall(x0, y1) && wall(x1, y0)
    }

    /// Lê um sensor na direção `d`. O alcance para na primeira parede: o que está atrás dela não
    /// conta, e a direção bloqueada vale -1. Ler encostado na parede faria a formiga ir até ela.
    /// Devolve a leitura e até onde o sensor chegou.
    fn look(&self, a: &Ant, d: f32, dist: f32) -> (f32, f32) {
        let (mut prev, mut r) = ((a.x, a.y), 0.0);
        while r < dist {
            r = (r + 1.0).min(dist);
            let (x, y) = (a.x + libm::cosf(d) * r, a.y + libm::sinf(d) * r);
            match index(x, y) {
                Some(i) if self.cells[i] != Cell::Wall && !self.corner(prev, (x, y)) => {}
                _ => return (-1.0, r),
            }
            prev = (x, y);
        }
        (self.sense(prev.0, prev.1, a), dist)
    }

    /// Fase 1 (só lê o mundo): decide direção e passo de uma formiga. Não muda comida, feromônio
    /// nem outras formigas; o resultado só vale depois da fase 2. A lupa mostra esta mesma decisão.
    fn plan(&self, mut a: Ant) -> (Ant, Decision) {
        let mut why = Decision::default();
        // Na lama ela só anda em parte dos ticks. A idade segue contando: a marca de quem veio pela
        // lama sai mais fraca, e a trilha seca ganha sem nenhuma regra sobre a lama.
        let ground = self.footing(a.y as usize * W + a.x as usize);
        if ground == MUD && !(self.tick + a.id as u64).is_multiple_of(MUD_SLOW) {
            return (a, why);
        }
        // Subida: também pula ticks. Quem contorna o morro marca mais forte, como na lama.
        let slope = self.slope(&a);
        let every = 1 + (slope > SLOPE) as u64 + (slope > STEEP) as u64;
        if !(self.tick + a.id as u64).is_multiple_of(every) {
            return (a, why);
        }
        let p = self.colonies[a.colony as usize].params;
        let dist = if ground == GRASS {
            (p.sensor_dist * 0.5).max(GRASS_MIN)
        } else {
            p.sensor_dist
        };
        let look = |offset: f32| self.look(&a, a.dir + offset, dist);
        let read = [look(-p.sensor_angle), look(0.0), look(p.sensor_angle)];
        let [left, front, right] = read.map(|r| r.0);
        let best = left.max(front).max(right);
        // O que ela procura na própria posição: compara com os sensores para saber o sentido
        // da trilha, não só se há trilha.
        let here = self.sense(a.x, a.y, &a);
        (why.sensors, why.reach, why.here) = ([left, front, right], read.map(|r| r.1), here);
        why.course = Course::Straight;
        let mut noise = p.noise;
        if best < TRAIL_MIN {
            // Nada para seguir: explora com mais giro aleatório até achar trilha ou alvo.
            noise = noise.max(EXPLORE_NOISE);
            why.course = Course::Explore;
        } else if here > TRAIL_MIN && best < here * DOWNHILL {
            // Na trilha, mas tudo à frente cheira menos: está indo para longe do alvo. Meia-volta.
            a.dir += PI;
            why.course = Course::TurnBack;
        } else if front < left || front < right {
            (a.dir, why.course) = if left > right {
                (a.dir - p.turn, Course::Left)
            } else {
                (a.dir + p.turn, Course::Right)
            };
        }
        a.dir += (self.rnd(a.id, 0) * 2.0 - 1.0) * noise;
        let off_patrol = a.soldier && {
            let (hx, hy) = self.colonies[a.colony as usize].nest;
            a.age > PATROL_TICKS || (hx - a.x).hypot(hy - a.y) > PATROL_DIST
        };
        if off_patrol || a.carrying && (best < TRAIL_MIN || a.age > STUCK_AGE) {
            // Sem feromônio de casa à vista, usa o vetor do ninho (integração de caminho, como as
            // formigas reais). O feromônio tem prioridade: o vetor vale só sem trilha à vista, ou
            // quando a viagem passa de STUCK_AGE ticks (trilha em círculo ou sem saída).
            let (hx, hy) = self.colonies[a.colony as usize].nest;
            // O rumo que ela acha certo: o real mais o erro acumulado no caminho.
            let want = libm::atan2f(hy - a.y, hx - a.x) + a.drift;
            // Parede à frente nessa direção: deixa a exploração contornar.
            let blocked = (1..=WALL_LOOK).any(|d| {
                let (x, y) = (
                    a.x + libm::cosf(want) * d as f32,
                    a.y + libm::sinf(want) * d as f32,
                );
                index(x, y).is_some_and(|i| self.cells[i] == Cell::Wall)
            });
            why.homing = Homing::Blocked;
            if !blocked {
                why.homing = Homing::Used;
                a.dir += libm::remainderf(want - a.dir, TAU).clamp(-HOME_PULL, HOME_PULL);
            }
        }
        let (nx, ny) = (a.x + libm::cosf(a.dir), a.y + libm::sinf(a.dir));
        let next = self.step_to(&a, nx, ny);
        why.step = match next {
            Some(Some(_)) => Step::Walked,
            Some(None) => Step::Wall,
            None => Step::Border,
        };
        match next {
            Some(Some(_)) => (a.x, a.y) = (nx, ny),
            // Bateu na borda do mapa com comida: o rumo errado a trouxe até aqui. Reorienta pelo
            // vetor do ninho, zera o erro acumulado e segue, em vez de sortear um rumo e bater de novo.
            None if a.carrying => {
                let (hx, hy) = self.colonies[a.colony as usize].nest;
                a.dir = libm::atan2f(hy - a.y, hx - a.x) + (self.rnd(a.id, 1) - 0.5);
                a.drift = 0.0;
            }
            // Bateu na parede: gira para o lado livre mais próximo e segue rente a ela, até dar a volta.
            Some(None) => {
                let free = |d: &f32| {
                    let (x, y) = (a.x + libm::cosf(*d), a.y + libm::sinf(*d));
                    self.step_to(&a, x, y).flatten().is_some()
                };
                a.dir = (1..=10)
                    .flat_map(|k| [k as f32 * WALL_TURN, k as f32 * -WALL_TURN])
                    .map(|turn| a.dir + turn)
                    .find(free)
                    .unwrap_or(self.rnd(a.id, 1) * TAU);
            }
            None => a.dir = self.rnd(a.id, 1) * TAU,
        }
        // Descida: um passo a mais em metade dos ticks, sem atravessar parede.
        if why.step == Step::Walked
            && self.slope(&a) < -SLOPE
            && (self.tick + a.id as u64).is_multiple_of(2)
        {
            let (nx, ny) = (a.x + libm::cosf(a.dir), a.y + libm::sinf(a.dir));
            if self.step_to(&a, nx, ny).flatten().is_some() {
                (a.x, a.y, why.ran) = (nx, ny, true);
            }
        }
        (a, why)
    }

    /// Formiga `id` agora, como ela planeja sair do próximo tick e por quê. None se já morreu.
    /// Com colisão ligada, o passo ainda pode mudar para dar passagem.
    pub fn inspect(&self, id: u32) -> Option<(Ant, Ant, Decision)> {
        let a = *self.ants.iter().find(|a| a.id == id)?;
        let (next, why) = self.plan(a);
        Some((a, next, why))
    }

    /// Formiga mais perto do ponto, até `r` células.
    pub fn ant_near(&self, x: f32, y: f32, r: f32) -> Option<u32> {
        let d = |a: &Ant| (a.x - x).hypot(a.y - y);
        let near = self.ants.iter().min_by(|a, b| d(a).total_cmp(&d(b)))?;
        (d(near) <= r).then_some(near.id)
    }

    /// Colisão: uma formiga por célula, fora da zona livre do ninho. Troca o destino de quem esbarra.
    /// Quem leva comida anda primeiro e em linha reta; a vazia da mesma colônia abre caminho para ela
    /// (Dussutour et al. 2009, Atta colombica): vai para o lado ou, sem espaço, as duas trocam de
    /// lugar. Duas iguais em sentidos opostos também passam assim. A vazia nunca empurra a carregada.
    fn give_way(&self, planned: &mut [Ant]) {
        let nests = self.nests();
        let mut occ = vec![u32::MAX; W * H];
        for (n, a) in self.ants.iter().enumerate() {
            occupy(&mut occ, a, &nests, n, true);
        }
        // Célula livre ao lado (45° e 90°) de quem está em `a`, para quem segue na direção `dir`.
        let side = |occ: &[u32], a: &Ant, dir: f32| {
            let sign = if self.rnd(a.id, 6) < 0.5 { 1.0 } else { -1.0 };
            [0.8, -0.8, 1.6, -1.6].into_iter().find_map(|off| {
                let d = dir + off * sign;
                let (x, y) = (a.x + libm::cosf(d), a.y + libm::sinf(d));
                self.step_to(a, x, y)
                    .flatten()
                    .filter(|&i| occ[i] == u32::MAX || in_free_zone(&nests, x, y))
                    .map(|_| (x, y))
            })
        };
        let mut done = vec![false; planned.len()];
        // Três rodadas: com carga, sem carga e quem ficou bloqueado, que tenta de novo depois que a
        // fila andou e só então desvia ou espera.
        for round in 0..3 {
            for n in 0..planned.len() {
                let old = self.ants[n];
                if done[n] || (round < 2 && old.carrying != (round == 0)) {
                    continue;
                }
                let mut a = planned[n];
                let i = a.y as usize * W + a.x as usize;
                let stays = i == old.y as usize * W + old.x as usize;
                if !stays && occ[i] != u32::MAX {
                    let m = occ[i] as usize;
                    let other = self.ants[m];
                    let yields = if old.carrying == other.carrying {
                        libm::cosf(a.dir - planned[m].dir) < 0.0
                    } else {
                        old.carrying
                    };
                    if yields && other.colony == a.colony && !done[m] {
                        occupy(&mut occ, &old, &nests, n, false);
                        occupy(&mut occ, &other, &nests, m, false);
                        occupy(&mut occ, &a, &nests, n, true);
                        let (x, y) = side(&occ, &other, a.dir).unwrap_or((old.x, old.y));
                        (planned[m].x, planned[m].y) = (x, y);
                        occupy(&mut occ, &planned[m], &nests, m, true);
                        (done[n], done[m]) = (true, true);
                        continue;
                    }
                    if round < 2 {
                        continue;
                    }
                    match side(&occ, &old, a.dir) {
                        // Desvia sem mudar de rumo: girar junto a tiraria da trilha.
                        Some((x, y)) => (a.x, a.y) = (x, y),
                        // Espera: o tempo parado não envelhece a marca que ela deixa.
                        None => {
                            (a.x, a.y) = (old.x, old.y);
                            a.age = a.age.saturating_sub(1);
                        }
                    }
                }
                occupy(&mut occ, &old, &nests, n, false);
                occupy(&mut occ, &a, &nests, n, true);
                planned[n] = a;
                done[n] = true;
            }
        }
    }

    /// Um tick em fases. 1: cada formiga decide sozinha, lendo só o estado do tick anterior.
    /// 2: em ordem de formiga, aplica o que disputa recursos (comida, ninho) e deposita feromônio
    /// (máximo, que não depende da ordem). 3: combate e crescimento. 4: feromônio novo e evaporação.
    pub fn step(&mut self) {
        let mut planned: Vec<Ant> = self.ants.iter().map(|&a| self.plan(a).0).collect();
        if self.collision {
            self.give_way(&mut planned);
        }
        for (n, mut a) in planned.into_iter().enumerate() {
            let p = self.colonies[a.colony as usize].params;
            let i = a.y as usize * W + a.x as usize;
            match self.cells[i] {
                Cell::Food(left) if !a.carrying && !a.soldier => {
                    self.cells[i] = if left > 1 {
                        Cell::Food(left - 1)
                    } else {
                        Cell::Empty
                    };
                    a.carrying = true;
                    a.age = 0;
                    a.dir += PI;
                }
                Cell::Nest(c) if c == a.colony => {
                    if a.carrying {
                        self.colonies[c as usize].collected += 1;
                        self.colonies[c as usize].store += 1.0;
                        a.carrying = false;
                        a.dir += PI;
                    }
                    a.age = 0;
                    a.drift = 0.0;
                    if self.soldiers {
                        a.soldier = self.enlists(&a);
                    }
                }
                _ => {}
            }

            let strength = libm::expf(-(a.age as f32) * p.deposit);
            let c = &mut self.colonies[a.colony as usize];
            let field = if a.carrying {
                &mut c.food_dep
            } else {
                &mut c.home_dep
            };
            if !(a.carrying && a.age > LOST_AGE) {
                field[i] = field[i].max(strength);
            }
            a.age = a.age.saturating_add(1);
            a.drift += (self.rnd(a.id, 2) * 2.0 - 1.0) * p.drift;
            self.ants[n] = a;
        }
        for c in &mut self.colonies {
            c.alarm *= ALARM_KEEP;
        }
        if self.ground.contains(&THORNS) {
            self.prick();
        }
        self.fights.clear();
        if self.colonies.iter().any(|c| c.params.aggression > 0.0) {
            self.fight();
        }
        if self.growth {
            self.grow();
        }
        if self.regrow {
            for i in 0..W * H {
                // Cada célula no seu tick, para o monte não voltar de uma vez.
                if !self.source[i]
                    || !(self.tick + hash32(i as u32) as u64).is_multiple_of(REGROW_TICKS)
                {
                    continue;
                }
                self.cells[i] = match self.cells[i] {
                    Cell::Empty => Cell::Food(1),
                    Cell::Food(n) if n < FOOD_PER_CELL => Cell::Food(n + 1),
                    other => other,
                };
            }
        }
        let keep = if self.raining() { RAIN_KEEP } else { 1.0 };
        for c in &mut self.colonies {
            let e = c.params.evaporation * keep;
            for (f, d) in c
                .home
                .iter_mut()
                .zip(c.home_dep.iter_mut())
                .chain(c.food.iter_mut().zip(c.food_dep.iter_mut()))
            {
                *f = f.max(*d) * e;
                *d = 0.0;
            }
        }
        for (i, _) in self.ground.iter().enumerate().filter(|g| *g.1 == SAND) {
            for c in &mut self.colonies {
                c.home[i] *= SAND_KEEP;
                c.food[i] *= SAND_KEEP;
            }
        }
        self.tick += 1;
    }

    /// Espinhos: cada formiga em cima deles pode morrer neste tick, e larga a comida.
    fn prick(&mut self) {
        let mut ants = std::mem::take(&mut self.ants);
        ants.retain(|a| {
            let i = a.y as usize * W + a.x as usize;
            let dies = self.footing(i) == THORNS && self.rnd(a.id, 7) < THORN_DEATH;
            if dies {
                self.bury(a);
            }
            !dies
        });
        self.ants = ants;
    }

    /// Formigas inimigas em células vizinhas (3x3): a que age depois ataca com a chance da
    /// sua colônia; se não atacar, a outra ataca com a sua. O perdedor morre e larga a comida.
    fn fight(&mut self) {
        const FREE: u32 = u32::MAX;
        let mut occupant = vec![FREE; W * H];
        let mut dead = vec![false; self.ants.len()];
        for n in 0..self.ants.len() {
            let a = self.ants[n];
            let (x, y) = (a.x as i32, a.y as i32);
            let enemy = (-1..=1)
                .flat_map(|dy| (-1..=1).map(move |dx| (x + dx, y + dy)))
                .filter(|&(px, py)| px >= 0 && py >= 0 && px < W as i32 && py < H as i32)
                .map(|(px, py)| occupant[py as usize * W + px as usize])
                .find(|&o| o != FREE && self.ants[o as usize].colony != a.colony);
            occupant[y as usize * W + x as usize] = n as u32;
            let Some(o) = enemy.map(|o| o as usize) else {
                continue;
            };
            let aggr = |a: &Ant| {
                let base = self.colonies[a.colony as usize].params.aggression;
                base * if a.soldier { SOLDIER_AGGRESSION } else { 1.0 }
            };
            let loser = if self.rnd(a.id, 3) < aggr(&a) {
                o
            } else if self.rnd(a.id, 4) < aggr(&self.ants[o]) {
                n
            } else {
                continue;
            };
            dead[loser] = true;
            let l = self.ants[loser];
            let li = l.y as usize * W + l.x as usize;
            let alarm = &mut self.colonies[l.colony as usize].alarm;
            *alarm = (*alarm + ALARM_STEP).min(1.0);
            self.fights.push(li as u32);
            if occupant[li] == loser as u32 {
                occupant[li] = FREE;
            }
            self.bury(&l);
        }
        let mut k = 0;
        self.ants.retain(|_| {
            k += 1;
            !dead[k - 1]
        });
    }

    /// Formiga morta vira uma porção de comida onde caiu, além da que ela levava. Dentro de um ninho o
    /// corpo some: não conta como entrega.
    fn bury(&mut self, a: &Ant) {
        let i = a.y as usize * W + a.x as usize;
        if !matches!(self.cells[i], Cell::Nest(_)) {
            self.drop_food(i);
        }
        if a.carrying {
            self.drop_food(i);
        }
    }

    /// Comida de uma formiga morta: no chão vira monte; num ninho conta para o dono do ninho.
    fn drop_food(&mut self, i: usize) {
        match self.cells[i] {
            Cell::Empty => self.cells[i] = Cell::Food(1),
            Cell::Food(k) => self.cells[i] = Cell::Food((k + 1).min(MAX_FOOD)),
            Cell::Nest(c) => {
                let col = &mut self.colonies[c as usize];
                col.collected += 1;
                col.store += 1.0;
            }
            Cell::Wall => {}
        }
    }

    /// Mapa como bytes: 0 vazio, 1 parede, 2 ninho, 3 + n comida com n unidades.
    pub fn map(&self) -> Vec<u8> {
        self.cells
            .iter()
            .map(|c| match c {
                Cell::Empty => 0,
                Cell::Wall => 1,
                Cell::Nest(_) => 2,
                Cell::Food(n) => 3 + *n as u8,
            })
            .collect()
    }

    /// Troca o mapa, menos o ninho, e volta ao chão comum. Ignora tamanho errado; valores inválidos viram vazio.
    pub fn set_map(&mut self, map: &[u8]) {
        if map.len() != W * H {
            return;
        }
        for c in &mut self.colonies {
            c.under.clear(); // era do mapa antigo
        }
        self.ground.fill(0);
        self.height.fill(0);
        self.stroke.fill(0);
        self.source.fill(false);
        for (i, &v) in map.iter().enumerate() {
            if matches!(self.cells[i], Cell::Nest(_)) {
                continue;
            }
            self.cells[i] = match v {
                1 => Cell::Wall,
                3..=255 => Cell::Food((v - 3) as u16),
                _ => Cell::Empty,
            };
            if self.cells[i] == Cell::Food(0) {
                self.cells[i] = Cell::Empty;
            }
            self.source[i] = matches!(self.cells[i], Cell::Food(_));
        }
    }

    /// Roda `ticks` passos e devolve a coleta acumulada a cada `every` ticks.
    pub fn curve(&mut self, ticks: u32, every: u32) -> Vec<u32> {
        let every = every.max(1);
        let mut out = Vec::with_capacity((ticks / every) as usize);
        for t in 1..=ticks {
            self.step();
            if t % every == 0 {
                out.push(self.collected());
            }
        }
        out
    }

    pub fn cell(&self, x: usize, y: usize) -> Cell {
        self.cells[y * W + x]
    }

    pub fn ants(&self) -> &[Ant] {
        &self.ants
    }

    pub fn food_left(&self) -> u32 {
        self.cells
            .iter()
            .map(|c| match c {
                Cell::Food(n) => *n as u32,
                _ => 0,
            })
            .sum()
    }

    /// Total coletado por todas as colônias.
    pub fn collected(&self) -> u32 {
        self.colonies.iter().map(|c| c.collected).sum()
    }

    /// Coletado pela colônia indicada (0 se não existir).
    pub fn collected_by(&self, colony: usize) -> u32 {
        self.colonies.get(colony).map_or(0, |c| c.collected)
    }

    /// Centro do ninho de cada colônia, na ordem das colônias.
    pub fn nests(&self) -> Vec<(f32, f32)> {
        self.colonies.iter().map(|c| c.nest).collect()
    }

    pub fn colonies(&self) -> usize {
        self.colonies.len()
    }

    /// Reserva de comida da colônia (só muda com crescimento ligado).
    pub fn store_of(&self, colony: usize) -> f32 {
        self.colonies.get(colony).map_or(0.0, |c| c.store)
    }

    /// Formigas da colônia carregando comida agora.
    pub fn carrying_of(&self, colony: usize) -> usize {
        self.ants
            .iter()
            .filter(|a| a.carrying && a.colony as usize == colony)
            .count()
    }

    /// Vias: por célula, 255 x min(casa, comida), o maior entre as colônias. Uma via de verdade
    /// tem os dois feromônios (ida e volta); rastro de exploração só tem um.
    pub fn routes(&self) -> Vec<u8> {
        (0..W * H)
            .map(|i| {
                let v = self
                    .colonies
                    .iter()
                    .map(|c| c.home[i].min(c.food[i]))
                    .fold(0.0, f32::max);
                (v * 255.0).min(255.0) as u8
            })
            .collect()
    }

    pub fn tick(&self) -> u64 {
        self.tick
    }

    /// FNV-1a de todo o estado, para testar determinismo.
    pub fn hash(&self) -> u64 {
        let mut h = 0xcbf2_9ce4_8422_2325u64;
        let mut mix = |v: u64| h = (h ^ v).wrapping_mul(0x0100_0000_01b3);
        mix(self.tick);
        for c in &self.colonies {
            mix(c.collected as u64);
            mix(c.store.to_bits() as u64);
        }
        for a in &self.ants {
            mix(a.x.to_bits() as u64);
            mix(a.y.to_bits() as u64);
            mix(a.dir.to_bits() as u64);
            mix(a.carrying as u64);
            mix(a.age as u64);
            mix(a.colony as u64);
            mix(a.id as u64);
            mix(a.drift.to_bits() as u64);
            if self.soldiers {
                mix(a.soldier as u64);
            }
        }
        for i in 0..W * H {
            for c in &self.colonies {
                mix(c.home[i].to_bits() as u64);
                mix(c.food[i].to_bits() as u64);
            }
            mix(match self.cells[i] {
                Cell::Empty => 0,
                Cell::Wall => 1,
                Cell::Nest(c) => 1000 + c as u64,
                Cell::Food(n) => 3 + n as u64,
            });
            let g = self.ground[i] as u64;
            if self.height[i] != 0 {
                mix((i as u64) << 16 | self.height[i] as u16 as u64);
            }
            mix((g & 1) | (self.source[i] as u64) << 1 | (g >> 1) << 2);
        }
        h
    }
}
