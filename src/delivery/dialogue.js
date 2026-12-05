// Customer handoff dialogue: natural, casual Indonesian. Pure data + functions (no DOM).
// A customer has a name, how the courier addresses them ("call") and a personality that decides
// which reply they like. Situations: ok, late, damaged, broken.
export const CUSTOMERS = [
  { name: 'Bu Ratna', call: 'Bu' }, { name: 'Pak Darto', call: 'Pak' }, { name: 'Mbak Sinta', call: 'Mbak' }, { name: 'Mas Bayu', call: 'Mas' },
  { name: 'Kak Nadia', call: 'Kak' }, { name: 'Om Hendra', call: 'Om' }, { name: 'Bu Haji Imah', call: 'Bu Haji' }, { name: 'Bang Ucok', call: 'Bang' },
  { name: 'Dek Rara', call: 'Dek' }, { name: 'Pak RT Slamet', call: 'Pak RT' }, { name: 'Cik Lina', call: 'Cik' }, { name: 'Mas Joko', call: 'Mas' },
  { name: 'Teh Euis', call: 'Teh' }, { name: 'Bli Komang', call: 'Bli' }, { name: 'Uda Rizal', call: 'Uda' }, { name: 'Mbak Yuni', call: 'Mbak' },
];

export const PERSONALITIES = {
  ramah: { label: 'ramah' },
  buru: { label: 'lagi buru-buru' },
  cerewet: { label: 'teliti banget' },
  santai: { label: 'santai' },
};
export const PERSONALITY_KEYS = Object.keys(PERSONALITIES);

const OPENING = {
  ramah: {
    ok: ['Wah, cepet banget, Mas! Makasih ya.', 'Eh, Mas kurir! Pas banget saya lagi di rumah.'],
    late: ['Akhirnya dateng juga, Mas. Saya kira nyasar.', 'Nggak apa-apa telat dikit, Mas. Macet ya?'],
    damaged: ['Lho, kardusnya kok penyok gini, Mas?', 'Waduh, kardusnya sobek, Mas. Isinya aman nggak ya?'],
    broken: ['Ya ampun, Mas... ini mah udah hancur.', 'Mas, isinya bunyi krek-krek semua...'],
  },
  buru: {
    ok: ['Mas, sini cepetan, saya mau berangkat!', 'Nah, pas! Saya udah mau keluar nih.'],
    late: ['Mas, saya nunggu dari tadi lho! Saya mau keluar nih.', 'Lama banget sih, Mas. Saya udah telat!'],
    damaged: ['Udah, sini aja... eh, kok penyok gini?', 'Saya buru-buru, tapi ini kok penyok, Mas?'],
    broken: ['Mas! Ini udah remuk! Saya nggak mau terima!', 'Ya ampun, udah lama, hancur pula!'],
  },
  cerewet: {
    ok: ['Hmm, kardusnya saya cek dulu ya, Mas.', 'Sesuai aplikasi ya? Bentar, saya fotoin dulu.'],
    late: ['Mas, di aplikasi katanya sampai dari tadi lho. Telat ini.', 'Kok lama, Mas? Saya pantau titiknya muter-muter terus.'],
    damaged: ['Ini penyok, Mas. Saya kasih bintang berapa ya...', 'Lho lho lho, ini sobek! Nanti saya komplain lho.'],
    broken: ['Ini rusak total, Mas. Saya foto buat komplain.', 'Saya nggak mau terima yang kayak gini, Mas!'],
  },
  santai: {
    ok: ['Santai, Mas, santai. Taruh situ aja.', 'Wih, paketnya dateng. Mantap, Mas!'],
    late: ['Telat dikit nggak masalah, Mas. Hidup udah ribet.', 'Santai aja, Mas. Ngopi dulu nggak?'],
    damaged: ['Penyok dikit ya? Yah, namanya juga perjalanan.', 'Kardusnya agak lecek, tapi santai lah.'],
    broken: ['Waduh, Mas... ini mah bukan paket, ini puzzle.', 'Hancur ya? Yaudah lah, nasib.'],
  },
};
const SPECIAL_OK = ['Kuenya aman kan, Mas? Ini buat ulang tahun anak saya!', 'Wah, kuenya dateng! Lilinnya udah saya siapin dari tadi.'];
const FRAGILE_OK = ['Nggak ada yang pecah? Mantap, Mas! Kurir idaman.', 'Gelasnya utuh semua? Wah, hebat, Mas!'];

const CHOICES = {
  quick: 'Ini paketnya, {call}. Makasih ya!',
  chat: 'Sehat, {call}? Ini paketnya, hati-hati bawanya ya.',
  photo: 'Boleh saya foto buat bukti, {call}?',
  sorryLate: 'Maaf ya, {call}, tadi jalannya macet parah.',
  sorryDamage: 'Maaf, {call}, tadi kena polisi tidur.',
  sorryBroken: 'Maaf banget, {call}. Nanti saya laporin ke kantor.',
  beg: 'Diterima aja ya, {call}? Plis...',
};

// Replies: [line, rating change]. `bad` = the package was late or damaged.
const REPLY = {
  ramah: {
    quick: () => ['Sama-sama, Mas. Hati-hati di jalan!', 0],
    chat: () => ['Sehat, Mas. Eh, bawa gorengan ini sekalian!', 1],
    photo: () => ['Boleh, Mas. Mau saya senyum?', 0],
    sorry: () => ['Iya, nggak apa-apa, Mas. Yang penting sampai.', 1],
  },
  buru: {
    quick: () => ['Oke, makasih! Saya cabut dulu!', 1],
    chat: () => ['Mas, saya buru-buru, nggak sempet ngobrol!', -1],
    photo: () => ['Cepetan fotonya, Mas! Udah telat ini.', -1],
    sorry: () => ['Iya, iya. Udah, saya pergi dulu.', 0],
  },
  cerewet: {
    quick: (bad) => (bad ? ['Gitu aja? Nggak minta maaf, Mas?', -1] : ['Oke. Saya cek dulu isinya.', 0]),
    chat: () => ['Iya, iya. Kardusnya tadi nggak dibanting kan?', 0],
    photo: () => ['Bagus, Mas. Prosedur memang harus gitu.', 1],
    sorry: () => ['Nah, gitu dong. Saya hargai.', 1],
  },
  santai: {
    quick: () => ['Sip, makasih, Mas!', 0],
    chat: () => ['Sehat, Mas! Mampir ngopi kapan-kapan ya.', 1],
    photo: () => ['Foto aja, Mas. Gaya dua jari nih.', 0],
    sorry: () => ['Santai, Mas. Semua orang pernah telat.', 1],
  },
};
const REFUSE = { sorry: 'Iya, Mas, tolong dilaporin ya. Saya minta kirim ulang.', beg: 'Nggak bisa, Mas. Masa saya terima pecahan begini?' };

const COD_ASK = ['Totalnya {price} ya, Mas? Ini uangnya {paid}.', 'Berapa, Mas? {price}? Nih, {paid}, ada kembalian kan?', '{price} ya? Duh, adanya {paid}, Mas.',
  'Ada uang pas nggak, Mas? Saya cuma ada {paid}. Totalnya {price} kan?'];
const COD_REPLY = {
  right: [['Pas ya, Mas. Makasih!', 0], ['Oke, kembaliannya bener. Makasih, Mas.', 0]],
  over: [['Lho, kembaliannya kebanyakan? ...Yaudah, rezeki saya, hehe.', 0], ['Wah, Mas baik banget. Kembaliannya lebih nih, makasih ya!', 0]],
  under: [['Mas, kembaliannya kurang! Saya hitung lho!', -2], ['Eh, ini kurang, Mas. Jangan gitu dong.', -2]],
};

// ---------------------------------------------------------------- twists
// A job may carry a twist (rolled when the offer is made):
//   absent: nobody home. Phone them, leave it with a neighbour (short reroute) or at the gate.
//   wait:   "wait a moment" at the door. Waiting costs time on every package; rushing costs rating.
//   wrong:  "Lho, kok rumah saya? Saya nggak pesen." The real address is next door (reroute).
//   moved:  a phone call on the way changes the address (more time, +20% pay).
export const TWIST_KEYS = ['absent', 'wait', 'wrong', 'moved'];
const TWIST = {
  absent: {
    open: ['(Diketok berkali-kali... sepi. Kayaknya {name} nggak ada di rumah.)', '(Pagarnya digembok. Nggak ada yang nyaut dari dalem.)'],
    choices: { phone: 'Telepon {name}', neighbour: 'Titip ke tetangga sebelah', gate: 'Taruh di depan pagar, foto buat bukti' },
    phoneYes: ['Eh, maaf Mas! Ketiduran, hehe. Bentar, saya keluar.', 'Halo? Oh iya, Mas! Saya di belakang, nyuci. Bentar!'],
    phoneNo: ['(Tuuut... tuuut... nggak diangkat.)', '(Nomor yang Anda tuju sedang sibuk...)'],
    neighbour: 'Oke, Mas. Rumah sebelah ya: {title}.',
    gate: ['Paket ditaruh di depan pagar. Semoga nggak dibawa kucing.', 'Udah difoto. Semoga {name} cepet pulang.'],
  },
  neighbourOpen: ['Oh, paketnya {name}? Sini, saya titipin. Titip punya saya sekalian, Mas! Eh, bercanda.', 'Paket buat sebelah? Iya, taruh sini aja, Mas. Nanti saya kasih.'],
  neighbourChoices: { quick: 'Makasih ya, {call2}. Titip ya!', chat: 'Maaf ngerepotin, {call2}. Makasih banyak!' },
  neighbourReply: { quick: ['Sip, Mas. Aman sama saya.', 0], chat: ['Nggak repot kok. Hati-hati, Mas!', 0] },
  wait: {
    open: ['Mas, bentar ya! Saya pakai jilbab dulu!', 'Tunggu, Mas! Saya cari dompet dulu!', 'Mas, sebentar! Anjingnya saya iket dulu!', 'Bentar, Mas, saya lagi goreng ikan!'],
    choices: { wait: 'Siap, saya tunggu, {call}.', rush: 'Cepetan ya, {call}! Masih banyak paket nih.' },
    waited: ['(Satu menit kemudian...) Makasih udah nunggu, Mas!', '(Lama juga...) Maaf ya, Mas, lama.'],
    rushed: ['Iya, iya, sabar dong, Mas!', 'Duh, nggak sabaran banget sih.'],
  },
  wrong: {
    open: ['Lho, kok rumah saya? Saya nggak pesen.', 'Paket? Atas nama {name}? Bukan, Mas, salah rumah.'],
    choices: { check: 'Maaf, saya cek alamatnya lagi.', insist: 'Bener kok, ini alamatnya!' },
    check: 'Oh, itu rumah sebelah, Mas: {title}.',
    insist: 'Beneran bukan, Mas! {name} itu yang di {title}. Debat terus nih...',
  },
  moved: [
    'Mas, maaf, alamatnya ganti ya! Saya lagi di {title}. Ongkirnya saya tambahin deh.',
    'Halo, Mas? Kirim ke {title} aja ya, saya lagi di sana. Nanti saya tambahin.',
  ],
};
// Phone calls on the way (flavour only).
const CALLS = {
  buru: ['Mas, paketnya udah deket belum?', 'Mas, saya mau keluar nih. Bisa cepetan?'],
  cerewet: ['Mas, kok titiknya muter-muter? Rumahnya {detail}, ya.', 'Mas, rumahnya {detail}. Jangan sampai salah ya.'],
  ramah: ['Mas, rumahnya {detail}, sebelah warung. Hati-hati ya!'],
  santai: ['Mas, santai aja ya. Saya di rumah kok.'],
};

/** The twist stage at the door: { line, choices, stage: 'twist' }. */
export function twistDialogue(job, R) {
  const c = job.customer, vars = { call: c.call, name: c.name };
  if (job.twist === 'absent') {
    const keys = job.phoned ? ['neighbour', 'gate'] : ['phone', 'neighbour', 'gate'];
    return { stage: 'twist', speaker: 'house', line: fill(job.phoned ? R.pick(TWIST.absent.phoneNo) : R.pick(TWIST.absent.open), vars),
      choices: keys.map((k) => ({ key: k, text: fill(TWIST.absent.choices[k], vars) })), situation: situation(job) };
  }
  const T = TWIST[job.twist];
  return { stage: 'twist', line: fill(R.pick(T.open), vars), choices: Object.entries(T.choices).map(([k, t]) => ({ key: k, text: fill(t, vars) })), situation: situation(job) };
}
/** The neighbour taking the parcel in: { line, choices, stage: 'neighbour' }. */
export function neighbourDialogue(job, R) {
  const vars = { name: job.customer.name, call2: 'Bu' };
  return { stage: 'neighbour', speaker: 'neighbour', line: fill(R.pick(TWIST.neighbourOpen), vars),
    choices: Object.entries(TWIST.neighbourChoices).map(([k, t]) => ({ key: `n:${k}`, text: fill(t, vars) })), situation: situation(job) };
}
export function neighbourReply(key) { const [line, rating] = TWIST.neighbourReply[key.slice(2)]; return { line, rating, cash: 0, refused: false }; }
export function twistLine(kind, sub, job, R, extra = {}) {
  const t = TWIST[kind][sub];
  return fill(Array.isArray(t) ? R.pick(t) : t, { call: job.customer.call, name: job.customer.name, ...extra });
}
export function movedLine(job, R) { return fill(R.pick(TWIST.moved), { title: job.address.title }); }
export function callLine(job, R) {
  const house = /^(res|kmp):/.test(job.address.id); // "rumahnya pagar hijau" only makes sense for houses
  const pool = house ? CALLS[job.personality] : CALLS.buru;
  return fill(R.pick(pool), { detail: (job.address.detail || '').replace(/^Rumah /, '').toLowerCase() });
}

export const rupiah = (v) => `Rp ${Math.round(v).toLocaleString('id-ID')}`;
const fill = (s, vars) => s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : m));

/** Situation of a job at handoff. */
export function situation(job) {
  if (job.condition <= 0) return 'broken';
  if (job.condition < 60) return 'damaged';
  if (job.remaining < 0) return 'late';
  return 'ok';
}

/** The customer's first line plus the courier's answer options: { line, choices: [{key, text}] }. */
export function openDialogue(job, R) {
  const sit = situation(job), p = job.personality, c = job.customer;
  const vars = { call: c.call, name: c.name, price: rupiah(job.cod ? job.cod.price : 0), paid: rupiah(job.cod ? job.cod.paid : 0) };
  let line = R.pick(OPENING[p][sit]);
  if (sit === 'ok' && job.type === 'special') line = R.pick(SPECIAL_OK);
  if (sit === 'ok' && job.type === 'fragile' && job.condition >= 90) line = R.pick(FRAGILE_OK);
  let keys;
  if (sit === 'broken') keys = ['sorryBroken', 'beg'];
  else if (job.cod) {
    line = `${line} ${fill(R.pick(COD_ASK), vars)}`;
    return { line: fill(line, vars), choices: codChoices(job, R).map((ch) => ({ key: ch.key, text: `Kembaliannya ${rupiah(ch.change)}, ${c.call}.`, change: ch.change })), situation: sit, stage: 'final' };
  } else if (sit === 'ok') keys = ['quick', 'chat', 'photo'];
  else keys = ['quick', 'chat', sit === 'late' ? 'sorryLate' : 'sorryDamage'];
  return { line: fill(line, vars), choices: keys.map((k) => ({ key: k, text: fill(CHOICES[k], vars) })), situation: sit, stage: 'final' };
}

/** Three change amounts (right, too much, too little), shuffled deterministically. */
export function codChoices(job, R) {
  const right = job.cod.paid - job.cod.price;
  const step = right >= 10000 ? 10000 : 5000;
  const opts = [{ key: 'cod:right', change: right }, { key: 'cod:over', change: right + step }];
  opts.push(right - step >= 0 ? { key: 'cod:under', change: right - step } : { key: 'cod:under', change: Math.max(0, Math.floor(right / 2 / 500) * 500) });
  if (opts[2].change === right) opts[2].change = right > 0 ? 0 : 500; // never two identical buttons
  for (let i = opts.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [opts[i], opts[j]] = [opts[j], opts[i]]; }
  return opts;
}

/** Customer reply to a choice: { line, rating (change), cash (Rupiah change, COD only), refused }. */
export function reply(job, key, R) {
  const sit = situation(job), p = job.personality;
  if (sit === 'broken') return { line: key === 'beg' ? REFUSE.beg : REFUSE.sorry, rating: 0, cash: 0, refused: true };
  if (key.startsWith('cod:')) {
    const kind = key.slice(4);
    const [line, rating] = R.pick(COD_REPLY[kind]);
    const right = job.cod.paid - job.cod.price, step = right >= 10000 ? 10000 : 5000;
    return { line, rating: rating + (kind === 'right' && p === 'cerewet' ? 1 : 0), cash: kind === 'over' ? -step : 0, refused: false };
  }
  const base = key.startsWith('sorry') ? 'sorry' : key;
  const [line, rating] = REPLY[p][base](sit !== 'ok');
  return { line, rating, cash: 0, refused: false };
}

// Exposed for tests (every personality x situation has lines; every template fills).
export const _tables = { OPENING, CHOICES, REPLY, COD_ASK, COD_REPLY, SPECIAL_OK, FRAGILE_OK, REFUSE, TWIST, CALLS };
