use ant_sim::*;

fn mapa() -> Sim {
    let mut s = Sim::new(1, 0);
    s.paint(W as i32 / 2 + 20, H as i32 / 2, 4, Brush::Food);
    s.paint(W as i32 / 2 - 20, H as i32 / 2, 6, Brush::Wall);
    s
}

#[test]
fn copia_o_mapa() {
    let origem = mapa();
    let mut destino = Sim::new(9, 100);
    destino.set_map(&origem.map());
    assert_eq!(destino.map(), origem.map());
    assert_eq!(destino.food_left(), origem.food_left());
}

#[test]
fn ignora_mapa_invalido() {
    let mut s = mapa();
    let antes = s.map();
    s.set_map(&[1, 2, 3]);
    assert_eq!(s.map(), antes);

    // Ninho vindo de fora vira vazio, e o ninho da sim não pode ser apagado nem criado.
    s.set_map(&vec![2u8; W * H]);
    assert_eq!(s.cell(0, 0), Cell::Empty);
    assert_eq!(s.cell(W / 2, H / 2), Cell::Nest(0));
    assert_eq!(s.food_left(), 0);
}

#[test]
fn curva_de_coleta() {
    let rodar = |seed| {
        let mut s = Sim::new(seed, 300);
        s.set_map(&mapa().map());
        s.curve(2000, 100)
    };
    let c = rodar(3);
    assert_eq!(c.len(), 20);
    assert!(c.windows(2).all(|w| w[0] <= w[1]));
    assert!(*c.last().unwrap() > 0);
    assert_eq!(c, rodar(3));
    assert_eq!(Sim::new(1, 10).curve(10, 0).len(), 10);
}

#[test]
fn monte_grande_cabe_no_mapa() {
    let mut s = Sim::new(1, 0);
    let mut m = s.map();
    m[0] = 255; // 252 unidades: o máximo de um monte com comida largada
    s.set_map(&m);
    assert_eq!(s.cell(0, 0), Cell::Food(252));
    assert_eq!(s.map()[0], 255);
}
