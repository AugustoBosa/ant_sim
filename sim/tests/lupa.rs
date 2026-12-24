// Lupa: o que `inspect` conta é o que o tick seguinte faz.
use ant_sim::*;
use std::collections::HashSet;

/// Ponte com parede, lama e comida: passa por todos os ramos da decisão.
fn world() -> Sim {
    let mut s = Sim::with_colonies(5, 150, 2);
    s.paint(128, 72, 6, Brush::Food);
    s.paint(100, 60, 5, Brush::Wall);
    s.paint(100, 75, 4, Brush::Wall);
    s.paint(150, 72, 8, Brush::Ground(MUD));
    s
}

#[test]
fn a_lupa_preve_o_passo_de_toda_formiga() {
    let (mut s, mut courses, mut homing, mut steps) =
        (world(), HashSet::new(), HashSet::new(), HashSet::new());
    for t in 0..1500 {
        let seen: Vec<_> = s.ants().iter().map(|a| s.inspect(a.id).unwrap()).collect();
        s.step();
        for ((_, next, why), a) in seen.iter().zip(s.ants()) {
            assert_eq!((next.x, next.y), (a.x, a.y), "tick {t}, formiga {}", a.id);
            courses.insert(format!("{:?}", why.course));
            homing.insert(format!("{:?}", why.homing));
            steps.insert(format!("{:?}", why.step));
        }
    }
    assert_eq!((courses.len(), homing.len(), steps.len()), (6, 3, 3));
}

#[test]
fn olhar_nao_muda_a_simulacao() {
    let (mut a, mut b) = (world(), world());
    for _ in 0..300 {
        for id in 0..300 {
            b.inspect(id);
        }
        a.step();
        b.step();
    }
    assert_eq!(a.hash(), b.hash());
}

#[test]
fn acha_a_formiga_mais_perto_e_so_no_raio() {
    let mut s = Sim::new(1, 50);
    s.curve(30, 30);
    let a = s.ants()[7];
    assert_eq!(s.ant_near(a.x, a.y, 0.1), Some(a.id));
    assert_eq!(s.ant_near(0.0, 0.0, 5.0), None);
    assert!(s.inspect(9999).is_none());
}
