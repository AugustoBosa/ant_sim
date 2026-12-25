use ant_sim::{Brush, Sim, H, W};

fn rodar(s: &mut Sim, ticks: u32) {
    for _ in 0..ticks {
        s.step();
    }
}

#[test]
fn desligado_nao_muda_o_numero_de_formigas() {
    let mut s = Sim::new(1, 100);
    rodar(&mut s, 3000);
    assert_eq!(s.ants().len(), 100);
}

#[test]
fn com_comida_perto_a_colonia_cresce() {
    let mut s = Sim::new(2, 100);
    s.set_growth(true);
    s.paint(W as i32 / 2 + 15, H as i32 / 2, 5, Brush::Food);
    rodar(&mut s, 3000);
    assert!(s.ants().len() > 100, "formigas={}", s.ants().len());
}

#[test]
fn reduzir_formigas_nao_gera_nascimentos() {
    let mut s = Sim::new(7, 1000);
    s.set_growth(true);
    s.set_ants(300);
    rodar(&mut s, 200);
    assert!(s.ants().len() <= 300, "formigas={}", s.ants().len());
}

#[test]
fn sem_comida_a_colonia_morre() {
    let mut s = Sim::new(3, 200);
    s.set_growth(true);
    s.set_param("upkeep", 0.01);
    rodar(&mut s, 2000);
    assert_eq!(s.ants().len(), 0);
    assert!(s.food_left() > 0, "os corpos ficam no chão como comida");
}

#[test]
fn colonia_que_coleta_mais_fica_maior() {
    // As duas recebem o mesmo custo; a laranja anda quase ao acaso e coleta pouco.
    let mut s = Sim::with_colonies(4, 150, 2);
    s.set_growth(true);
    s.paint(W as i32 / 2, H as i32 / 2, 8, Brush::Food);
    s.set_colony_param(1, "noise", 1.0);
    rodar(&mut s, 3000);
    assert!(
        s.ants_of(0) > s.ants_of(1),
        "azul={} laranja={}",
        s.ants_of(0),
        s.ants_of(1)
    );
}

#[test]
fn determinismo_com_crescimento() {
    let hash = |seed| {
        let mut s = Sim::with_colonies(seed, 100, 2);
        s.set_growth(true);
        s.paint(W as i32 / 2, H as i32 / 2, 8, Brush::Food);
        rodar(&mut s, 1500);
        s.hash()
    };
    assert_eq!(hash(5), hash(5));
    assert_ne!(hash(5), hash(6));
}

// Os mapas prontos criam a simulação vazia e só depois põem as formigas.
#[test]
fn formigas_postas_antes_do_primeiro_tick_nao_passam_fome() {
    let mut s = Sim::with_colonies(1, 0, 1);
    s.set_colony_ants(0, 200);
    s.set_growth(true);
    for _ in 0..20 {
        s.step();
    }
    assert_eq!(s.ants_of(0), 200);
}
