use ant_sim::*;
use std::collections::HashSet;

// Com colisão, duas formigas nunca ficam na mesma célula fora da zona livre do ninho (raio 10, maior que o disco do ninho); sem ela, ficam.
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
            .filter(|a| {
                s.nests()
                    .iter()
                    .all(|&(nx, ny)| (a.x.floor() + 0.5 - nx).hypot(a.y.floor() + 0.5 - ny) > 10.0)
            })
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

// A colisão não pode virar ruído: com ela, a coleta fica perto da de sem colisão (antes do desvio lateral e
// do raio livre: 24%; com desvio, ~70%; com a prioridade de quem carrega, mais ainda), poucas carregadoras se perdem e poucas formigas livres cercam uma perdida.
fn medida(collision: bool, seed: u64) -> (u32, f32) {
    let mut s = Sim::new(seed, 800);
    s.set_collision(collision);
    s.paint(W as i32 / 2 + 60, H as i32 / 2 - 20, 6, Brush::Food);
    let (mut lost, mut carrying) = (0u32, 0u32);
    for t in 0..2000 {
        s.step();
        if t >= 600 && t % 25 == 0 {
            for a in s.ants().iter().filter(|a| a.carrying) {
                carrying += 1;
                lost += (a.age > 300) as u32;
            }
        }
    }
    (s.collected(), lost as f32 / carrying.max(1) as f32)
}

#[test]
fn colisao_nao_destroi_as_trilhas() {
    let sem: u32 = (1..=3).map(|s| medida(false, s).0).sum();
    let com: Vec<_> = (1..=3).map(|s| medida(true, s)).collect();
    let coletadas: u32 = com.iter().map(|x| x.0).sum();
    let perdidas = com.iter().map(|x| x.1).sum::<f32>() / 3.0;
    println!(
        "sem {sem} · com {coletadas} · perdidas {:.1}%",
        perdidas * 100.0
    );
    assert!(
        coletadas * 10 > sem * 8,
        "coletou {coletadas} contra {sem} sem colisão"
    );
    assert!(perdidas < 0.12, "{:.1}% perdidas", perdidas * 100.0);
}

// Corredor de uma célula com formigas nos dois sentidos: só dá para passar trocando de lugar.
#[test]
fn vazia_abre_caminho_para_a_carregada() {
    let entregue = |collision: bool| {
        let mut s = Sim::new(1, 120);
        let (cx, cy) = (W as i32 / 2, H as i32 / 2);
        // Longe da zona livre do ninho, onde a colisão não vale.
        for y in (0..H as i32).filter(|&y| y != cy) {
            for x in cx + 14..cx + 24 {
                s.paint(x, y, 0, Brush::Wall);
            }
        }
        s.paint(cx + 34, cy, 5, Brush::Food);
        s.set_collision(collision);
        s.curve(2500, 2500);
        s.collected()
    };
    let (sem, com) = (entregue(false), entregue(true));
    println!("corredor de 1 célula: sem {sem} · com {com}");
    assert!(sem > 0 && com * 3 > sem, "com {com}, sem {sem}");
}
