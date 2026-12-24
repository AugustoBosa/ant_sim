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
    assert!(s
        .ants()
        .iter()
        .enumerate()
        .all(|(i, a)| a.colony as usize == i % 2));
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
    assert!(
        a as f32 >= total * 0.3 && b as f32 >= total * 0.3,
        "a={a} b={b}"
    );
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

fn arena(seed: u64, k: usize) -> Sim {
    let mut s = Sim::with_colonies(seed, 150, k);
    s.paint(W as i32 / 2, H as i32 / 2, 8, Brush::Food);
    s
}

#[test]
fn ate_quatro_colonias_com_ninhos_a_mesma_distancia_do_centro() {
    for k in 1..=4usize {
        let s = Sim::with_colonies(1, 10, k);
        assert_eq!(s.colonies(), k);
        assert_eq!(s.ants().len(), 10 * k);
        let dist = |c: usize| {
            let a = s.ants().iter().find(|a| a.colony as usize == c).unwrap();
            ((a.x - W as f32 / 2.0).powi(2) + (a.y - H as f32 / 2.0).powi(2)).sqrt()
        };
        if k > 2 {
            assert!((1..k).all(|c| (dist(c) - dist(0)).abs() < 2.0), "k={k}");
        }
        let ninhos = (0..W * H)
            .filter(|&i| s.cell(i % W, i / W) == Cell::Nest((k - 1) as u8))
            .count();
        assert!(ninhos > 40, "ninho {} ausente com {k} colônias", k - 1);
    }
    assert_eq!(
        Sim::with_colonies(1, 1, 9).colonies(),
        4,
        "acima do máximo vira 4"
    );
}

#[test]
fn conserva_comida_e_todas_coletam_com_4_colonias() {
    for k in [3, 4] {
        let mut s = arena(2, k);
        let inicial = s.food_left();
        s.curve(3000, 3000);
        let carregando = s.ants().iter().filter(|a| a.carrying).count() as u32;
        let soma: u32 = (0..k).map(|c| s.collected_by(c)).sum();
        assert_eq!(s.collected(), soma);
        assert_eq!(s.collected() + carregando + s.food_left(), inicial, "k={k}");
        assert!(soma > 0);
    }
}

#[test]
fn quatro_colonias_sao_deterministicas() {
    let (mut a, mut b) = (arena(5, 4), arena(5, 4));
    a.curve(500, 500);
    b.curve(500, 500);
    assert_eq!(a.hash(), b.hash());
}

#[test]
fn ninho_muda_de_lugar_e_a_colonia_coleta_nele() {
    let mut s = Sim::with_colonies(1, 100, 1);
    s.paint(188, 52, 6, Brush::Food);
    assert!(s.move_nest(0, 40, 100));
    assert_eq!(s.cell(128, 72), Cell::Empty);
    assert_eq!(s.cell(40, 100), Cell::Nest(0));
    assert_eq!(s.nests(), vec![(40.0, 100.0)]);
    for _ in 0..4000 {
        s.step();
    }
    assert!(s.collected() > 0);
}

#[test]
fn ninho_recusa_encostar_em_outro_e_fica_dentro_do_mapa() {
    let mut s = Sim::with_colonies(1, 10, 2);
    assert!(!s.move_nest(0, 190, 72));
    assert_eq!(s.nests()[0], (64.0, 72.0));
    assert!(s.move_nest(0, -50, 9999));
    assert_eq!(s.nests()[0], (5.0, H as f32 - 6.0));
    assert!(!s.move_nest(7, 10, 10));
}

#[test]
fn arrastar_o_ninho_devolve_o_mapa_por_onde_passa() {
    let mut s = Sim::with_colonies(1, 50, 1);
    for y in 0..H as i32 {
        s.paint(160, y, 0, Brush::Wall);
    }
    s.paint(190, 72, 6, Brush::Food);
    let (paredes, comida) = (s.map().iter().filter(|&&v| v == 1).count(), s.food_left());
    for x in 128..=220 {
        assert!(s.move_nest(0, x, 72));
        if x == 160 {
            s.set_ants(80); // nascem em cima da parede coberta pelo ninho
        }
    }
    assert_eq!(s.map().iter().filter(|&&v| v == 1).count(), paredes);
    assert_eq!(s.food_left(), comida);
    // Ninguém fica preso dentro da parede que voltou.
    for a in s.ants() {
        assert_ne!(s.cell(a.x as usize, a.y as usize), Cell::Wall);
    }
}
