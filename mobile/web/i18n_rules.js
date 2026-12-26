// Texts of the game rules in the settings (engine/rules.js): name of every category; for every rule [name, unit, explanation].
// Units: s seconds, u/s map units per second (a cell is 40 units at first), % a share, x times, deg degrees, on switch.
export const RULE_TEXTS = {
  en: {
    cats: { tank: 'Tank and round', bullet: 'Normal bullet', maze: 'Maze', items: 'Power-ups: how many', weights: 'Power-ups: which ones', laser: 'Laser', gatling: 'Gatling', bomb: 'Frag bomb', missile: 'Homing missile', mine: 'Mine', passive: 'Shield, speed, invisibility, aim line', bots: 'Bots', flag: 'Capture the flag, hold the area' },
    units: { s: ' s', 'u/s': '', '%': '%', x: '×', deg: '°', 'deg/s': '°/s' },
    weights: ['How often it appears compared with the others', 'Off'],
    rules: {
      tank_speed: ['Speed', 'u/s', 'A corridor cell is 40 wide at first'], tank_back_ratio: ['Reversing', '%', 'Share of the forward speed'], turn_speed: ['Turning speed', 'deg/s'], tank_r: ['Tank size', '', 'Never bigger than the corridors allow'], fire_cooldown: ['Time between shots', 's'],
      start_time: ['Wait at the start of a round', 's'], round_over_time: ['Wait after a round', 's'],
      bullet_speed: ['Speed', 'u/s'], bullet_life: ['Lifetime', 's'], max_bounces: ['Bounces', '', 'Also for gatling bullets and shards'], max_bullets: ['Bullets at once', '', 'Of one tank'], bullet_r: ['Size', ''],
      braid_chance: ['Open paths', '%', 'Dead ends that are opened: 0% many dead ends, 100% hardly any'], cell_size: ['Corridor width', '', 'Wider: a bigger map and more space'], wall_t: ['Wall thickness', ''],
      item_min_delay: ['Shortest wait', 's', 'Until the next power-up'], item_max_delay: ['Longest wait', 's'], item_max: ['Most at once', '', '0: no power-ups'], item_life: ['Lies there for', 's'], item_scale: ['More on big maps', 'on', 'On maps bigger than "Large", to match their area'],
      laser_charge: ['Aiming time', 's'], laser_max_len: ['Range', ''], laser_turn: ['How fast it bends', 'deg', 'Towards an opponent, per unit of its way; 0: straight'], laser_max_bend: ['Bends at most', 'deg'], laser_cone: ['Finds opponents within', 'deg', 'Of the direction of the shot'], laser_show: ['Visible for', 's'],
      gatling_ammo: ['Bullets', ''], gatling_time: ['Usable for', 's', 'After the first shot'], gatling_rate: ['Time between shots', 's'], gatling_speed: ['Bullet speed', 'u/s'], gatling_life: ['Bullet lifetime', 's'], gatling_spread: ['Spread', 'deg'],
      bomb_speed: ['Speed', 'u/s'], bomb_fuse: ['Explodes after', 's'], shard_count: ['Shards', ''], shard_speed: ['Shard speed', 'u/s'], shard_life: ['Shard lifetime', 's'],
      missile_speed: ['Speed', 'u/s'], missile_life: ['Flies for', 's'], missile_turn: ['Turning speed', 'deg/s', 'Towards an opponent it sees'], missile_turn_nav: ['Turning speed at corners', 'deg/s'], missile_lose_time: ['Loses the lock after', 's', 'Without seeing the opponent'], missile_straight: ['Flies straight first', 's'], missile_safe: ['Cannot hit you for', 's'],
      mine_count: ['Mines', ''], mine_arm: ['Armed after', 's'], mine_hide: ['Hidden after', 's'],
      shield_time: ['Shield', 's'], speed_time: ['Speed: time', 's'], speed_mul: ['Speed: factor', 'x'], invis_time: ['Invisibility', 's'], aim_time: ['Aim line', 's'],
      bot_hint: ['Goes looking for opponents after', 's', 'Only on maps bigger than "Large": a bot that has seen nobody for so long goes near the nearest opponent, without knowing the exact place'],
      flag_back: ['Back after a hit', 's'], flag_safe: ['Protected after coming back', 's', 'Firing, taking a flag or entering the area ends it'], flag_lie: ['Flag on the ground goes home after', 's'],
    },
  },
  tr: {
    cats: { tank: 'Tank ve round', bullet: 'Normal mermi', maze: 'Labirent', items: 'Güçler: ne kadar çıksın', weights: 'Güçler: hangileri çıksın', laser: 'Lazer', gatling: 'Makineli', bomb: 'Parça bombası', missile: 'Güdümlü füze', mine: 'Mayın', passive: 'Kalkan, hız, görünmezlik, nişan', bots: 'Botlar', flag: 'Bayrak kapma ve alan tutma' },
    units: { s: ' sn', 'u/s': '', '%': '%', x: '×', deg: '°', 'deg/s': '°/sn' },
    weights: ['Diğerlerine göre ne sıklıkta çıkacağı', 'Kapalı'],
    rules: {
      tank_speed: ['Hız', 'u/s', 'Koridorun bir hücresi başlangıçta 40 birim'], tank_back_ratio: ['Geri gitme', '%', 'İleri hızın yüzdesi'], turn_speed: ['Dönme hızı', 'deg/s'], tank_r: ['Tank boyutu', '', 'Koridora sığacak kadar büyüyebilir'], fire_cooldown: ['İki atış arası', 's'],
      start_time: ['Round başında bekleme', 's'], round_over_time: ['Round sonunda bekleme', 's'],
      bullet_speed: ['Hız', 'u/s'], bullet_life: ['Ömür', 's'], max_bounces: ['Sekme sayısı', '', 'Makineli mermileri ve bomba parçaları için de geçerli'], max_bullets: ['Aynı anda mermi', '', 'Bir tankın sahadaki mermisi'], bullet_r: ['Boyut', ''],
      braid_chance: ['Açık yollar', '%', 'Açılan çıkmazlar: %0 çok çıkmaz sokak, %100 neredeyse hiç'], cell_size: ['Koridor genişliği', '', 'Genişledikçe harita da büyür'], wall_t: ['Duvar kalınlığı', ''],
      item_min_delay: ['En kısa bekleme', 's', 'Sıradaki güç çıkana kadar'], item_max_delay: ['En uzun bekleme', 's'], item_max: ['Aynı anda en fazla', '', '0: hiç güç çıkmaz'], item_life: ['Yerde kalma süresi', 's'], item_scale: ['Büyük haritada artsın', 'on', '“Büyük”ten büyük haritalarda alanla birlikte artar'],
      laser_charge: ['Nişan süresi', 's'], laser_max_len: ['Menzil', ''], laser_turn: ['Kıvrılma hızı', 'deg', 'Rakibe doğru, gittiği her birimde; 0: düz gider'], laser_max_bend: ['En çok kıvrılma', 'deg'], laser_cone: ['Rakibi bulma açısı', 'deg', 'Atış yönüne göre'], laser_show: ['Görünme süresi', 's'],
      gatling_ammo: ['Mermi sayısı', ''], gatling_time: ['Kullanma süresi', 's', 'İlk atıştan sonra'], gatling_rate: ['İki atış arası', 's'], gatling_speed: ['Mermi hızı', 'u/s'], gatling_life: ['Mermi ömrü', 's'], gatling_spread: ['Sapma', 'deg'],
      bomb_speed: ['Hız', 'u/s'], bomb_fuse: ['Patlama süresi', 's'], shard_count: ['Parça sayısı', ''], shard_speed: ['Parça hızı', 'u/s'], shard_life: ['Parça ömrü', 's'],
      missile_speed: ['Hız', 'u/s'], missile_life: ['Uçuş süresi', 's'], missile_turn: ['Dönme hızı', 'deg/s', 'Gördüğü rakibe doğru'], missile_turn_nav: ['Köşelerde dönme hızı', 'deg/s'], missile_lose_time: ['Kilidi kaybetme', 's', 'Rakibi görmeden geçen süre'], missile_straight: ['Önce düz gitme', 's'], missile_safe: ['Seni vuramaz', 's'],
      mine_count: ['Mayın sayısı', ''], mine_arm: ['Kurulma süresi', 's'], mine_hide: ['Gizlenme süresi', 's'],
      shield_time: ['Kalkan', 's'], speed_time: ['Hız: süre', 's'], speed_mul: ['Hız: kaç kat', 'x'], invis_time: ['Görünmezlik', 's'], aim_time: ['Nişan çizgisi', 's'],
      bot_hint: ['Rakip aramaya çıkma', 's', 'Yalnızca “Büyük”ten büyük haritalarda: bu kadar süre kimseyi görmeyen bot en yakın rakibin bölgesine gider, tam yerini bilmez'],
      flag_back: ['Vurulunca dönüş', 's'], flag_safe: ['Dönünce koruma', 's', 'Ateş etmek, bayrak almak veya alana girmek bitirir'], flag_lie: ['Yerdeki bayrak üsse döner', 's'],
    },
  },
};
