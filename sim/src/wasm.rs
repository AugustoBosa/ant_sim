use crate::{Brush, Cell, Sim, H, W};
use wasm_bindgen::prelude::*;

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
        let mut px = Vec::with_capacity(W * H * 4);
        for i in 0..W * H {
            let rgb = match self.sim.cells[i] {
                Cell::Wall => [120, 120, 130],
                Cell::Food(_) => [80, 220, 90],
                Cell::Nest => [200, 140, 60],
                Cell::Empty => {
                    let food = (self.sim.food[i] * 200.0) as u8;
                    let home = (self.sim.home[i] * 160.0) as u8;
                    [15 + food / 4, 15 + food, 20 + home]
                }
            };
            px.extend_from_slice(&[rgb[0], rgb[1], rgb[2], 255]);
        }
        for a in self.sim.ants() {
            let i = (a.y as usize * W + a.x as usize) * 4;
            let rgb = if a.carrying {
                [160, 255, 160]
            } else {
                [255, 255, 255]
            };
            px[i..i + 3].copy_from_slice(&rgb);
        }
        px
    }
}
