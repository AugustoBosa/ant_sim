use std::f32::consts::TAU;

pub const W: usize = 256;
pub const H: usize = 144;
const NEST_RADIUS: i32 = 4;
const FOOD_PER_CELL: u16 = 20;
const MAX_ANTS: usize = 5000;

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Cell {
    Empty,
    Wall,
    Food(u16),
    Nest,
}

#[derive(Clone, Copy)]
pub enum Brush {
    Erase,
    Wall,
    Food,
}

#[derive(Clone, Copy)]
pub struct Ant {
    pub x: f32,
    pub y: f32,
    pub dir: f32,
    pub carrying: bool,
    pub age: u32,
}

/// SplitMix64: pequeno, determinístico e igual em nativo e WASM.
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

pub struct Sim {
    cells: Vec<Cell>,
    home: Vec<f32>,
    food: Vec<f32>,
    ants: Vec<Ant>,
    rng: Rng,
    tick: u64,
    collected: u32,
}

impl Sim {
    pub fn new(seed: u64, ants: usize) -> Self {
        let mut cells = vec![Cell::Empty; W * H];
        for dy in -NEST_RADIUS..=NEST_RADIUS {
            for dx in -NEST_RADIUS..=NEST_RADIUS {
                if dx * dx + dy * dy <= NEST_RADIUS * NEST_RADIUS {
                    let x = (W as i32 / 2 + dx) as usize;
                    let y = (H as i32 / 2 + dy) as usize;
                    cells[y * W + x] = Cell::Nest;
                }
            }
        }
        let mut sim = Sim {
            cells,
            home: vec![0.0; W * H],
            food: vec![0.0; W * H],
            ants: Vec::new(),
            rng: Rng(seed),
            tick: 0,
            collected: 0,
        };
        sim.set_ants(ants);
        sim
    }

    pub fn set_ants(&mut self, n: usize) {
        let n = n.min(MAX_ANTS);
        while self.ants.len() > n {
            // A comida de uma formiga removida conta como entregue.
            if self.ants.pop().is_some_and(|a| a.carrying) {
                self.collected += 1;
            }
        }
        while self.ants.len() < n {
            let dir = self.rng.f32() * TAU;
            self.ants.push(Ant {
                x: W as f32 / 2.0,
                y: H as f32 / 2.0,
                dir,
                carrying: false,
                age: 0,
            });
        }
    }

    pub fn paint(&mut self, x: i32, y: i32, r: i32, brush: Brush) {
        let r = r.clamp(0, 20);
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
                if self.cells[i] == Cell::Nest {
                    continue;
                }
                self.cells[i] = match brush {
                    Brush::Erase => Cell::Empty,
                    Brush::Food => Cell::Food(FOOD_PER_CELL),
                    Brush::Wall => {
                        let occupied = self
                            .ants
                            .iter()
                            .any(|a| a.x as i32 == px && a.y as i32 == py);
                        if occupied {
                            continue;
                        }
                        self.home[i] = 0.0;
                        self.food[i] = 0.0;
                        Cell::Wall
                    }
                };
            }
        }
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

    pub fn collected(&self) -> u32 {
        self.collected
    }

    pub fn tick(&self) -> u64 {
        self.tick
    }

    /// FNV-1a de todo o estado, para testar determinismo.
    pub fn hash(&self) -> u64 {
        let mut h = 0xcbf2_9ce4_8422_2325u64;
        let mut mix = |v: u64| h = (h ^ v).wrapping_mul(0x0100_0000_01b3);
        mix(self.tick);
        mix(self.collected as u64);
        for a in &self.ants {
            mix(a.x.to_bits() as u64);
            mix(a.y.to_bits() as u64);
            mix(a.dir.to_bits() as u64);
            mix(a.carrying as u64);
            mix(a.age as u64);
        }
        for i in 0..W * H {
            mix(self.home[i].to_bits() as u64);
            mix(self.food[i].to_bits() as u64);
            mix(match self.cells[i] {
                Cell::Empty => 0,
                Cell::Wall => 1,
                Cell::Nest => 2,
                Cell::Food(n) => 3 + n as u64,
            });
        }
        h
    }
}
