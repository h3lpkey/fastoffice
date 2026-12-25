"use strict";

// Keys match Database.languages in Startup Company 1.24, including cn, kr, jp, br and cz.
// Keep report identifiers stable. Only the menu and profiler use translated labels.
const fields =
  "original light on off hide ms max support skipped export saved frame backlog update loadEmployeeSpeeds loadEmployeeStats produceAll onNewHour floorDraw itemsDraw floor layout queueWork overlayDraw workerDispatch digest save".split(
    " "
  );
const rows = {
  en: "Original|Light|On|Off|Hide|ms|Max|Support & inventory|Skipped draws|Save report|Report saved|Frame|Queued desks|Simulation|Work speeds|Staff stats|Production|New hour|Floor drawing|Objects|Floor change|Label positions|Queue processing|Labels|Background tasks|UI update|Saving",
  ru: "Обычный|Лёгкий|Вкл|Выкл|Скрыть|мс|Макс|Поддержка и запасы|Пропущено отрисовок|Сохранить отчёт|Отчёт сохранён|Кадр|Столов в очереди|Симуляция|Скорость работы|Статистика персонала|Производство|Смена часа|Отрисовка этажа|Объекты|Смена этажа|Позиции меток|Обработка очереди|Метки|Фоновые задачи|Обновление интерфейса|Сохранение",
  fr: "Normal|Léger|Activé|Désactivé|Masquer|ms|Max|Assistance et stocks|Rendus ignorés|Enregistrer le rapport|Rapport enregistré|Image|Bureaux en attente|Simulation|Vitesse de travail|Stats du personnel|Production|Nouvelle heure|Rendu de l’étage|Objets|Changement d’étage|Position des étiquettes|Traitement de la file|Étiquettes|Tâches de fond|Actualisation de l’UI|Sauvegarde",
  de: "Standard|Leicht|An|Aus|Ausblenden|ms|Max|Support und Lager|Bilder übersprungen|Bericht speichern|Bericht gespeichert|Bild|Tische in Warteschlange|Simulation|Arbeitstempo|Personalstatistik|Produktion|Stundenwechsel|Etage zeichnen|Objekte|Etagenwechsel|Position der Labels|Warteschlange|Beschriftungen|Hintergrundaufgaben|UI aktualisieren|Speichern",
  cn: "标准|轻量|开|关|隐藏|毫秒|最大|客服与库存|跳过的绘制次数|保存报告|报告已保存|帧|排队的办公桌数|模拟|工作速度|员工统计|生产|整点更新|楼层绘制|物件|切换楼层|标签位置|队列处理|标签|后台任务|界面更新|存档",
  kr: "기본|경량|켜짐|꺼짐|숨기기|밀리초|최대|고객 지원 및 재고|건너뛴 렌더링|보고서 저장|보고서 저장됨|프레임|대기 중인 책상 수|시뮬레이션|작업 속도|직원 통계|생산|정각 처리|층 그리기|사물|층 전환|라벨 위치|대기열 처리|라벨|백그라운드 작업|화면 갱신|저장",
  tr: "Normal|Hafif|Açık|Kapalı|Gizle|ms|Maks|Destek ve stok|Atlanan çizimler|Raporu kaydet|Rapor kaydedildi|Kare|Bekleyen masalar|Simülasyon|Çalışma hızı|Çalışan verileri|Üretim|Saat değişimi|Kat çizimi|Nesneler|Kat değişimi|Etiket konumları|Kuyruk işleme|Etiketler|Arka plan işleri|Arayüz güncelleme|Kayıt",
  br: "Normal|Leve|Ativo|Inativo|Ocultar|ms|Máx|Suporte e estoque|Desenhos ignorados|Salvar relatório|Relatório salvo|Quadro|Mesas na fila|Simulação|Ritmo de trabalho|Dados da equipe|Produção|Virada de hora|Desenho do andar|Objetos|Troca de andar|Posição dos rótulos|Processamento da fila|Rótulos|Tarefas em segundo plano|Atualização da interface|Salvamento",
  es: "Normal|Ligero|Sí|No|Ocultar|ms|Máx|Soporte e inventario|Dibujos omitidos|Guardar informe|Informe guardado|Fotograma|Mesas en cola|Simulación|Ritmo de trabajo|Datos del personal|Producción|Cambio de hora|Dibujo de la planta|Objetos|Cambio de planta|Posición de etiquetas|Proceso de la cola|Etiquetas|Tareas en segundo plano|Actualizar interfaz|Guardado",
  it: "Normale|Leggero|Sì|No|Nascondi|ms|Max|Assistenza e scorte|Rendering saltati|Salva rapporto|Rapporto salvato|Fotogramma|Scrivanie in coda|Simulazione|Velocità di lavoro|Dati del personale|Produzione|Cambio d’ora|Disegno del piano|Oggetti|Cambio piano|Posizione etichette|Gestione coda|Etichette|Attività in background|Aggiornamento UI|Salvataggio",
  jp: "標準|軽量|オン|オフ|非表示|ミリ秒|最大|サポートと在庫|描画スキップ回数|レポートを保存|レポートを保存しました|フレーム|処理待ちの机の数|シミュレーション|作業速度|従業員統計|生産|毎時の処理|フロア描画|オブジェクト|フロア切替|ラベル位置|キュー処理|ラベル|バックグラウンド処理|画面更新|セーブ",
  nl: "Normaal|Licht|Aan|Uit|Verbergen|ms|Max|Support en voorraad|Overgeslagen beelden|Rapport opslaan|Rapport opgeslagen|Beeld|Bureaus in wachtrij|Simulatie|Werktempo|Personeelsstatistiek|Productie|Uurwisseling|Verdieping tekenen|Objecten|Verdieping wisselen|Labelposities|Wachtrij verwerken|Labels|Achtergrondtaken|Interface bijwerken|Opslaan",
  hu: "Normál|Könnyű|Be|Ki|Elrejtés|ms|Max|Ügyfélszolgálat és készlet|Kihagyott rajzolások|Jelentés mentése|Jelentés mentve|Képkocka|Várakozó asztalok|Szimuláció|Munkatempó|Dolgozói statisztikák|Termelés|Óraváltás|Emelet kirajzolása|Tárgyak|Emeletváltás|Címkék helye|Sor feldolgozása|Címkék|Háttérfeladatok|Felület frissítése|Mentés",
  cz: "Běžný|Lehký|Zap|Vyp|Skrýt|ms|Max|Podpora a zásoby|Přeskočená vykreslení|Uložit zprávu|Zpráva uložena|Snímek|Stoly ve frontě|Simulace|Rychlost práce|Statistiky zaměstnanců|Výroba|Změna hodiny|Vykreslení patra|Předměty|Změna patra|Pozice štítků|Zpracování fronty|Štítky|Úlohy na pozadí|Aktualizace rozhraní|Ukládání",
  pl: "Zwykły|Lekki|Wł.|Wył.|Ukryj|ms|Maks|Wsparcie i zapasy|Pominięte renderowania|Zapisz raport|Zapisano raport|Klatka|Biurka w kolejce|Symulacja|Tempo pracy|Statystyki pracowników|Produkcja|Zmiana godziny|Rysowanie piętra|Obiekty|Zmiana piętra|Pozycje etykiet|Obsługa kolejki|Etykiety|Zadania w tle|Odświeżanie interfejsu|Zapis",
  id: "Normal|Ringan|Aktif|Nonaktif|Sembunyikan|ms|Maks|Dukungan dan stok|Render dilewati|Simpan laporan|Laporan tersimpan|Bingkai|Meja dalam antrean|Simulasi|Kecepatan kerja|Statistik staf|Produksi|Pergantian jam|Menggambar lantai|Objek|Pindah lantai|Posisi label|Pemrosesan antrean|Label|Tugas latar belakang|Pembaruan antarmuka|Penyimpanan",
};

const catalog = Object.create(null);
for (const code of Object.keys(rows)) {
  const values = rows[code].split("|");
  const text = Object.create(null);
  fields.forEach((field, i) => {
    text[field] = values[i];
  });
  text.modes = [text.original, text.light, text.light + " + 30 FPS"];
  catalog[code] = text;
}
module.exports = (game) =>
  catalog[game && game.options && game.options.language] || catalog.en;
