create table if not exists souq_gift_codes (
  code_hash text primary key,
  plan text not null,
  months integer not null,
  max_uses integer not null default 1,
  expires_at timestamptz,
  closed boolean not null default false,
  batch text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists souq_gift_code_uses (
  code_hash text not null,
  phone text not null,
  used_at timestamptz not null default now(),
  primary key (code_hash, phone)
);

insert into souq_gift_codes (code_hash, plan, months, max_uses, expires_at, batch)
values
  ('ae2f091f71bafabffa8f149bd01090d3020547c3877985cc094ba81b9c04de69', 'pro', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('c0f4bf0798793bba60616aa9dca82907f5a4badf4201e41044a461b9ca396a8b', 'pro', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('d221e49a2b58bcfc43b4524e071011c2e19f7a83836b8722075ad6b00fc956e4', 'pro', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('5cfcc4c65df771aefa29262174388f26959b213e14b7fcd5065c866ed8845e2b', 'pro', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('4e9ce34f124696711fff05b0c6ba8a4cce131365c29d3ab2185247305dc2f37d', 'pro', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('de77842893cecb64d1845333d2598cf981a530d0e91b923d6bfaaf30d20bcec8', 'pro', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('d898643c0050b62c7321b05c0030577f0fbb283ef4fabafe8a6b075dedbac7d9', 'pro', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('030e5000abdd416bc603cdf04327ae9e9e0a61d2bd1297de3a876080d3f52f55', 'pro', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('22e8281e82956599c4deb6d577c6001fa0926a10dad14be1cf12069361398b81', 'pro', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('a6b84261df16aaaaaff47ffe08668dbccd7df03b63627b9b3c74060addda5ec3', 'pro', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('e753c9364e17d8249d8fba9adf48fe4fc3090cbd1a93aa731a8286cbf5ea734a', 'pro', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('8f7f38bff24c377813fd21dd73678d29e4a855ccdabc534880b4795eae56fb53', 'pro', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('750c8c7413f8df5a8954ee1729204dd08870209e798b85fcb0c11639eb567ec6', 'pro', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('75e1f03296f334c74fe06757d2a1df58a740bcd4204de5acc1eb2acf32f49175', 'pro', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('58a421181b0d0651d4570e9d6d72e56ec452f61c922319ad8f1cf63982af2c99', 'pro', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('2e52fde05fb42bb1379fbfb560669e2dfcb48afa7bcfca38d7d0a3bd036824b6', 'pro', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('ae59fea18d9fbcf5a6eb0aa79472be4229822cd1cf001aba4676f1dd8d6fc233', 'pro', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('796de0fc53cd67f63a4672fe2c674fb5b6562306c197a1bd0b387b9b37a15d97', 'pro', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('7ffdab93b1a49d44216561c200e5e881ecd0b2fad8f631d54d83db69ecaaf2b9', 'pro', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('73c5ed1b51ec3fdf6be6c1d69decdd60080faba4361b9268a6dc5d2dee7cbbaf', 'pro', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('58799739e9e42536df32641eaf4e910fe32e679e20f24ac3622f2eb74613e8d0', 'premium', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('8c837c58b63937e5741ac32d371742bb098d6eb24965aa290bbff2fa66b78f12', 'premium', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('acdca59f545f58bfbea30d50082c3cb8e8c4fea5e0bfb43abd2686cc81431305', 'premium', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('47e4cf7c9b510004ddcebf1d2161a4281171e950bd0d0f5a75eb9c2de7ee9777', 'premium', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('4660cbb488ef62f3cf72c9ca6fb1aa5b6f2bb12f563c4ba7556c368e912b82f8', 'premium', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('7d7b16a2855b59c092b8a81f1a0081d992a8a21b26e166277c414031970d0652', 'premium', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('0e7398975fe6f2747e1a75c36070e667a40a01dec5b271f079e3e4b25851ceab', 'premium', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('8fd382c446e65cae65e9a95130579fbca61e21cc6b4c92d0332dfeecc064e382', 'premium', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('9042e1e42b1572097ab70b4bd66cfba1c1a09086ae7971434896b8fd6209a953', 'premium', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('68771826027fde326763625f60ec92a19144e03af947b53cf557b916812aa989', 'premium', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('e6f5ed4e16177bf9b978a8a6229d88f275f414e733f3d2c298c0bd8f2ebfcad3', 'premium', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('91474b08270f83481e72b33ce541cc2f2194636cd208d698e41c671ec7dd7768', 'premium', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('4548cd96ab5fe127c16b307c4c4de976cd7b4d6c02c281d80b31d23ccf5cad15', 'premium', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('8220a19d97e688256849e6898bd52f196f6efcc5e792abcc1e26d33e897fd280', 'premium', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('1e5878f294fbd10ab74a26d4ad6f7f8cafcd9af83d4ef1a5f2d11eb2859c8cab', 'premium', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('53da06cef15f4b24784bfccfd2f9db5ad235ef5818c598f1fff59b1add2a4227', 'premium', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('50f2ab4947ed1b84c3773ea4a0cb8a43fef84ecf217209f6d947ca4e0b9cecc1', 'premium', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('de9ff5e40226bb2794d1e8c0eabb106207c4fd9541a05e55daa1c23d4b11fc1f', 'premium', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('b87651862dca78b9f332a56bd283c744689985768a1f0a57c8fffe1dc226b6a9', 'premium', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11'),
  ('906132f422a2d5b822053aa6234e95bfca472696e271341450f7084a5c4bd99a', 'premium', 1, 1, '2027-06-30 23:59:59+03', 'gift-2026-11')
on conflict (code_hash) do nothing;
