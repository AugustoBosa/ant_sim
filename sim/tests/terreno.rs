// Lama, comida que renasce e chuva.
use ant_sim::*;

const M: i32 = H as i32 / 2;

#[test]
fn lama_fica_sob_a_comida_e_sai_com_borracha_ou_parede() {
    let mut s = Sim::new(1, 0);
    s.paint(20, 20, 0, Brush::Mud);
    s.paint(20, 20, 0, Brush::Food);
    assert!(s.is_mud(20, 20) && s.cell(20, 20) == Cell::Food(20));
    s.paint(20, 20, 0, Brush::Erase);
    assert!(!s.is_mud(20, 20) && s.cell(20, 20) == Cell::Empty);
    s.paint(20, 20, 0, Brush::Wall);
    s.paint(20, 20, 0, Brush::Mud);
    assert!(s.is_mud(20, 20) && s.cell(20, 20) == Cell::Empty);
    s.paint(20, 20, 0, Brush::Wall);
    assert!(!s.is_mud(20, 20) && s.cell(20, 20) == Cell::Wall);
}

#[test]
fn lama_atrasa_a_formiga_tres_vezes() {
    let steps = |mud: bool| {
        let mut s = Sim::new(1, 1);
        s.set_mud(&vec![mud as u8; W * H]);
        // Sai do ninho, onde a lama não vale.
        s.curve(60, 60);
        let mut n = 0;
        for _ in 0..90 {
            let a = s.ants()[0];
            s.step();
            n += ((a.x, a.y) != (s.ants()[0].x, s.ants()[0].y)) as u32;
        }
        n
    };
    let (dry, wet) = (steps(false), steps(true));
    // No seco ela só para ao bater na borda do mapa.
    assert!(dry >= 80, "seco: {dry}");
    assert!((25..=31).contains(&wet), "lama: {wet}");
}

#[test]
fn comida_renasce_so_onde_foi_posta() {
    let mut s = Sim::new(1, 300);
    s.paint(W as i32 / 2 + 25, M, 2, Brush::Food);
    let start = s.food_left();
    s.curve(3000, 3000);
    assert_eq!(s.food_left(), 0, "sem renascer, o monte acaba");
    s.set_regrow(true);
    s.set_ants(0);
    s.curve(15_000, 15_000);
    assert_eq!(s.food_left(), start, "volta inteiro e para no limite");
    // Apagada, não volta.
    s.paint(W as i32 / 2 + 25, M, 5, Brush::Erase);
    s.curve(1200, 1200);
    assert_eq!(s.food_left(), 0);
}

#[test]
fn chuva_lava_as_trilhas() {
    let strength = |rain: bool| {
        let mut s = Sim::new(1, 500);
        s.paint(W as i32 / 2 + 50, M, 8, Brush::Food);
        s.set_rain(rain);
        s.curve(1500, 1500);
        assert_eq!(s.raining(), rain);
        s.curve(140, 140);
        s.routes().iter().map(|&v| v as u32).sum::<u32>()
    };
    let (dry, wet) = (strength(false), strength(true));
    assert!(wet * 2 < dry, "com chuva {wet}, sem {dry}");
}

#[test]
fn aviso_da_chuva_acerta_o_tick_da_mudanca() {
    let mut s = Sim::new(1, 0);
    s.set_rain(true);
    for want in [true, false, true] {
        let left = s.rain_change() as u32;
        s.curve(left - 1, left);
        assert_ne!(s.raining(), want, "mudou antes da hora");
        s.step();
        assert_eq!(s.raining(), want);
    }
}

#[test]
fn terreno_e_clima_sao_deterministicos() {
    let run = || {
        let mut s = Sim::with_colonies(3, 200, 2);
        s.paint(W as i32 / 2, M, 12, Brush::Mud);
        s.paint(W as i32 / 2, M, 6, Brush::Food);
        s.set_rain(true);
        s.set_regrow(true);
        s.curve(1700, 1700);
        s.hash()
    };
    assert_eq!(run(), run());
}
