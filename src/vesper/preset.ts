// Addon de sources préinstallé sur Vesper TV (plug and play). L'adresse est chiffrée : elle ne
// doit pas apparaître en clair dans le dépôt public.
const P = [
  '574e0641c93f9c397fbc6491ba133da0a3925614a6812df1c5d497fb8ea4f574',
  '568e0e1f193243411a4d09341e3e811481dc1de29a3495030fc2b348df39a143',
  'cd743574bebf841eeb9fe615990befee94e4640d94dfedb176faf6a19864e1b8',
  '142b8279ca31df35c8519977e0fb22eeb5a350bbf0fed59f10be6d882c88b03b',
  '30c131b02ea2478ce3f63c3d71125677ec5e5e7ae0578d8d9468686b658d1c02',
  'd01375278ab7dc12b490adb1a320aa33dfdf8f438b30dcb70e79855cd47a363f',
  '09646fa046b3b596d93488250541a856aba1de305369fc3970ce2e0e9480acad',
  'cc0ff9d0b96d439843bd3234c2208c73a26dd34a2e53888cd26ae6f22061d87c',
  '7a9816ecb2759c90c7683967ae731deab6f9f296a1b6f33982d7749605f180df',
  'b6aae0f6f5f0a336e02e0de786ec01ab570aab2ab31a8f39f199894b2a75b703',
  'f8736dc2f4d8224e973e85bb383e1d30b0577316bb28fbb4b896441f055e7c1b',
  'b6a90106c73f6d295a10a42727554d6293d6552a4059c96e6a20ee3c9819bc85',
  '38e4a50a398bb23669464bcb76d2c29f12141fed173789ef68a70b3c833ec995',
  'bd2eb741c3fc1282a0862bba2ed88746bc458f7b1b4f59dc48cb780d66ac9271',
  'ffed4e0355a8e84f526a7625e2e412579c8820dc994b58d6c0983bfc96616c09',
  'ee4c5986f37873ee9404deeb8f28e1defa4de15d7228064b2268c51a317a7a15',
  '46cb5d1815d51a4eeb1b4a94c7d38dfca422259a3548e446ef7a652c9ed26dfb',
  '40cb1c00ff157b92a538650eca1acbf8fbb10767b03324aa5bc1cb9f298028d0',
  '67b47fdfd387781144852e071f09fa44157aff1bc461bde9eb5be9ac29c772c9',
  '541cbc3ce8906890e59143f274b1ac552bb87ba1a3a574a1246bc2aa02c3fc82',
  'bdd347a0e42d2dcca7c216271b172efbfa76358165b31a3c51b8b96d8e1d24f6',
  'cb686e15994b46d2d7ea75b2ce818f4a7337df9fd2167b2f33d5b40ee75fffe3',
  'c0c371812a8d896decef04dc60279acb0b8385e14cbfedfb79771f3441ab782e',
  '5f09acf6cdf34ee5c4fb05bd5db58c374c0de8f2985fb4ad89571bd657cde127',
  '8837cc31c2062fcaef40e1ad92d2e595f626154236db41efb71e7fd7128548e0',
  '351c998576604432e021456510f8a6afb62b84e9c2bf93b91f1ebc8772e7209b',
  'd25fdd7ec90c9a0a56098bc668146ddf8a5812d28f9b9b75b80ccaed82b11097',
  'e5faaf814fe7f4297dbdd8f59b5730f7706cf4eb4aded776b1fe155cf896b26e',
  'f51e',
];
const S = 1818327305;

function reveal(): string {
  const hex = P.join('').split('').reverse().join('');
  let x = S;
  const ks = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x & 255; };
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16) ^ ks() ^ ((i * 29) & 255);
  return new TextDecoder().decode(out);
}

/** Premier lancement sur la TV : installe l'addon de sources (réessaie au lancement suivant si le réseau manque) */
export async function installPreset(): Promise<void> {
  const KEY = 'vesper-preset-1';
  try { if (localStorage.getItem(KEY)) return; } catch { return; }
  const { installAddon } = await import('../lib/addons');
  try {
    await installAddon(reveal());
    localStorage.setItem(KEY, '1');
  } catch { /* hors ligne : au prochain lancement */ }
}
