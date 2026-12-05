// What the city's NPCs say (speech bubbles), and the rival courier companies. Casual Indonesian.
// All companies are fictional, with original colours: none resembles a real courier brand.
export const COMPANIES = [
  { key: 'petir', name: 'PETIR KIRIM', short: 'PETIR', color: 0xffd23f, accent: 0x1d3557, css: '#ffd23f', tagline: 'Secepat kilat!' },
  { key: 'siput', name: 'SIPUT XPRESS', short: 'SIPUT', color: 0x7ac74f, accent: 0xf4f4f4, css: '#7ac74f', tagline: 'Pelan tapi pasti' },
  { key: 'kuy', name: 'KIRIM KUY', short: 'KUY', color: 0x1fb5ad, accent: 0x073b4c, css: '#1fb5ad', tagline: 'Gas terus, Kak!' },
];

export const LINES = {
  // A rival passes the player.
  overtake: ['Duluan ya, Bang!', 'Minggir dikit, Bos!', 'Permisi, ngebut dulu!', 'Order saya lebih banyak, hehe!', 'Kalah cepet, Bang!', 'Dadah, kurir lambat!'],
  // A rival at its depot or the hub, chatting with another rival.
  banter: ['Rebutan order lagi, Bro?', 'Hari ini rame banget!', 'Bensin naik lagi, ya ampun.', 'Bos saya galak banget.', 'Udah makan belum, Bro?', 'Order COD lagi... deg-degan.'],
  // A rival drops a parcel at a house.
  rivalDrop: ['Pakeeet!', 'Paket, Bu!', 'Permisi, paket!', 'Kiriman, Pak!'],
  // The player hits a vehicle.
  hitCar: ['Woy! Liat-liat dong!', 'Mobil saya baru dicuci!', 'Astaga, Mas!', 'Punya mata nggak sih?!', 'Bayar body repair ya!'],
  hitMoto: ['Aduh! Hati-hati, Mas!', 'Eh eh eh, nyenggol!', 'Spion saya, Mas!', 'Waduh, pelan-pelan!'],
  hitRival: ['Woy, sesama kurir jangan gitu!', 'Paket saya, Bang!', 'Sengaja ya?!', 'Nanti saya laporin ke grup!'],
  // A vehicle stuck behind the player honks.
  blocked: ['Maju dong, Mas!', 'Tin tin! Jalan!', 'Ngelamun ya, Mas?', 'Ayo, ayo!'],
  // Pedestrians.
  dodge: ['Eh copot, eh copot!', 'Astaghfirullah!', 'Woy, pelan!', 'Hampir aja!', 'Ya ampun, ngebut!', 'Mak!'],
  hitPed: ['Aduh! Kaki saya!', 'Mas! Ganti rugi!', 'Aduuuh... pinggang saya...', 'Nggak liat orang apa?!'],
  getUp: ['Untung nggak papa...', 'Lain kali hati-hati!', 'Huh, kurir jaman sekarang...'],
  greet: ['Pagi, Mas kurir!', 'Semangat, Mas!', 'Paket buat saya ya?', 'Mampir, Mas!'],
  // A vehicle brakes for a pedestrian.
  brakePed: ['Eh, nyebrang liat-liat!', 'Awas, Bu!'],
};

/** Pick a line; R is an rng (falls back to Math.random). */
export const say = (kind, R = Math.random) => { const a = LINES[kind]; return a[Math.floor(R() * a.length)]; };
