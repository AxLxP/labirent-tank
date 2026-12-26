// Every text of the app, in English and Turkish.
import { C } from './engine/settings.js';

export const prefs = {
  get: (k, d = null) => { try { const v = localStorage.getItem('lt_' + k); return v === null ? d : JSON.parse(v); } catch (_) { return d; } },
  set: (k, v) => { try { localStorage.setItem('lt_' + k, JSON.stringify(v)); } catch (_) {} },
};

const TEXTS = {
  en: {
    single: 'Single player', host: 'Open room', join: 'Join room', settings: 'Settings', name: 'Your name', player: 'Player',
    singleSub: 'You against 1–7 bots', hostSub: 'Friends join over Wi-Fi or hotspot', joinSub: 'Join a friend\'s room',
    back: 'Back', close: 'Close', start: 'Start', leave: 'Leave',
    rooms: 'Rooms on this network', noRooms: 'Searching… Both phones must be on the same Wi-Fi or hotspot.', byAddr: 'Join by address',
    connect: 'Connect', connecting: 'Connecting…', joinNote: 'If the room is not listed, type the address shown on the host\'s screen.', other: 'different version',
    failed: 'Could not connect.', lost: 'The connection was lost.', closed: 'The room was closed.', full: 'The room is full.',
    badAddr: 'Type an address like 192.168.1.23:8480.', version: 'The phones have different versions of the app. Install the same APK on all of them.',
    openFail: 'Could not open the room: ', startFail: 'Could not start the game: ',
    noNet: 'This phone is not connected to a Wi-Fi or hotspot.', address: 'Address',
    players: 'Players', addBot: 'Add bot', you: 'you', hostTag: 'host', levelLabel: 'Difficulty', levels: ['Easy', 'Medium', 'Hard', 'Very hard'],
    map: 'Map size', maps: ['Small', 'Medium', 'Large'], mapNote: 'The frame shows how much you see on your screen.',
    mode: 'Mode', ffa: 'Free-for-all', teams: 'Teams', teamNames: ['Red team', 'Blue team'], split: 'Teams are', splitPick: 'chosen by players', splitAuto: 'mixed automatically',
    ff: 'Friendly fire', on: 'On', off: 'Off', time: 'Round time', target: 'Match target', unlimited: 'Unlimited', secs: n => n + ' s',
    nRounds: n => n + ' rounds', nPoints: n => n + ' points', joinTeam: 'Join',
    need2: 'Add a bot or wait for a player.', needTeams: 'Both teams need a player.', waitHost: n => n + ' starts the game…',
    getReady: 'Get ready!', wonRound: 'You won the round!', roundWonBy: n => n + ' wins the round', teamWonRound: n => n + ' wins the round',
    timeUp: 'Time is up: nobody wins', nobody: 'Nobody survived', matchWon: n => n + ' wins the match!', draw: 'Draw!', backLobby: 'Going back…',
    killSelf: n => n + ' hit themselves', late: 'You join in the next round.', paused: 'Paused', menu: 'Menu', resume: 'Resume', toLobby: 'End match', leaveGame: 'Leave game',
    score: 'Score', kd: 'hits / hit', targetTag: n => 'Target: ' + n, watching: 'Watching:',
    language: 'Language', swap: 'Fire button', right: 'Right', left: 'Left', control: 'Joystick', controls: ['By direction', 'Tank style'],
    controlNotes: ['The tank goes where you push. A light push only turns it, to aim.', 'Up/down drives, left/right turns the tank.'],
    wholeMap: 'Whole map', watchPlayers: 'Watch players', size: 'Button size', sizes: ['Small', 'Medium', 'Large'], powers: 'Power-ups',
    pw: ['', 'Laser', 'Gatling', 'Frag bomb', 'Homing missile', 'Mine', 'Shield', 'Speed', 'Invisibility', 'Aim line'],
    pwDesc: ['', 'Passes through walls, bends towards opponents', `Hold fire: ${C.gatling_ammo} bullets / ${C.gatling_time} s`, 'Press again: bursts into shards',
      'Follows an opponent; if it loses them it locks on to anyone, even you', `${C.mine_count} mines, soon hidden from opponents`, `${C.shield_time} s or 1 hit`, `${C.speed_time} s faster`,
      `Opponents cannot see you for ${C.invis_time} s; firing ends it`, `See your bullet's path for ${C.aim_time} s`],
    net: 'Delay', fps: 'FPS',
  },
  tr: {
    single: 'Tek Kişilik', host: 'Oda Kur', join: 'Odaya Katıl', settings: 'Ayarlar', name: 'Adın', player: 'Oyuncu',
    singleSub: '1–7 bota karşı oyna', hostSub: 'Arkadaşların Wi-Fi veya hotspot ile katılır', joinSub: 'Arkadaşının odasına gir',
    back: 'Geri', close: 'Kapat', start: 'Başlat', leave: 'Çık',
    rooms: 'Bu ağdaki odalar', noRooms: 'Aranıyor… Telefonlar aynı Wi-Fi\'da veya hotspot\'ta olmalı.', byAddr: 'Adresle katıl',
    connect: 'Bağlan', connecting: 'Bağlanılıyor…', joinNote: 'Oda listede çıkmazsa oda sahibinin ekranındaki adresi yaz.', other: 'farklı sürüm',
    failed: 'Bağlanılamadı.', lost: 'Bağlantı koptu.', closed: 'Oda kapandı.', full: 'Oda dolu.',
    badAddr: '192.168.1.23:8480 gibi bir adres yaz.', version: 'Telefonlardaki uygulama sürümleri farklı. Hepsine aynı APK\'yı kurun.',
    openFail: 'Oda kurulamadı: ', startFail: 'Oyun başlatılamadı: ',
    noNet: 'Bu telefon bir Wi-Fi\'a veya hotspot\'a bağlı değil.', address: 'Adres',
    players: 'Oyuncular', addBot: 'Bot ekle', you: 'sen', hostTag: 'oda sahibi', levelLabel: 'Zorluk', levels: ['Kolay', 'Orta', 'Zor', 'Çok zor'],
    map: 'Harita büyüklüğü', maps: ['Küçük', 'Orta', 'Büyük'], mapNote: 'Çerçeve, ekranında haritanın ne kadarını göreceğini gösterir.',
    mode: 'Mod', ffa: 'Herkes tek', teams: 'Takımlı', teamNames: ['Kırmızı takım', 'Mavi takım'], split: 'Takımlar', splitPick: 'oyuncular seçer', splitAuto: 'otomatik karışır',
    ff: 'Dost ateşi', on: 'Açık', off: 'Kapalı', time: 'Round süresi', target: 'Maç hedefi', unlimited: 'Sınırsız', secs: n => n + ' sn',
    nRounds: n => n + ' round', nPoints: n => n + ' puan', joinTeam: 'Geç',
    need2: 'Bot ekle veya bir oyuncu bekle.', needTeams: 'İki takımda da oyuncu olmalı.', waitHost: n => n + ' oyunu başlatacak…',
    getReady: 'Hazır ol!', wonRound: 'Roundu kazandın!', roundWonBy: n => 'Roundu ' + n + ' kazandı', teamWonRound: n => 'Roundu ' + n + ' kazandı',
    timeUp: 'Süre doldu: kazanan yok', nobody: 'Kimse ayakta kalmadı', matchWon: n => 'Maçı ' + n + ' kazandı!', draw: 'Berabere!', backLobby: 'Geri dönülüyor…',
    killSelf: n => n + ' kendini vurdu', late: 'Bir sonraki roundda katılacaksın.', paused: 'Duraklatıldı', menu: 'Menü', resume: 'Devam et', toLobby: 'Maçı bitir', leaveGame: 'Oyundan çık',
    score: 'Skor', kd: 'vurdu / vuruldu', targetTag: n => 'Hedef: ' + n, watching: 'İzlenen:',
    language: 'Dil', swap: 'Ateş düğmesi', right: 'Sağda', left: 'Solda', control: 'Joystick', controls: ['Yöne göre', 'Tank tarzı'],
    controlNotes: ['Tank ittiğin yöne gider. Hafif itersen yalnızca döner, nişan almak için.', 'İleri/geri sürer, sağ/sol tankı döndürür.'],
    wholeMap: 'Tüm harita', watchPlayers: 'Oyuncu izle', size: 'Düğme boyutu', sizes: ['Küçük', 'Orta', 'Büyük'], powers: 'Güçler',
    pw: ['', 'Lazer', 'Makineli', 'Parça bombası', 'Güdümlü füze', 'Mayın', 'Kalkan', 'Hız', 'Görünmezlik', 'Nişan çizgisi'],
    pwDesc: ['', 'Duvarlardan geçer, rakibe kıvrılır', `Ateşi basılı tut: ${C.gatling_ammo} mermi / ${C.gatling_time} sn`, 'Tekrar bas: parçalara ayrılır',
      'Rakibi takip eder; kaybederse gördüğüne kilitlenir, sana bile', `${C.mine_count} mayın, kısa sürede rakipten gizlenir`, `${C.shield_time} sn veya 1 isabet`, `${C.speed_time} sn daha hızlı`,
      `Rakip seni ${C.invis_time} sn göremez; ateş edince biter`, `Merminin yolunu ${C.aim_time} sn görürsün`],
    net: 'Gecikme', fps: 'FPS',
  },
};
export let lang = prefs.get('language') || (/^tr/i.test(navigator.language) ? 'tr' : 'en');
export function setLang(l) { lang = l; prefs.set('language', l); }
export function T(key, ...a) { const v = TEXTS[lang][key]; return typeof v === 'function' ? v(...a) : v; }
export const esc = (s) => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
