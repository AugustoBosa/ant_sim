use ant_sim::*;

fn cenario(seed: u64) -> Sim {
    let mut s = Sim::new(seed, 500);
    s.paint(W as i32 / 2 + 20, H as i32 / 2, 4, Brush::Food);
    s.paint(W as i32 / 2 - 20, H as i32 / 2, 6, Brush::Wall);
    s
}

fn roda(s: &mut Sim, n: u32) {
    for _ in 0..n {
        s.step();
    }
}

#[test]
fn mesma_seed_mesmo_estado() {
    let (mut a, mut b) = (cenario(42), cenario(42));
    roda(&mut a, 1000);
    roda(&mut b, 1000);
    assert_eq!(a.hash(), b.hash());
}

#[test]
fn seeds_diferentes_divergem() {
    let (mut a, mut b) = (cenario(1), cenario(2));
    roda(&mut a, 1000);
    roda(&mut b, 1000);
    assert_ne!(a.hash(), b.hash());
}

#[test]
fn formigas_nunca_entram_em_parede_nem_saem_da_grade() {
    let mut s = cenario(3);
    for _ in 0..1000 {
        s.step();
        for a in s.ants() {
            assert!(a.x >= 0.0 && a.y >= 0.0 && a.x < W as f32 && a.y < H as f32);
            assert_ne!(s.cell(a.x as usize, a.y as usize), Cell::Wall);
        }
    }
}

#[test]
fn coleta_comida_e_conserva_a_quantidade() {
    let mut s = cenario(4);
    let inicial = s.food_left();
    roda(&mut s, 2000);
    let carregando = s.ants().iter().filter(|a| a.carrying).count() as u32;
    assert!(s.collected() >= 1);
    assert_eq!(s.collected() + carregando + s.food_left(), inicial);
}

#[test]
fn parametro_invalido_nao_quebra() {
    let mut s = cenario(5);
    for nome in [
        "evaporation",
        "sensor_angle",
        "sensor_dist",
        "turn",
        "noise",
        "x",
    ] {
        s.set_param(nome, f32::NAN);
        s.set_param(nome, 1e30);
        s.set_param(nome, -1e30);
    }
    roda(&mut s, 100);
}

// Mesmo vetor de tests-web/gpu.test.mjs: o hash do sorteio por formiga é o mesmo na GPU.
#[test]
fn hash32_igual_ao_do_shader() {
    assert_eq!(
        [1, 12345, 4294967295].map(ant_sim::hash32),
        [1753845952, 2435775735, 1734902346]
    );
}

/// O controle do depósito: 0,005 é o padrão, e uma queda maior muda o que as formigas fazem.
#[test]
fn queda_do_deposito_e_ajustavel() {
    let run = |deposit: Option<f32>| {
        let mut s = Sim::new(1, 300);
        if let Some(v) = deposit {
            s.set_param("deposit", v);
        }
        s.paint(180, 72, 5, Brush::Food);
        (0..400).for_each(|_| s.step());
        s.hash()
    };
    assert_eq!(run(None), run(Some(0.005)));
    assert_ne!(run(None), run(Some(0.02)));
}
