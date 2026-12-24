// Tipos de chão, comida que renasce e chuva.
use ant_sim::*;

const M: i32 = H as i32 / 2;

#[test]
fn lama_fica_sob_a_comida_e_sai_com_borracha_ou_parede() {
    let mut s = Sim::new(1, 0);
    s.paint(20, 20, 0, Brush::Ground(MUD));
    s.paint(20, 20, 0, Brush::Food);
    assert!(s.ground(20, 20) == MUD && s.cell(20, 20) == Cell::Food(20));
    s.paint(20, 20, 0, Brush::Erase);
    assert!(s.ground(20, 20) == 0 && s.cell(20, 20) == Cell::Empty);
    s.paint(20, 20, 0, Brush::Wall);
    s.paint(20, 20, 0, Brush::Ground(MUD));
    assert!(s.ground(20, 20) == MUD && s.cell(20, 20) == Cell::Empty);
    s.paint(20, 20, 0, Brush::Wall);
    assert!(s.ground(20, 20) == 0 && s.cell(20, 20) == Cell::Wall);
}

#[test]
fn lama_atrasa_a_formiga_tres_vezes() {
    let steps = |mud: bool| {
        let mut s = Sim::new(1, 1);
        s.set_ground(&vec![mud as u8; W * H]);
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
        s.paint(W as i32 / 2, M, 12, Brush::Ground(MUD));
        s.paint(W as i32 / 2, M, 6, Brush::Food);
        s.set_rain(true);
        s.set_regrow(true);
        s.curve(1700, 1700);
        s.hash()
    };
    assert_eq!(run(), run());
}

/// Uma formiga sozinha, com o chão todo do tipo `g`, depois de sair do ninho.
fn on(g: u8) -> Sim {
    let mut s = Sim::new(1, 1);
    s.set_ground(&vec![g; W * H]);
    s
}

#[test]
fn areia_apaga_a_trilha_mais_depressa() {
    let trail = |g: u8| {
        let mut s = Sim::new(1, 500);
        s.set_ground(&vec![g; W * H]);
        s.paint(W as i32 / 2 + 30, M, 6, Brush::Food);
        s.curve(600, 600);
        s.set_ants(0);
        s.curve(60, 60);
        s.routes().iter().map(|&v| v as u32).sum::<u32>()
    };
    let (firm, sand) = (trail(0), trail(SAND));
    assert!(sand * 4 < firm, "areia {sand}, firme {firm}");
}

#[test]
fn mato_encurta_o_sensor_ate_o_minimo() {
    let reach = |g: u8, dist: f32| {
        let mut s = on(g);
        s.set_param("sensor_dist", dist);
        s.curve(20, 20);
        s.inspect(0).unwrap().2.reach[1]
    };
    assert_eq!((reach(0, 8.0), reach(GRASS, 8.0)), (8.0, 4.0));
    assert_eq!(reach(GRASS, 3.0), 2.0);
}

#[test]
fn espinhos_matam_aos_poucos_sem_perder_comida() {
    let mut s = Sim::new(1, 1000);
    let half = |x: usize| if x > W / 2 + 10 { THORNS } else { 0 };
    s.set_ground(&(0..W * H).map(|i| half(i % W)).collect::<Vec<_>>());
    s.paint(W as i32 / 2 + 30, M, 6, Brush::Food);
    let food = s.food_left();
    let carried = |s: &Sim| s.carrying_of(0) as u32;
    for _ in 0..1000 {
        s.step();
        assert_eq!(s.food_left() + s.collected() + carried(&s), food);
    }
    let left = s.ants_of(0);
    assert!((200..950).contains(&left), "sobraram {left}");
}

#[test]
fn correnteza_empurra_no_sentido_dela_e_nao_atravessa_parede() {
    for (k, (dx, dy)) in [(1, 0), (0, 1), (-1, 0), (0, -1)].into_iter().enumerate() {
        let mut s = Sim::new(1, 300);
        s.set_ground(&vec![CURRENT + k as u8; W * H]);
        // Muro com 1 célula de espessura no caminho da correnteza.
        for t in -130..=130 {
            s.paint(
                128 + dx * 40 + dy * t,
                72 + dy * 40 + dx * t,
                0,
                Brush::Wall,
            );
        }
        let mut mean = 0.0;
        for t in 0..70 {
            s.step();
            for a in s.ants() {
                let d = (a.x - 128.5) * dx as f32 + (a.y - 72.5) * dy as f32;
                assert!(d < 40.0, "sentido {k}: atravessou, {d}");
                assert_ne!(s.cell(a.x as usize, a.y as usize), Cell::Wall);
                mean += if t == 29 { d / 300.0 } else { 0.0 };
            }
        }
        // Em 30 ticks são 15 empurrões, menos os dentro do ninho; os passos se anulam na média.
        assert!((10.0..17.0).contains(&mean), "sentido {k}: média {mean}");
    }
}

#[test]
fn todo_chao_e_deterministico_e_a_lupa_acerta() {
    let make = || {
        let mut s = Sim::with_colonies(4, 200, 2);
        let g = |i: usize| ((i % W) / 16 + (i / W) / 16) as u8 % 9;
        s.set_ground(&(0..W * H).map(g).collect::<Vec<_>>());
        s.paint(128, M, 8, Brush::Food);
        s
    };
    let (mut a, mut b) = (make(), make());
    for t in 0..800 {
        let plan: Vec<_> = a
            .ants()
            .iter()
            .map(|x| a.inspect(x.id).unwrap().1)
            .collect();
        a.step();
        for n in &plan {
            if let Some(x) = a.ants().iter().find(|x| x.id == n.id) {
                assert_eq!((x.x, x.y), (n.x, n.y), "tick {t}, formiga {}", n.id);
            }
        }
        b.step();
    }
    assert_eq!(a.hash(), b.hash());
    for s in [&mut a, &mut b] {
        s.set_collision(true);
        s.curve(400, 400);
    }
    assert_eq!(a.hash(), b.hash());
}
