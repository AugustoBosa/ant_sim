// Soldados: o alarme das mortes em combate chama formigas para defender o ninho.
use ant_sim::*;

const M: i32 = H as i32 / 2;

#[test]
fn so_vira_soldado_no_proprio_ninho() {
    let mut s = Sim::with_colonies(3, 500, 2);
    s.set_soldiers(true);
    s.set_param("aggression", 0.3);
    s.paint(W as i32 / 2, M, 8, Brush::Food);
    let mut changes = 0;
    for _ in 0..2500 {
        let before: std::collections::HashMap<_, _> =
            s.ants().iter().map(|a| (a.id, a.soldier)).collect();
        s.step();
        for a in s.ants() {
            if before.get(&a.id).is_some_and(|&old| a.soldier != old) {
                changes += 1;
                let at = s.cell(a.x as usize, a.y as usize);
                assert_eq!(at, Cell::Nest(a.colony), "trocou fora do ninho");
            }
        }
    }
    assert!(changes > 50, "{changes} trocas");
}

#[test]
fn sem_combate_ligar_nao_muda_nada() {
    let run = |on| {
        let mut s = Sim::with_colonies(1, 300, 2);
        s.set_soldiers(on);
        s.paint(W as i32 / 2, M, 6, Brush::Food);
        s.curve(800, 800);
        assert_eq!(s.soldiers_of(0), 0);
        s.ants().iter().map(|a| (a.x, a.y)).collect::<Vec<_>>()
    };
    assert_eq!(run(true), run(false));
}

#[test]
fn mortes_chamam_soldados_que_patrulham_perto_e_nao_carregam() {
    let mut s = Sim::with_colonies(2, 500, 2);
    s.set_soldiers(true);
    s.set_param("aggression", 0.3);
    s.paint(W as i32 / 2, M, 8, Brush::Food);
    let (mut most, mut far, mut seen) = (0, 0, 0);
    for _ in 0..2500 {
        s.step();
        most = most.max(s.soldiers_of(0));
        for a in s.ants().iter().filter(|a| a.soldier) {
            assert!(!a.carrying);
            let (nx, ny) = s.nests()[a.colony as usize];
            seen += 1;
            far += ((a.x - nx).hypot(a.y - ny) > 50.0) as u32;
        }
    }
    assert!(most > 20, "no máximo {most} soldados");
    assert!(far * 20 < seen, "{far} de {seen} longe do ninho");
}

#[test]
fn soldados_sao_deterministicas_a_lupa_acerta_e_desligar_limpa() {
    let make = || {
        let mut s = Sim::with_colonies(9, 300, 2);
        s.set_soldiers(true);
        s.set_param("aggression", 0.2);
        s.paint(W as i32 / 2, M, 6, Brush::Food);
        s
    };
    let (mut a, mut b) = (make(), make());
    for t in 0..1200 {
        let plan: Vec<_> = a
            .ants()
            .iter()
            .map(|x| a.inspect(x.id).unwrap().1)
            .collect();
        a.step();
        b.step();
        for n in &plan {
            if let Some(x) = a.ants().iter().find(|x| x.id == n.id) {
                assert_eq!((x.x, x.y), (n.x, n.y), "tick {t}, formiga {}", n.id);
            }
        }
    }
    assert_eq!(a.hash(), b.hash());
    a.set_soldiers(false);
    assert_eq!(a.soldiers_of(0), 0);
}
