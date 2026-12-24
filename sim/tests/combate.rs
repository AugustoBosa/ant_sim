use ant_sim::{Brush, Cell, Sim, H, W};

fn duelo(seed: u64, ants: usize) -> Sim {
    let mut s = Sim::with_colonies(seed, ants, 2);
    s.paint(W as i32 / 2, H as i32 / 2, 8, Brush::Food);
    s
}

fn rodar(s: &mut Sim, ticks: u32) {
    for _ in 0..ticks {
        s.step();
    }
}

fn carregando(s: &Sim) -> u32 {
    s.ants().iter().filter(|a| a.carrying).count() as u32
}

#[test]
fn formigas_por_colonia() {
    let mut s = Sim::with_colonies(1, 100, 2);
    s.set_colony_ants(1, 40);
    assert_eq!((s.ants_of(0), s.ants_of(1)), (100, 40));
    s.set_colony_ants(1, 250);
    s.set_colony_ants(7, 10); // colônia inexistente: ignora
    assert_eq!((s.ants_of(0), s.ants_of(1)), (100, 250));
}

#[test]
fn sem_agressividade_ninguem_morre() {
    let mut s = duelo(2, 150);
    rodar(&mut s, 3000);
    assert_eq!((s.ants_of(0), s.ants_of(1)), (150, 150));
}

#[test]
fn colonia_agressiva_mata_a_pacifica() {
    let mut s = duelo(3, 150);
    s.set_colony_param(0, "aggression", 1.0);
    rodar(&mut s, 3000);
    assert_eq!(s.ants_of(0), 150, "a pacífica nunca ataca");
    assert!(s.ants_of(1) < 150, "laranja={}", s.ants_of(1));
}

#[test]
fn quem_morre_vira_comida_e_larga_a_que_levava() {
    let mut s = duelo(4, 150);
    s.set_param("aggression", 1.0);
    let inicial = s.food_left();
    let mut corpos = 0;
    for _ in 0..3000 {
        s.step();
        // Um corpo dentro de um ninho some: não conta como entrega.
        corpos += s
            .fights()
            .iter()
            .filter(|&&i| !matches!(s.cell(i as usize % W, i as usize / W), Cell::Nest(_)))
            .count() as u32;
    }
    assert!(corpos > 0);
    assert_eq!(
        s.food_left() + s.collected() + carregando(&s),
        inicial + corpos
    );
}

#[test]
fn determinismo_com_combate() {
    let hash = |seed| {
        let mut s = duelo(seed, 100);
        s.set_param("aggression", 0.5);
        rodar(&mut s, 1500);
        s.hash()
    };
    assert_eq!(hash(5), hash(5));
    assert_ne!(hash(5), hash(6));
}

#[test]
fn cada_morte_em_combate_marca_uma_celula() {
    let mut s = Sim::with_colonies(1, 300, 2);
    s.set_param("aggression", 0.5);
    s.paint(W as i32 / 2, H as i32 / 2, 8, Brush::Food);
    let (mut total, mut marks) = (600, 0);
    for _ in 0..600 {
        s.step();
        let alive = s.ants_of(0) + s.ants_of(1);
        assert_eq!(s.fights().len(), total - alive);
        marks += s.fights().len();
        total = alive;
    }
    assert!(marks > 0);
}
