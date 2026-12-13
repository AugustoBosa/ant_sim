use ant_sim::*;
use std::collections::HashSet;

// Com colisão, duas formigas nunca ficam na mesma célula fora do ninho; sem ela, ficam.
fn sobrepostas(collision: bool) -> usize {
    let mut s = Sim::new(1, 800);
    s.set_collision(collision);
    s.paint(W as i32 / 2 + 60, H as i32 / 2 - 20, 6, Brush::Food);
    let mut worst = 0;
    for _ in 0..600 {
        s.step();
        let mut seen = HashSet::new();
        let dup = s
            .ants()
            .iter()
            .filter(|a| !matches!(s.cell(a.x as usize, a.y as usize), Cell::Nest(_)))
            .filter(|a| !seen.insert((a.x as usize, a.y as usize)))
            .count();
        worst = worst.max(dup);
    }
    worst
}

#[test]
fn colisao_impede_formigas_na_mesma_celula() {
    assert_eq!(sobrepostas(true), 0);
    assert!(sobrepostas(false) > 0);
}

#[test]
fn colisao_e_deterministica() {
    let run = || {
        let mut s = Sim::new(3, 500);
        s.set_collision(true);
        s.paint(188, 52, 6, Brush::Food);
        for _ in 0..300 {
            s.step();
        }
        s.hash()
    };
    assert_eq!(run(), run());
}
