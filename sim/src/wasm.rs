use crate::{Brush, Cell, Sim, H, W};
use wasm_bindgen::prelude::*;

/// Azul #338ced e laranja #e76624, as cores de A e B no experimento.
const TINT: [[u8; 3]; 2] = [[51, 140, 237], [231, 102, 36]];
/// Versões claras para as formigas se destacarem do rastro.
const ANT_TINT: [[u8; 3]; 2] = [[170, 210, 255], [255, 200, 160]];

#[wasm_bindgen]
pub struct App {
    sim: Sim,
}

#[wasm_bindgen]
impl App {
    #[wasm_bindgen(constructor)]
    pub fn new(seed: u32, ants: u32) -> App {
        App {
            sim: Sim::new(seed as u64, ants as usize),
        }
    }

    /// Sim com `colonies` colônias (1 ou 2) e `ants` formigas por colônia.
    pub fn with_colonies(seed: u32, ants: u32, colonies: u32) -> App {
        App {
            sim: Sim::with_colonies(seed as u64, ants as usize, colonies as usize),
        }
    }

    pub fn step(&mut self, n: u32) {
        for _ in 0..n {
            self.sim.step();
        }
    }

    pub fn paint(&mut self, x: i32, y: i32, r: i32, brush: u8) {
        let brush = match brush {
            1 => Brush::Wall,
            2 => Brush::Food,
            _ => Brush::Erase,
        };
        self.sim.paint(x, y, r, brush);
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

    pub fn set_map(&mut self, map: &[u8]) {
        self.sim.set_map(map);
    }

    pub fn curve(&mut self, ticks: u32, every: u32) -> Vec<u32> {
        self.sim.curve(ticks, every)
    }

    /// Imagem RGBA de W x H.
    pub fn render(&self) -> Vec<u8> {
        let cols = &self.sim.colonies;
        let duel = cols.len() > 1;
        let mut px = Vec::with_capacity(W * H * 4);
        for i in 0..W * H {
            let rgb = match self.sim.cells[i] {
                Cell::Wall => [120, 120, 130],
                Cell::Food(_) => [80, 220, 90],
                Cell::Nest(c) if duel => TINT[c as usize],
                Cell::Nest(_) => [200, 140, 60],
                Cell::Empty if duel => {
                    // Rastro de cada colônia na sua cor; o de comida pesa mais que o de casa.
                    let mut rgb = [15.0f32, 15.0, 20.0];
                    for (c, t) in cols.iter().zip(TINT) {
                        let v = (c.food[i] * 0.8).max(c.home[i] * 0.3);
                        for k in 0..3 {
                            rgb[k] += t[k] as f32 * v;
                        }
                    }
                    rgb.map(|v| v.min(255.0) as u8)
                }
                Cell::Empty => {
                    let food = (cols[0].food[i] * 200.0) as u8;
                    let home = (cols[0].home[i] * 160.0) as u8;
                    [15 + food / 4, 15 + food, 20 + home]
                }
            };
            px.extend_from_slice(&[rgb[0], rgb[1], rgb[2], 255]);
        }
        for a in self.sim.ants() {
            let i = (a.y as usize * W + a.x as usize) * 4;
            let rgb = if a.carrying {
                [160, 255, 160]
            } else if duel {
                ANT_TINT[a.colony as usize]
            } else {
                [255, 255, 255]
            };
            px[i..i + 3].copy_from_slice(&rgb);
        }
        px
    }
}
