// Relevo: subir é lento, descer é rápido, e parede continua sendo parede.
use ant_sim::*;

/// Rampa que sobe `per_cell` unidades de altura por célula para a direita, de x = 60 em diante.
fn ramp(per_cell: usize) -> Vec<i16> {
    (0..W * H)
        .map(|i| ((i % W).saturating_sub(60) * per_cell).min(200) as i16)
        .collect()
}

/// Passo médio por tick de quem olha para a direita (sobe) e para a esquerda (desce) na rampa.
fn speeds(per_cell: usize) -> (f32, f32) {
    let mut s = Sim::new(4, 800);
    s.set_heights(&ramp(per_cell));
    let (mut up, mut down) = ((0.0, 0), (0.0, 0));
    for _ in 0..600 {
        for a in s.ants().iter().filter(|a| a.x > 64.0 && a.x < 82.0) {
            let n = s.inspect(a.id).unwrap().1;
            let c = a.dir.cos();
            let side = if c > 0.8 { &mut up } else { &mut down };
            if c.abs() > 0.8 {
                side.0 += (n.x - a.x).hypot(n.y - a.y);
                side.1 += 1;
            }
        }
        s.step();
    }
    assert!(up.1 > 500 && down.1 > 500, "{} e {}", up.1, down.1);
    (up.0 / up.1 as f32, down.0 / down.1 as f32)
}

#[test]
fn subir_e_mais_lento_que_descer() {
    let (up, down) = speeds(0);
    assert!((up - down).abs() < 0.05, "plano: {up} e {down}");
    let (gentle, down) = speeds(3);
    assert!(gentle < 0.65 && down > 1.3, "suave: {gentle} e {down}");
    let (steep, _) = speeds(8);
    assert!(steep < 0.5 && steep < gentle, "íngreme: {steep}");
}

#[test]
fn ninguem_atravessa_parede_ao_descer() {
    let mut s = Sim::new(2, 1500);
    // Ninho no alto; um muro de uma célula corta a descida de ponta a ponta.
    s.set_heights(&(0..W * H).map(|i| 200 - ramp(4)[i]).collect::<Vec<_>>());
    for y in 0..H as i32 {
        s.paint(170, y, 0, Brush::Wall);
    }
    for _ in 0..1500 {
        s.step();
        assert!(s.ants().iter().all(|a| a.x < 170.0));
    }
}

#[test]
fn pincel_levanta_uma_vez_e_borracha_aplaina() {
    let mut s = Sim::new(1, 0);
    s.paint(200, 40, 5, Brush::Hill);
    let once = s.heights().to_vec();
    assert_eq!(once[40 * W + 200], 84); // raio 14: 10,5 células
    s.paint(200, 40, 5, Brush::Hill);
    assert_eq!(s.heights(), once);
    s.paint(200, 40, 20, Brush::Erase);
    assert!(s.heights().iter().all(|&h| h == 0));
}

#[test]
fn relevo_e_deterministico_e_entra_no_hash() {
    let run = |hill: bool| {
        let mut s = Sim::with_colonies(7, 300, 2);
        s.paint(W as i32 / 2, H as i32 / 2, 6, Brush::Food);
        if hill {
            s.paint(90, 72, 8, Brush::Hill);
        }
        s.set_collision(true);
        s.curve(700, 700);
        s.hash()
    };
    assert_eq!(run(true), run(true));
    assert_ne!(run(true), run(false));
}

#[test]
fn vale_e_o_contrario_do_morro() {
    let mut s = Sim::new(1, 0);
    let paint = |s: &mut Sim, brush| {
        s.begin_stroke();
        s.paint(200, 40, 5, brush);
    };
    let at = |s: &Sim, x: usize| s.heights()[40 * W + x];
    // Sobre um morro igual, desfaz; de novo no mesmo lugar, cava abaixo do chão.
    paint(&mut s, Brush::Hill);
    let top = at(&s, 200);
    paint(&mut s, Brush::Valley);
    assert!(s.heights().iter().all(|&h| h == 0));
    paint(&mut s, Brush::Valley);
    assert_eq!(at(&s, 200), -top);
    // Arrastar não acumula: vale o relevo do começo da pincelada.
    s.paint(200, 40, 5, Brush::Valley);
    assert_eq!(at(&s, 200), -top);
    // Um morro dentro do vale sobe a partir do fundo, sem degrau na beirada.
    paint(&mut s, Brush::Hill);
    assert!(s.heights().iter().all(|&h| h == 0));
    // Muitas pinceladas param no limite, e a borracha devolve o chão plano.
    for _ in 0..20 {
        paint(&mut s, Brush::Valley);
    }
    assert_eq!(at(&s, 200), -200);
    s.paint(200, 40, 20, Brush::Erase);
    assert!(s.heights().iter().all(|&h| h == 0));
}
