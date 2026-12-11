use ant_sim::{Brush, Cell, Sim, H, W};

fn duelo(seed: u64) -> Sim {
    let mut s = Sim::with_colonies(seed, 200, 2);
    s.paint(W as i32 / 2, H as i32 / 2, 8, Brush::Food);
    s
}

#[test]
fn duas_colonias_tem_dois_ninhos() {
    let s = Sim::with_colonies(1, 10, 2);
    assert_eq!(s.colonies(), 2);
    assert_eq!(s.cell(W / 4, H / 2), Cell::Nest(0));
    assert_eq!(s.cell(3 * W / 4, H / 2), Cell::Nest(1));
    assert_eq!(s.cell(W / 2, H / 2), Cell::Empty);
    assert_eq!(s.ants().len(), 20);
    assert!(s.ants().iter().enumerate().all(|(i, a)| a.colony as usize == i % 2));
}

#[test]
fn conserva_comida_com_duas_colonias() {
    let mut s = duelo(3);
    let inicial = s.food_left();
    for _ in 0..3000 {
        s.step();
    }
    let carregando = s.ants().iter().filter(|a| a.carrying).count() as u32;
    assert_eq!(s.collected(), s.collected_by(0) + s.collected_by(1));
    assert_eq!(s.collected() + carregando + s.food_left(), inicial);
    assert!(s.collected_by(0) > 0 && s.collected_by(1) > 0);
}

#[test]
fn competicao_equilibrada() {
    let (mut a, mut b) = (0, 0);
    for seed in 1..=5 {
        let mut s = duelo(seed);
        s.curve(2000, 2000);
        a += s.collected_by(0);
        b += s.collected_by(1);
    }
    let total = (a + b) as f32;
    assert!(a as f32 >= total * 0.3 && b as f32 >= total * 0.3, "a={a} b={b}");
}

#[test]
fn parametro_por_colonia() {
    let (mut a, mut b) = (0, 0);
    for seed in 1..=5 {
        let mut s = duelo(seed);
        s.set_colony_param(1, "noise", 1.0);
        s.set_colony_param(9, "noise", 1.0); // colônia inexistente: ignora
        s.curve(2000, 2000);
        a += s.collected_by(0);
        b += s.collected_by(1);
    }
    assert!(a > b, "a={a} b={b}");
}

#[test]
fn determinismo_com_duas_colonias() {
    let rodar = |seed| {
        let mut s = duelo(seed);
        s.curve(500, 500);
        s.hash()
    };
    assert_eq!(rodar(4), rodar(4));
    assert_ne!(rodar(4), rodar(5));
}

#[test]
fn mapa_de_duelo_nao_cria_ninho_em_sim_simples() {
    let mut simples = Sim::new(1, 0);
    simples.set_map(&Sim::with_colonies(1, 0, 2).map());
    assert_eq!(simples.cell(W / 4, H / 2), Cell::Empty);
    assert_eq!(simples.cell(W / 2, H / 2), Cell::Nest(0));
}
