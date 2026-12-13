use ant_sim::*;

// Formigas com comida devem voltar ao ninho em vez de andar em círculos ou ir e voltar.
// Mede, entre os ticks 400 e 1200 (ainda há comida), a fração das formigas com comida que carregam há mais de
// 300 ticks (perdidas: a comida fica a 60 células, ~60–120 ticks de viagem).
fn perdidas(seed: u64) -> (f32, u32) {
    let mut s = Sim::new(seed, 600);
    s.paint(W as i32 / 2 + 60, H as i32 / 2 - 20, 6, Brush::Food);
    let (mut lost, mut carrying) = (0u32, 0u32);
    for t in 0..1200 {
        s.step();
        if t >= 400 && t % 25 == 0 {
            for a in s.ants().iter().filter(|a| a.carrying) {
                carrying += 1;
                lost += (a.age > 300) as u32;
            }
        }
    }
    (lost as f32 / carrying.max(1) as f32, s.collected())
}

#[test]
fn formigas_com_comida_voltam_para_casa() {
    let r: Vec<_> = (1..=5).map(perdidas).collect();
    let lost = r.iter().map(|x| x.0).sum::<f32>() / 5.0;
    let collected: u32 = r.iter().map(|x| x.1).sum();
    println!("perdidas {:.1}% · coletadas {collected}", lost * 100.0);
    // Antes de ler o sentido da trilha e explorar sem trilha: 13,2% perdidas, 8553 coletadas.
    // Com o sentido da trilha: ~10% e ~10400. Com integração de caminho perfeita: 0% e 11237.
    // Com erro acumulado (drift 0,06): 2,5% e 11159; sem o feromônio de casa seriam 4,2% e 11059.
    assert!(
        lost < 0.04,
        "{:.1}% das formigas com comida perdidas",
        lost * 100.0
    );
    assert!(collected > 10900, "coletou só {collected}");
}

#[test]
fn vias_aparecem_entre_ninho_e_comida() {
    let mut s = Sim::new(1, 600);
    s.paint(W as i32 / 2 + 60, H as i32 / 2 - 20, 6, Brush::Food);
    assert!(s.routes().iter().all(|&v| v == 0));
    for _ in 0..600 {
        s.step();
    }
    // Meio do caminho entre ninho (128, 72) e comida (188, 52): alguma célula forte por perto.
    let r = s.routes();
    let forte = (-6i32..=6)
        .flat_map(|dy| (-6i32..=6).map(move |dx| (dx, dy)))
        .any(|(dx, dy)| r[((62 + dy) as usize) * W + (158 + dx) as usize] > 40);
    assert!(forte);
}

fn com_parede(seed: u64) -> u32 {
    let mut s = Sim::new(seed, 600);
    s.paint(W as i32 / 2 + 60, H as i32 / 2, 6, Brush::Food);
    // Parede vertical no meio do caminho, com passagem por cima e por baixo.
    for y in H as i32 / 2 - 25..=H as i32 / 2 + 25 {
        s.paint(W as i32 / 2 + 30, y, 1, Brush::Wall);
    }
    for _ in 0..2000 {
        s.step();
    }
    s.collected()
}

#[test]
fn parede_entre_ninho_e_comida_nao_trava_a_volta() {
    let total: u32 = (1..=4).map(com_parede).sum();
    println!("com parede: coletadas {total}");
    // Sem integração de caminho: 5807. Com ela e sem olhar a parede: ~1000 por seed (presas).
    // Com erro acumulado: 5129; sem o feromônio de casa, 3364: é ele que guia o contorno.
    assert!(total > 4600, "coletou só {total}");
}

#[test]
fn feromonio_compensa_o_erro_do_rumo_ao_ninho() {
    // O feromônio tem prioridade sobre o vetor do ninho; o vetor (com o erro do slider "Erro do rumo")
    // só vale sem trilha à vista ou depois de STUCK_AGE ticks. Por isso um erro alto quase não pesa.
    let rodar = |drift: f32| {
        let mut s = Sim::new(1, 600);
        s.set_param("drift", drift);
        s.paint(W as i32 / 2 + 60, H as i32 / 2 - 20, 6, Brush::Food);
        for _ in 0..1200 {
            s.step();
        }
        s.collected()
    };
    let (certo, torto) = (rodar(0.0), rodar(0.2));
    println!("drift 0: {certo} · drift 0,2: {torto}");
    assert!(
        torto > certo * 3 / 4,
        "erro alto derrubou a coleta: {certo} contra {torto}"
    );
}
