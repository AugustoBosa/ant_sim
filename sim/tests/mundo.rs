use ant_sim::*;

#[test]
fn pinta_e_apaga() {
    let mut s = Sim::new(1, 0);
    s.paint(10, 10, 0, Brush::Wall);
    assert_eq!(s.cell(10, 10), Cell::Wall);
    s.paint(10, 10, 0, Brush::Erase);
    assert_eq!(s.cell(10, 10), Cell::Empty);
    s.paint(10, 10, 0, Brush::Food);
    assert_eq!(s.food_left(), 20);
}

#[test]
fn ignora_fora_da_grade_e_protege_o_ninho() {
    let mut s = Sim::new(1, 0);
    s.paint(-50, 9999, 3, Brush::Wall);
    s.paint(W as i32 / 2, H as i32 / 2, 0, Brush::Wall);
    assert_eq!(s.cell(W / 2, H / 2), Cell::Nest(0));
}

#[test]
fn nao_pinta_parede_em_cima_de_formiga() {
    let mut s = Sim::new(1, 10);
    s.paint(W as i32 / 2, H as i32 / 2, 10, Brush::Wall);
    for a in s.ants() {
        assert_ne!(s.cell(a.x as usize, a.y as usize), Cell::Wall);
    }
}

#[test]
fn seed_define_o_estado() {
    assert_eq!(Sim::new(7, 100).hash(), Sim::new(7, 100).hash());
    assert_ne!(Sim::new(7, 100).hash(), Sim::new(8, 100).hash());
}

#[test]
fn limita_o_numero_de_formigas() {
    let mut s = Sim::new(1, 10);
    s.set_ants(1_000_000);
    assert_eq!(s.ants().len(), 5000);
    s.set_ants(3);
    assert_eq!(s.ants().len(), 3);
}

// Parede diagonal de uma célula (pincel 0) fecha o canto direito, onde está a comida: ninguém passa.
#[test]
fn parede_diagonal_fina_nao_vaza() {
    for collision in [false, true] {
        let mut s = Sim::new(1, 500);
        s.set_collision(collision);
        for i in 0..106 {
            s.paint(150 + i, i, 0, Brush::Wall);
        }
        s.paint(240, 20, 6, Brush::Food);
        for _ in 0..600 {
            s.step();
        }
        assert_eq!(s.collected(), 0, "colisão {collision}");
        assert!(s.ants().iter().all(|a| a.x - a.y < 151.0));
    }
}

/// Sala fechada em volta do ninho. O que está do outro lado da parede não pode mudar nada dentro dela.
#[test]
fn sensor_nao_cheira_atraves_da_parede() {
    let run = |food: bool| {
        let mut s = Sim::new(1, 300);
        s.set_param("sensor_dist", 15.0);
        for i in -24..=24 {
            for (x, y) in [(i, -24), (i, 24), (-24, i), (24, i)] {
                s.paint(128 + x, 72 + y, 1, Brush::Wall);
            }
        }
        if food {
            s.paint(128 + 31, 72, 4, Brush::Food);
            s.paint(128, 72 - 31, 4, Brush::Food);
        }
        (0..300).for_each(|_| s.step());
        let at: Vec<_> = s.ants().iter().map(|a| (a.x, a.y, a.dir)).collect();
        at
    };
    assert!(run(true) == run(false));
}

/// Muro em U entre o ninho e a comida: quem bate segue rente à parede e dá a volta.
#[test]
fn contorna_o_muro_em_u() {
    let total: u32 = [1, 2, 3]
        .into_iter()
        .map(|seed| {
            let mut s = Sim::new(seed, 1000);
            for i in 0..=80 {
                s.paint(190, 32 + i, 2, Brush::Wall);
            }
            for i in 0..=45 {
                s.paint(190 - i, 32, 2, Brush::Wall);
                s.paint(190 - i, 112, 2, Brush::Wall);
            }
            s.paint(225, 72, 8, Brush::Food);
            (0..1500).for_each(|_| s.step());
            s.collected()
        })
        .sum();
    assert!(total > 2900, "entregue: {total}");
}
