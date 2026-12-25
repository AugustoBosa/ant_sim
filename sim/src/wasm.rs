use crate::{Brush, Cell, Sim, GRASS, H, MAX_COLONIES, MUD, SAND, STEPS, THORNS, W};
use wasm_bindgen::prelude::*;

/// Paleta de mapa de orientação (ver DESIGN.md): papel, paredes, comida, colônia azul (água)
/// e laranja (curva de nível). Rastro = mistura do papel com a cor do rastro.
struct Palette {
    paper: [f32; 3],
    /// Chão: fundo e traço da lama, da areia, do mato e dos espinhos.
    ground: [[[f32; 3]; 2]; 4],
    /// Curva de nível e sombra das encostas.
    relief: [[f32; 3]; 2],
    wall: [u8; 3],
    food: [u8; 3],
    carry: [u8; 3],
    /// Ninho de cada colônia.
    nest: [[u8; 3]; MAX_COLONIES],
    trail: [[f32; 3]; MAX_COLONIES],
    /// Formigas em contraste com o rastro.
    ant: [[u8; 3]; MAX_COLONIES],
    /// Uma colônia: rastro de comida e rastro de casa.
    solo: [[f32; 3]; 2],
}

const LIGHT: Palette = Palette {
    paper: [255.0, 255.0, 255.0],
    ground: [
        [[236.0, 230.0, 212.0], [190.0, 178.0, 142.0]],
        [[251.0, 240.0, 205.0], [218.0, 184.0, 104.0]],
        [[232.0, 236.0, 205.0], [150.0, 160.0, 88.0]],
        [[248.0, 228.0, 226.0], [190.0, 92.0, 92.0]],
    ],
    relief: [[198.0, 140.0, 92.0], [92.0, 78.0, 58.0]],
    wall: [26, 26, 26],
    food: [73, 164, 71],
    carry: [46, 122, 44],
    nest: [
        [31, 143, 208],
        [184, 97, 29],
        [14, 130, 120],
        [138, 120, 16],
    ],
    trail: [
        [159.0, 208.0, 238.0],
        [232.0, 185.0, 143.0],
        [150.0, 214.0, 206.0],
        [214.0, 203.0, 128.0],
    ],
    ant: [[14, 95, 145], [122, 58, 11], [8, 82, 76], [82, 70, 4]],
    solo: [[176.0, 219.0, 168.0], [184.0, 218.0, 240.0]],
};

/// Mapa noturno: papel escuro, paredes cor de giz, cores das colônias mais claras.
const DARK: Palette = Palette {
    paper: [27.0, 29.0, 26.0],
    ground: [
        [[44.0, 41.0, 32.0], [84.0, 76.0, 54.0]],
        [[56.0, 48.0, 28.0], [122.0, 100.0, 48.0]],
        [[40.0, 46.0, 26.0], [92.0, 104.0, 50.0]],
        [[54.0, 34.0, 34.0], [148.0, 76.0, 76.0]],
    ],
    relief: [[122.0, 86.0, 54.0], [0.0, 0.0, 0.0]],
    wall: [214, 207, 188],
    food: [108, 195, 106],
    carry: [150, 220, 140],
    nest: [
        [91, 179, 230],
        [217, 138, 74],
        [90, 200, 186],
        [200, 184, 72],
    ],
    trail: [
        [40.0, 84.0, 112.0],
        [110.0, 70.0, 38.0],
        [30.0, 90.0, 82.0],
        [96.0, 88.0, 30.0],
    ],
    ant: [
        [180, 222, 246],
        [246, 204, 164],
        [180, 240, 230],
        [238, 228, 150],
    ],
    solo: [[56.0, 98.0, 52.0], [46.0, 96.0, 132.0]],
};

/// Modo daltônico: as cores das colônias, da comida e da parede se distinguem na visão comum e nas três
/// formas de daltonismo (tests-web/acesso.test.mjs mede). Os rastros de uma colônia são amarelo e azul.
const LIGHT_CVD: Palette = Palette {
    food: [48, 124, 88],
    carry: [26, 82, 56],
    nest: [[8, 37, 172], [102, 45, 3], [54, 161, 161], [149, 149, 25]],
    trail: [
        [151.0, 163.0, 220.0],
        [191.0, 167.0, 149.0],
        [171.0, 216.0, 216.0],
        [210.0, 210.0, 158.0],
    ],
    ant: [[8, 37, 172], [102, 45, 3], [54, 161, 161], [149, 149, 25]],
    solo: [[242.0, 200.0, 92.0], [168.0, 200.0, 240.0]],
    ..LIGHT
};

const DARK_CVD: Palette = Palette {
    food: [78, 229, 23],
    carry: [168, 255, 128],
    nest: [[68, 109, 162], [154, 87, 64], [54, 160, 166], [163, 144, 1]],
    trail: [
        [48.0, 69.0, 94.0],
        [90.0, 58.0, 45.0],
        [40.0, 94.0, 96.0],
        [95.0, 86.0, 14.0],
    ],
    ant: [[68, 109, 162], [154, 87, 64], [54, 160, 166], [163, 144, 1]],
    solo: [[150.0, 112.0, 20.0], [44.0, 84.0, 140.0]],
    ..DARK
};

fn colors(dark: bool, cvd: bool) -> &'static Palette {
    match (dark, cvd) {
        (false, false) => &LIGHT,
        (true, false) => &DARK,
        (false, true) => &LIGHT_CVD,
        (true, true) => &DARK_CVD,
    }
}

/// Força do rastro de casa quando aparece junto com o de comida.
fn home_weight(dark: bool) -> f32 {
    if dark {
        0.6
    } else {
        0.35
    }
}

fn mix(base: [f32; 3], to: [f32; 3], a: f32) -> [f32; 3] {
    let a = a.clamp(0.0, 1.0);
    [0, 1, 2].map(|k| base[k] + (to[k] - base[k]) * a)
}

/// Célula de traço (true) ou de fundo no desenho do chão `g` (de `MUD` em diante).
fn hatch(g: u8, x: usize, y: usize) -> bool {
    match g {
        MUD => y.is_multiple_of(3),
        SAND => y.is_multiple_of(3) && (x + y).is_multiple_of(4),
        GRASS => x.is_multiple_of(3) && (y + x / 3 * 2) % 5 < 3,
        THORNS => {
            let (u, v) = (x % 5, y % 5);
            u < 3 && v < 3 && (u == v || u + v == 2)
        }
        _ => false,
    }
}

/// Código da célula de ninho da colônia 0 nos shaders.
const NEST_CODE: u32 = 0x10000;

#[wasm_bindgen]
pub struct App {
    sim: Sim,
    dark: bool,
    /// Paleta do modo daltônico.
    cvd: bool,
    /// Feromônios desenhados: 0 todos, 1 só comida, 2 só casa, 3 nenhum. Só afeta o desenho.
    view: u8,
}

#[wasm_bindgen]
impl App {
    #[wasm_bindgen(constructor)]
    pub fn new(seed: u32, ants: u32) -> App {
        App {
            sim: Sim::new(seed as u64, ants as usize),
            dark: false,
            cvd: false,
            view: 0,
        }
    }

    /// Troca a paleta do render entre o mapa claro e o noturno; não afeta a simulação.
    pub fn set_dark(&mut self, on: bool) {
        self.dark = on;
    }

    /// Liga a paleta do modo daltônico; não afeta a simulação.
    pub fn set_cvd(&mut self, on: bool) {
        self.cvd = on;
    }

    /// O que mostrar dos feromônios: 0 todos, 1 só comida, 2 só casa, 3 nenhum.
    pub fn set_view(&mut self, view: u8) {
        self.view = view;
    }

    /// Sim com `colonies` colônias (1 a 4) e `ants` formigas por colônia.
    pub fn with_colonies(seed: u32, ants: u32, colonies: u32) -> App {
        App {
            sim: Sim::with_colonies(seed as u64, ants as usize, colonies as usize),
            dark: false,
            cvd: false,
            view: 0,
        }
    }

    pub fn step(&mut self, n: u32) {
        for _ in 0..n {
            self.sim.step();
        }
    }

    /// Pincel: 0 borracha, 1 parede, 2 comida, 3 lama, 4 areia, 5 mato, 6 espinhos, 7 morro, 8 vale.
    pub fn paint(&mut self, x: i32, y: i32, r: i32, brush: u8) {
        let brush = match brush {
            1 => Brush::Wall,
            2 => Brush::Food,
            3..=6 => Brush::Ground(brush - 2),
            7 => Brush::Hill,
            8 => Brush::Valley,
            _ => Brush::Erase,
        };
        self.sim.paint(x, y, r, brush);
    }

    /// Começa uma pincelada: chamar ao apertar o botão, antes de `paint`. Só importa para morro e vale.
    pub fn begin_stroke(&mut self) {
        self.sim.begin_stroke();
    }

    pub fn set_param(&mut self, name: &str, value: f32) {
        self.sim.set_param(name, value);
    }

    pub fn set_colony_param(&mut self, colony: u32, name: &str, value: f32) {
        self.sim.set_colony_param(colony as usize, name, value);
    }

    pub fn set_colony_ants(&mut self, colony: u32, n: u32) {
        self.sim.set_colony_ants(colony as usize, n as usize);
    }

    pub fn set_growth(&mut self, on: bool) {
        self.sim.set_growth(on);
    }

    pub fn set_collision(&mut self, on: bool) {
        self.sim.set_collision(on);
    }

    pub fn ants_of(&self, colony: u32) -> u32 {
        self.sim.ants_of(colony as usize) as u32
    }

    pub fn collected_by(&self, colony: u32) -> u32 {
        self.sim.collected_by(colony as usize)
    }

    pub fn set_ants(&mut self, n: u32) {
        self.sim.set_ants(n as usize);
    }

    pub fn tick(&self) -> f64 {
        self.sim.tick() as f64
    }

    pub fn collected(&self) -> u32 {
        self.sim.collected()
    }

    pub fn map(&self) -> Vec<u8> {
        self.sim.map()
    }

    /// Posição dos ninhos: x0, y0, x1, y1... na ordem das colônias.
    pub fn nests(&self) -> Vec<f32> {
        self.sim.nests().iter().flat_map(|&(x, y)| [x, y]).collect()
    }

    /// Muda o ninho da colônia de lugar; false se encostaria em outro ninho.
    pub fn move_nest(&mut self, colony: u32, x: i32, y: i32) -> bool {
        self.sim.move_nest(colony as usize, x, y)
    }

    pub fn routes(&self) -> Vec<u8> {
        self.sim.routes()
    }

    pub fn store_of(&self, colony: u32) -> f32 {
        self.sim.store_of(colony as usize)
    }

    pub fn carrying_of(&self, colony: u32) -> u32 {
        self.sim.carrying_of(colony as usize) as u32
    }

    pub fn set_map(&mut self, map: &[u8]) {
        self.sim.set_map(map);
    }

    /// Chão, no mesmo formato W x H: os tipos do pincel menos 2 (1 é lama).
    pub fn set_ground(&mut self, ground: &[u8]) {
        self.sim.set_ground(ground);
    }

    pub fn set_regrow(&mut self, on: bool) {
        self.sim.set_regrow(on);
    }

    pub fn set_soldiers(&mut self, on: bool) {
        self.sim.set_soldiers(on);
    }

    pub fn soldiers_of(&self, colony: u32) -> u32 {
        self.sim.soldiers_of(colony as usize) as u32
    }

    pub fn set_rain(&mut self, on: bool) {
        self.sim.set_rain(on);
    }

    /// Células onde houve morte em combate no último tick.
    pub fn fights(&self) -> Vec<u32> {
        self.sim.fights().to_vec()
    }

    pub fn raining(&self) -> bool {
        self.sim.raining()
    }

    /// Ticks até a chuva começar ou, se está chovendo, até ela parar.
    pub fn rain_change(&self) -> u32 {
        self.sim.rain_change() as u32
    }

    /// Id da formiga mais perto do ponto, até `r` células.
    pub fn ant_near(&self, x: f32, y: f32, r: f32) -> Option<u32> {
        self.sim.ant_near(x, y, r)
    }

    /// Lupa: a formiga `id` e o que ela vai fazer no próximo tick. Vazio se ela morreu. Na ordem:
    /// x, y, rumo, carrega, idade, colônia, erro do rumo, ângulo dos sensores, leituras (3), alcances (3),
    /// cheiro onde está, rumo escolhido (`Course`), vetor do ninho (`Homing`), passo (`Step`), próximo x e y,
    /// tipo de chão, se é soldado, se deu um passo a mais na descida.
    pub fn inspect(&self, id: u32) -> Vec<f32> {
        let Some((a, next, why)) = self.sim.inspect(id) else {
            return Vec::new();
        };
        let angle = self.sim.colonies[a.colony as usize].params.sensor_angle;
        let mut out = vec![a.x, a.y, a.dir, a.carrying as u8 as f32, a.age as f32];
        out.extend([a.colony as f32, a.drift, angle]);
        out.extend(why.sensors);
        out.extend(why.reach);
        out.extend([why.here, why.course as u8 as f32, why.homing as u8 as f32]);
        out.extend([why.step as u8 as f32, next.x, next.y]);
        let i = a.y as usize * W + a.x as usize;
        out.push(self.sim.footing(i) as f32);
        out.extend([a.soldier as u8 as f32, why.ran as u8 as f32]);
        out
    }

    /// Relevo, no mesmo formato W x H, em 1/8 de célula. Negativo é vale.
    pub fn heights(&self) -> Vec<i16> {
        self.sim.heights().to_vec()
    }

    pub fn set_heights(&mut self, heights: &[i16]) {
        self.sim.set_heights(heights);
    }

    /// Formigas para a maquete, 4 números cada: x, y, rumo e colônia (+4 com comida, +8 soldado).
    pub fn bodies(&self) -> Vec<f32> {
        let kind = |a: &crate::Ant| a.colony + 4 * a.carrying as u8 + 8 * a.soldier as u8;
        let ants = self.sim.ants().iter();
        ants.flat_map(|a| [a.x, a.y, a.dir, kind(a) as f32])
            .collect()
    }

    /// Chão com o relevo: sombra nas encostas viradas para longe da luz (alto, à esquerda) e uma
    /// curva de nível a cada 3 células de altura. Abaixo do nível, o chão também escurece.
    fn relief(&self, base: [f32; 3], i: usize, p: &Palette) -> [f32; 3] {
        let h = self.sim.heights();
        let at = |j: usize| h[j] as i32;
        let (left, up) = (
            at(i - (!i.is_multiple_of(W)) as usize),
            at(if i < W { i } else { i - W }),
        );
        if (at(i), left, up) == (0, 0, 0) {
            return base;
        }
        let level = |v: i32| v.div_euclid(3 * STEPS as i32);
        if level(at(i)) != level(left) || level(at(i)) != level(up) {
            return p.relief[0];
        }
        let base = mix(base, p.relief[1], -at(i) as f32 / 800.0);
        mix(base, p.relief[1], (left + up - 2 * at(i)) as f32 / 40.0)
    }

    /// Cores do mapa para o modo GPU, 4 números cada (r, g, b de 0 a 255 e 0). Na ordem: papel (o
    /// 4º número é a força do rastro de casa), chão (4 x fundo e traço), relevo (2), parede, comida, carga,
    /// ninhos (4), rastros (4), formigas (4) e os dois rastros de uma colônia só.
    pub fn palette(dark: bool, cvd: bool) -> Vec<f32> {
        let p = colors(dark, cvd);
        let bytes = |c: &[u8; 3]| c.map(|v| v as f32);
        let mut all = vec![p.paper];
        all.extend(p.ground.iter().flatten());
        all.extend(p.relief);
        all.extend([&p.wall, &p.food, &p.carry].map(bytes));
        all.extend(p.nest.iter().map(bytes));
        all.extend(p.trail);
        all.extend(p.ant.iter().map(bytes));
        all.extend(p.solo);
        let mut out: Vec<f32> = all.iter().flat_map(|c| [c[0], c[1], c[2], 0.0]).collect();
        out[3] = home_weight(dark);
        out
    }

    // O modo GPU (web/gpu.js) simula na placa e usa um App sem formigas como espelho: as regras de pincel e
    // de ninho, a lupa, as vias e a pintura da maquete continuam sendo as daqui. Os métodos até `load_ant` são a ponte.

    /// Células no formato da GPU: 0 vazia, 1 parede, 3 + n comida, NEST_CODE + c ninho da colônia c.
    pub fn cells(&self) -> Vec<u32> {
        let code = |c: &Cell| match c {
            Cell::Empty => 0,
            Cell::Wall => 1,
            Cell::Food(n) => 3 + *n as u32,
            Cell::Nest(c) => NEST_CODE + *c as u32,
        };
        self.sim.cells.iter().map(code).collect()
    }

    /// Terreno no formato da GPU: bits 0 a 2 o chão, bit 3 onde a comida renasce, bits 16 a 31 a altura.
    pub fn land(&self) -> Vec<u32> {
        let s = &self.sim;
        (0..W * H)
            .map(|i| (s.height[i] as u32) << 16 | (s.source[i] as u32) << 3 | s.ground[i] as u32)
            .collect()
    }

    /// Parâmetros de cada colônia, 12 números, na ordem de `Col` nos shaders. O último é do JS.
    pub fn columns(&self) -> Vec<f32> {
        let of = |c: &crate::Colony| {
            let p = c.params;
            [
                p.evaporation,
                p.sensor_angle,
                p.sensor_dist,
                p.turn,
                p.noise,
                p.drift,
                c.nest.0,
                c.nest.1,
                p.aggression,
                p.upkeep,
                p.deposit,
                0.0,
            ]
        };
        self.sim.colonies.iter().flat_map(of).collect()
    }

    /// Tick da simulação espelhada (para a chuva e a lupa).
    pub fn seek(&mut self, tick: u32) {
        self.sim.tick = tick as u64;
    }

    /// Recebe as células e os feromônios (todas as colônias em sequência) lidos da GPU. Ignora tamanho errado.
    pub fn load(&mut self, cells: &[u32], home: &[f32], food: &[f32]) {
        let n = self.sim.colonies.len() * W * H;
        if cells.len() != W * H || home.len() != n || food.len() != n {
            return;
        }
        for (cell, &v) in self.sim.cells.iter_mut().zip(cells) {
            *cell = match v {
                1 => Cell::Wall,
                4..NEST_CODE => Cell::Food((v - 3) as u16),
                NEST_CODE.. => Cell::Nest((v - NEST_CODE) as u8),
                _ => Cell::Empty,
            };
        }
        for (c, col) in self.sim.colonies.iter_mut().enumerate() {
            let at = c * W * H..(c + 1) * W * H;
            col.home.copy_from_slice(&home[at.clone()]);
            col.food.copy_from_slice(&food[at]);
        }
    }

    /// Recebe a formiga da lupa, 8 números como `Ant` nos shaders. Vazio: ela morreu.
    pub fn load_ant(&mut self, ant: &[u32]) {
        self.sim.ants.clear();
        let &[x, y, dir, flags, age, id, drift, colony] = ant else {
            return;
        };
        if colony as usize >= self.sim.colonies.len() {
            return;
        }
        self.sim.ants.push(crate::Ant {
            x: f32::from_bits(x).clamp(0.0, W as f32 - 0.01),
            y: f32::from_bits(y).clamp(0.0, H as f32 - 0.01),
            dir: f32::from_bits(dir),
            carrying: flags & 1 != 0,
            age,
            colony: colony as u8,
            id,
            drift: f32::from_bits(drift),
            soldier: flags & 2 != 0,
        });
    }

    pub fn curve(&mut self, ticks: u32, every: u32) -> Vec<u32> {
        self.sim.curve(ticks, every)
    }

    /// Imagem RGBA de W x H.
    pub fn render(&self) -> Vec<u8> {
        self.image(true)
    }

    /// A mesma imagem sem as formigas, para pintar a maquete.
    pub fn render_ground(&self) -> Vec<u8> {
        self.image(false)
    }

    fn image(&self, ants: bool) -> Vec<u8> {
        let cols = &self.sim.colonies;
        let duel = cols.len() > 1;
        let (show_food, show_home) = match self.view {
            0 => (1.0, 1.0),
            1 => (1.0, 0.0),
            2 => (0.0, 1.0),
            _ => (0.0, 0.0),
        };
        let p = colors(self.dark, self.cvd);
        // O rastro de casa cobre quase todo o mapa. Junto com o de comida fica mais fraco, para não
        // escondê-lo; sozinho usa a força toda. No papel escuro o mesmo peso aparece menos.
        let home_w = match (self.view, self.dark) {
            (2, _) => 2.0,
            (_, dark) => home_weight(dark),
        } * show_home;
        let mut px = Vec::with_capacity(W * H * 4);
        for i in 0..W * H {
            let ground = match self.sim.ground[i] {
                0 => p.paper,
                g => {
                    let line = hatch(g, i % W, i / W);
                    p.ground[(g - 1) as usize][line as usize]
                }
            };
            let ground = self.relief(ground, i, p);
            let rgb = match self.sim.cells[i] {
                Cell::Wall => p.wall,
                Cell::Food(_) => p.food,
                Cell::Nest(c) => p.nest[c as usize],
                Cell::Empty if duel => {
                    // Rastro de cada colônia na sua cor; o de comida pesa mais que o de casa.
                    let mut rgb = ground;
                    for (c, t) in cols.iter().zip(p.trail) {
                        rgb = mix(
                            rgb,
                            t,
                            (c.food[i] * 1.1 * show_food).max(c.home[i] * home_w),
                        );
                    }
                    rgb.map(|v| v as u8)
                }
                Cell::Empty => {
                    let rgb = mix(ground, p.solo[1], cols[0].home[i] * home_w);
                    mix(rgb, p.solo[0], cols[0].food[i] * 1.2 * show_food).map(|v| v as u8)
                }
            };
            px.extend_from_slice(&[rgb[0], rgb[1], rgb[2], 255]);
        }
        for a in self.sim.ants().iter().filter(|_| ants) {
            let i = (a.y as usize * W + a.x as usize) * 4;
            let rgb = if a.carrying {
                p.carry
            } else {
                p.ant[a.colony as usize]
            };
            px[i..i + 3].copy_from_slice(&rgb);
        }
        px
    }
}
