const { test } = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const { z } = require('zod');
const {
  canhBaoVanBan,
  coDuLieuRiengTu,
  coLienHe,
  locMaAI,
  yeuCauRaSoat,
} = require('../dist/services/kiem-duyet-tin');
const { thongKeGia } = require('../dist/services/tham-khao-gia');
const { tinhDauVan, anhGiongNhau } = require('../dist/services/dau-van-anh');
const {
  aiSanSang,
  taoNoiDung,
  tenNhaCungCapAI,
  khuonGuiAI,
  MODEL_NVIDIA,
} = require('../dist/services/ai');
const { cheChu } = require('../dist/services/dang-ban-tu-anh');
const { laDongChu } = require('../dist/services/doc-chu-anh');
const { tongHopThongKeAI } = require('../dist/services/thong-ke-ai');

test('Cảnh báo liên hệ, cam kết; không phản chiếu dữ liệu riêng tư ra cảnh báo', () => {
  const ds = canhBaoVanBan('Hàng thật 100%', 'Zalo 0903.123.456 a@example.com https://shop.test');

  assert.deepEqual(
    new Set(ds.map((x) => x.ma)),
    new Set(['LIEN_HE', 'EMAIL', 'LIEN_KET', 'CAM_KET']),
  );
  assert.equal(JSON.stringify(ds).includes('0903'), false);
  assert.equal(coDuLieuRiengTu('không chín không ba một hai ba bốn năm sáu'), true);
  assert.equal(coDuLieuRiengTu('Địa chỉ: 12 Nguyễn Trãi'), true);
  assert.equal(coDuLieuRiengTu('Bình gốm có vết xước nhỏ'), false);
  assert.deepEqual(canhBaoVanBan('Bình gốm', 'Đã sử dụng, có vết xước nhỏ'), []);
});

test('Chặn số điện thoại xen chữ và email che dấu; không nhầm mô tả có nhiều số', () => {
  for (const text of [
    'không 9 một 2 ba 4 năm 6 bảy 8',
    '09 một hai 34 năm sáu 78',
    'ten.gia [at] example [dot] com',
    'ten(at)example(dot)com',
    'ten a còng example chấm com',
    'ten@example [dot] com',
    'ten [at] example [dot] dev',
    'ten a còng example chấm info',
    'ten [at] example [dot] invalid',
    'ten a cong example cham com',
    '09 một 2345678',
    'không 912 345 678',
    '84 chín 12345678',
  ]) {
    assert.equal(coDuLieuRiengTu(text), true, text);
    assert.ok(canhBaoVanBan('', text).length, `Cảnh báo cơ bản cũng phải thấy: ${text}`);
  }
  for (const text of [
    'Đồng hồ năm 1950, bộ 3 chiếc size 36 37 38 39 40',
    'Sản xuất ồ ạt hàng đợt đầu',
    'Giá 500.000.000 ba năm trước',
    'Bộ 6 ly, một nứt, hai xước, ba nguyên, bốn mới',
    'Công ty chạm khắc gỗ, chạm tay công phu',
    'Tay a công phu chạm khắc hoa',
    'Ca còng tay cổ chấm bi',
    '20 30 40 50 60',
    'Size không 36 37 38 39 40',
    'Kích thước 20 30 40 50 60 cm, năm 1890',
    'Bán 100 200 300 400 hai loại',
  ]) {
    assert.equal(coLienHe(text), false, text);
  }
});

test('Mô tả cố tình viết rất dài không làm bộ lọc chạy lâu', () => {
  // Yêu cầu tối đa 128 KB; mẫu có thời gian bình phương sẽ chặn cả máy chủ nhiều giây.
  for (const text of [
    `${'a-'.repeat(60000)}@`,
    `x@${'a.'.repeat(60000)}1`,
    'khong '.repeat(20000),
    '0 '.repeat(60000),
    'a còng '.repeat(15000),
  ]) {
    const batDau = Date.now();

    coDuLieuRiengTu(text);
    assert.ok(Date.now() - batDau < 1000, text.slice(0, 12));
  }
});

test('Bản xem ảnh: mỗi người giữ tối đa 2, dùng xong trả chỗ, không bỏ được bản của người khác', () => {
  const {
    baoDamConChoXem,
    boBanXem,
    layAnhDaXem,
    luuBanXem,
  } = require('../dist/services/ban-xem-anh');
  const cacMa = [];

  try {
    // Một người chuẩn bị ảnh nhiều lần chỉ đẩy bản cũ của chính mình.
    const cuaA = Array.from({ length: 12 }, (_, i) => luuBanXem('a', 'thu', [`anh-${i}`]));

    cacMa.push(...cuaA.map((ma) => [ma, 'a']));
    assert.throws(() => layAnhDaXem(cuaA[9], 'a', 'thu'), { status: 404 });
    assert.deepEqual(layAnhDaXem(cuaA[11], 'a', 'thu'), ['anh-11']);
    assert.doesNotThrow(() => baoDamConChoXem('b'));

    boBanXem(cuaA[11], 'b');
    assert.deepEqual(layAnhDaXem(cuaA[11], 'a', 'thu'), ['anh-11']);
    boBanXem(cuaA[11], 'a');
    assert.throws(() => layAnhDaXem(cuaA[11], 'a', 'thu'), { status: 404 });

    // Đầy chỗ chung: người mới phải chờ, trả một chỗ là chuẩn bị được.
    for (let i = 0; i < 29; i++) {
      cacMa.push([luuBanXem(`n${i}`, 'thu', []), `n${i}`]);
    }
    assert.throws(() => baoDamConChoXem('moi'), { status: 429 });
    boBanXem(cacMa.at(-1)[0], 'n28');
    assert.doesNotThrow(() => baoDamConChoXem('moi'));
  } finally {
    for (const [ma, nguoi] of cacMa) {
      boBanXem(ma, nguoi);
    }
  }
});

test('Cảnh báo liên hệ của AI chỉ được giữ khi câu trích có thật trong tin', () => {
  const tin = { tieu_de: 'Vòng bạc', mo_ta: 'Vòng trơn. Nhắn mình qua mét sen giơ, chốt riêng.' };
  const canh_bao = ['SO_LIEN_HE_VIET_LACH', 'SAI_DANH_MUC', 'SAI_DANH_MUC'];

  assert.deepEqual(
    locMaAI({ cau_lien_he: 'nhắn mình qua mét sen giơ chốt riêng', canh_bao }, tin),
    ['SO_LIEN_HE_VIET_LACH', 'SAI_DANH_MUC'],
  );
  for (const cau_lien_he of [null, '', ' . ', 'Gọi số khác không có trong tin']) {
    assert.deepEqual(locMaAI({ cau_lien_he, canh_bao }, tin), ['SAI_DANH_MUC'], cau_lien_he);
  }
  assert.deepEqual(locMaAI({ cau_lien_he: null, canh_bao }, { tieu_de: 'A', mo_ta: null }), [
    'SAI_DANH_MUC',
  ]);
});

test('Rà soát không có ảnh thì khuôn và yêu cầu không có mã về ảnh', () => {
  const chu = yeuCauRaSoat(0);
  const coAnh = yeuCauRaSoat(2);

  assert.equal(
    chu.khuon.safeParse({ cau_lien_he: null, canh_bao: ['ANH_KHONG_KHOP_MO_TA'] }).success,
    false,
  );
  assert.equal(
    chu.khuon.safeParse({ cau_lien_he: null, canh_bao: ['MAU_THUAN_THUOC_TINH', 'SAI_DANH_MUC'] })
      .success,
    true,
  );
  assert.equal(chu.nhiem_vu.includes('ANH_KHONG_KHOP'), false);
  assert.equal(
    coAnh.khuon.safeParse({ cau_lien_he: null, canh_bao: ['ANH_KHONG_KHOP_MO_TA'] }).success,
    true,
  );
  assert.match(coAnh.nhiem_vu, /ANH_KHONG_KHOP_DANH_MUC/);
});

test('Khoảng giá chỉ hiện khi đủ 5 mẫu, tính DECIMAL bằng BigInt', () => {
  assert.equal(thongKeGia(['100', '200', '300', '400']), null);

  const q = thongKeGia(['500.05', '200.02', '400.04', '100.01', '300.03']);

  assert.equal(q.so_mau, 5);
  assert.equal(q.gia_tu, '200.02');
  assert.equal(q.gia_den, '400.04');
});

test('Bộ lọc không nhầm mô tả hàng hóa với địa chỉ nhưng vẫn chặn thông tin giao nhận', () => {
  for (const text of [
    'Đồng Hồ Nam Đường Kính 40mm',
    'Áo Sơ Mi Kẻ Đường Sọc',
    'Túi Da Đường Khâu Tay',
    'Quần Jean Xanh Size 32',
    'Danh mục: Quần áo / Đồng hồ',
    'Đường may chắc chắn, đường chỉ đều',
    'Đường may chắc chắn',
    'Sách khoa học xã hội',
    'Máy ảnh mua năm 2019',
    'Đồng hồ cơ, tình trạng tốt, còn hộp',
    "Quần jean Levi's 501",
    'Đường kính mặt 40mm',
    'Áo khoác xa xỉ',
    'Áo sơ mi kẻ đường sọc xanh',
    'Túi da có đường khâu tay',
    'Tỉnh táo khi chọn size',
    'tình trạng tốt',
    'đường kính 40mm',
    'đường may',
    'xa xỉ',
    'Quần áo',
    'Đường may đều, đường nét mềm mại, đường vân gỗ rõ',
    'Dong ho co, tinh trang tot, duong kinh 40mm',
    JSON.stringify({
      danh_muc: 'Quần áo',
      tinh_trang: 'Tình trạng tốt',
      thuoc_tinh: [{ ten: 'Đường kính', gia_tri: '40mm' }],
    }),
  ]) {
    assert.equal(coDuLieuRiengTu(text), false, text);
  }
  for (const text of [
    'ghé xem hàng ở đường lê lợi',
    'nhà mình ở phường bến nghé',
    'xem hàng tại quận bình thạnh',
    'Gọi 0903 123 456',
    'Zalo: 0912345678',
    'shop@example.com',
    'https://shop.test',
    'Địa chỉ: 12 Nguyễn Trãi',
    'dia chi: 12 Nguyen Trai',
    'Giao tại 12 Nguyễn Trãi',
    'Phường Bến Nghé, Quận 1',
    'phuong 5, quan 3',
    'Xã Tân Phú, tỉnh Đồng Nai',
    'Đường Nguyễn Trãi, Hà Nội',
    'đường Nguyễn Huệ, quận 1',
    'Quận 1, TP.HCM',
    'phuong 7 quan 3',
    'Giao hàng tại 25 Lê Lợi, phường Bến Nghé',
    'Ghé xem hàng tại 25 Lê Lợi',
    'Số nhà 45 ngõ 12',
    '0903 123 456',
    '84903123456',
    'Liên hệ Zalo',
    'a@example.com',
    'https://example.com',
    'không chín không ba một hai ba bốn năm sáu',
    JSON.stringify({ danh_muc: 'Quần áo', mo_ta: 'Địa chỉ: 12 Nguyễn Trãi' }),
  ]) {
    assert.equal(coDuLieuRiengTu(text), true, text);
  }
});

test('Ngoại lệ cụm sản phẩm áp dụng cả Title Case và không dấu; không bỏ lọt địa chỉ sau ngoại lệ', () => {
  for (const tu of 'kính may chỉ sọc khâu viền nét vân cong thẳng kẻ gân truyền mòn chéo cắt ray ống rãnh'.split(
    ' ',
  )) {
    assert.equal(coDuLieuRiengTu(`ĐƯỜNG ${tu.toUpperCase()}`), false, tu);

    const khongDau = tu.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

    assert.equal(coDuLieuRiengTu(`DUONG ${khongDau.toUpperCase()}`), false, tu);
  }
  assert.equal(coDuLieuRiengTu('tỉnh táo, nhận hàng ở tỉnh đồng nai'), true);
  assert.equal(coDuLieuRiengTu('đường may đẹp, ghé đường lê lợi'), true);
  assert.equal(coDuLieuRiengTu('xã hội, ở xã tân phú'), true);
});

test('Đầu ra gợi ý chỉ dò liên hệ trong từng giá trị chuỗi, không dò địa chỉ', () => {
  const goiY = {
    tieu_de: 'Đồng Hồ Cơ Đường Kính 40mm',
    mo_ta: 'Tình trạng: vỏ có vết xước',
  };

  assert.equal(coLienHe(JSON.stringify(goiY)), false);
  assert.equal(coLienHe(JSON.stringify({ ...goiY, mo_ta: 'phường bến nghé' })), false);
  for (const moTa of [
    'Gọi 0903 123 456',
    'không chín không ba một hai ba bốn năm sáu',
    'shop@example.com',
    'https://shop.test',
  ]) {
    assert.equal(coLienHe(JSON.stringify({ ...goiY, mo_ta: moTa })), true, moTa);
  }
  assert.equal(
    coLienHe(JSON.stringify({ khong: 'không chín không', chinh: 'ba một hai ba' })),
    false,
  );
});

test('Khuôn gửi AI tối giản giữ required, enum, null, additionalProperties và giới hạn Zod cục bộ', () => {
  const schema = z.strictObject({
    tieu_de: z.string().min(2).max(10).describe('Tên sản phẩm').nullable(),
    thuoc_tinh: z
      .array(z.strictObject({ gia_tri: z.string().max(5), loai: z.enum(['SO', 'CHU']) }))
      .min(1)
      .max(2),
    maxLength: z.string().max(10),
    mo_ta: z.string().max(200),
  });
  const wire = khuonGuiAI(schema);

  assert.equal(wire.$schema, undefined);
  assert.equal(wire.additionalProperties, false);
  assert.deepEqual(wire.required, ['tieu_de', 'thuoc_tinh', 'maxLength', 'mo_ta']);

  const chuoiTieuDe = wire.properties.tieu_de.anyOf.find((nut) => nut.type === 'string');

  assert.ok(wire.properties.tieu_de.anyOf.some((nut) => nut.type === 'null'));
  assert.equal(chuoiTieuDe.maxLength, undefined);
  assert.equal(chuoiTieuDe.minLength, undefined);
  assert.match(chuoiTieuDe.description, /Tên sản phẩm/);
  assert.match(chuoiTieuDe.description, /Tối thiểu 2 ký tự/);
  assert.match(chuoiTieuDe.description, /Tối đa 10 ký tự/);
  assert.equal(wire.properties.mo_ta.description, 'Tối đa 200 ký tự');
  assert.equal(wire.properties.mo_ta.maxLength, undefined);
  assert.equal(wire.properties.thuoc_tinh.minItems, 1);
  assert.equal(wire.properties.thuoc_tinh.maxItems, 2);
  assert.equal(wire.properties.thuoc_tinh.items.properties.gia_tri.maxLength, undefined);
  assert.equal(wire.properties.thuoc_tinh.items.properties.gia_tri.description, 'Tối đa 5 ký tự');
  assert.deepEqual(wire.properties.thuoc_tinh.items.properties.loai.enum, ['SO', 'CHU']);
  assert.equal(wire.properties.thuoc_tinh.items.additionalProperties, false);
  assert.equal(
    wire.properties.maxLength.type,
    'string',
    'Không xóa thuộc tính chỉ vì trùng tên từ khóa',
  );
  assert.equal(
    schema.safeParse({
      tieu_de: 'hợp lệ',
      thuoc_tinh: [{ gia_tri: '1', loai: 'SO' }],
      maxLength: 'hop le',
      mo_ta: 'mo ta',
    }).success,
    true,
  );
  assert.equal(
    schema.safeParse({
      tieu_de: 'x'.repeat(11),
      thuoc_tinh: [{ gia_tri: '1', loai: 'SO' }],
      maxLength: 'hop le',
      mo_ta: 'mo ta',
    }).success,
    false,
  );
  assert.equal(
    schema.safeParse({
      tieu_de: null,
      thuoc_tinh: Array(3).fill({ gia_tri: '1', loai: 'SO' }),
      maxLength: 'hop le',
      mo_ta: 'mo ta',
    }).success,
    false,
  );
});

test('Dấu vân tay nhận ảnh nén lại; ảnh phẳng khác nhau không bị coi là trùng', async () => {
  const raw = Buffer.alloc(128 * 128 * 3);

  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      raw.fill((x * 2 + y) % 256, (y * 128 + x) * 3, (y * 128 + x) * 3 + 3);
    }
  }

  const png = await sharp(raw, {
    raw: {
      width: 128,
      height: 128,
      channels: 3,
    },
  })
    .png()
    .toBuffer();
  const jpg = await sharp(png).resize(256).jpeg({ quality: 80 }).toBuffer();

  assert.equal(anhGiongNhau(await tinhDauVan(png), await tinhDauVan(jpg)), true);

  const trang = await sharp({
    create: {
      width: 100,
      height: 100,
      channels: 3,
      background: 'white',
    },
  })
    .png()
    .toBuffer();
  const den = await sharp({
    create: {
      width: 100,
      height: 100,
      channels: 3,
      background: 'black',
    },
  })
    .png()
    .toBuffer();

  assert.equal(anhGiongNhau(await tinhDauVan(trang), await tinhDauVan(den)), false);
});

test('Che chữ theo tọa độ OCR, bỏ metadata; thiếu tọa độ thì chặn', async () => {
  const png = await sharp({
    create: {
      width: 200,
      height: 100,
      channels: 3,
      background: 'white',
    },
  })
    .png()
    .toBuffer();
  const worker = {
    recognize: async () => ({
      data: {
        text: 'private@example.com',
        blocks: [
          {
            paragraphs: [
              {
                lines: [
                  {
                    bbox: {
                      x0: 10,
                      y0: 10,
                      x1: 100,
                      y1: 30,
                    },
                  },
                ],
              },
            ],
          },
        ],
      },
    }),
  };
  const url = await cheChu(png, worker);
  const out = Buffer.from(url.split(',')[1], 'base64');
  const meta = await sharp(out).metadata();

  assert.equal(meta.exif, undefined);

  const pixel = await sharp(out)
    .extract({
      left: 20,
      top: 20,
      width: 1,
      height: 1,
    })
    .raw()
    .toBuffer();

  assert.ok(pixel[0] < 150);
  await assert.rejects(cheChu(png, { recognize: async () => ({ data: { text: 'contact' } }) }), {
    status: 422,
  });
});

test('Che dòng giống chữ thật hoặc số liên hệ, bỏ qua vân và hoa văn OCR đọc nhầm', async () => {
  const dong = (...tu) => ({
    text: tu.map((t) => t[0]).join(' '),
    words: tu.map(([text, confidence]) => ({ text, confidence })),
    bbox: {
      x0: 10,
      y0: 10,
      x1: 100,
      y1: 30,
    },
  });

  assert.equal(laDongChu(dong(['Liên', 96], ['hệ', 94])), true);
  assert.equal(laDongChu(dong(['0962)345676', 0])), true);
  assert.equal(laDongChu(dong(['09', 10], ['12', 10], ['34', 10])), true);
  assert.equal(laDongChu(dong(['ten@gmall', 12])), true);
  assert.equal(laDongChu({ bbox: {} }), true);
  assert.equal(laDongChu(dong(['|', 93], ['\\', 91], ['d', 92])), false);
  assert.equal(laDongChu(dong(['aễ', 31], ['ve', 42])), false);

  const png = await sharp({
    create: {
      width: 200,
      height: 100,
      channels: 3,
      background: 'white',
    },
  })
    .png()
    .toBuffer();
  const doMau = async (line) => {
    const url = await cheChu(png, {
      recognize: async () => ({
        data: { text: line.text, blocks: [{ paragraphs: [{ lines: [line] }] }] },
      }),
    });

    return (
      await sharp(Buffer.from(url.split(',')[1], 'base64'))
        .extract({
          left: 20,
          top: 20,
          width: 1,
          height: 1,
        })
        .raw()
        .toBuffer()
    )[0];
  };

  assert.ok((await doMau(dong(['aễ', 31]))) > 240);
  assert.ok((await doMau(dong(['0912345678', 20]))) < 150);
});

const BIEN_AI = [
  'AI_ENABLED',
  'AI_PROVIDER',
  'OPENAI_API_KEY',
  'OPENAI_MODEL',
  'NVIDIA_API_KEY',
  'NVIDIA_MODEL',
];

function khoiPhucBienAI(giaTriCu) {
  BIEN_AI.forEach((k, i) => {
    if (giaTriCu[i] === undefined) {
      delete process.env[k];
    } else {
      process.env[k] = giaTriCu[i];
    }
  });
}

test('NVIDIA Build: đúng địa chỉ và khuôn Chat Completions, đọc kết quả, lỗi không lộ khóa', async () => {
  const cu = {
    fetch: global.fetch,
    warn: console.warn,
    env: BIEN_AI.map((k) => process.env[k]),
  };
  const logs = [];
  const loi = [];
  const schema = z.strictObject({ canh_bao: z.array(z.string().max(5)).max(1) });
  const traLoi = (luaChon) => async () => ({
    ok: true,
    json: async () => ({ choices: [luaChon] }),
  });
  const goi = () => taoNoiDung(schema, { ghi_chu: 'private-test' }, 'thu', [], (l) => loi.push(l));

  console.warn = (...s) => logs.push(s);

  try {
    BIEN_AI.forEach((k) => delete process.env[k]);
    process.env.AI_ENABLED = 'true';
    process.env.AI_PROVIDER = 'nvidia';
    process.env.OPENAI_API_KEY = 'openai-test';
    process.env.OPENAI_MODEL = 'model-openai';
    assert.equal(aiSanSang(), false, 'Khóa OpenAI không được dùng cho NVIDIA');
    assert.equal(tenNhaCungCapAI(), null);

    process.env.NVIDIA_API_KEY = 'nvapi-test';
    assert.equal(aiSanSang(), true);
    assert.equal(tenNhaCungCapAI(), 'NVIDIA');

    global.fetch = async (url, opts) => {
      const b = JSON.parse(opts.body);

      assert.equal(url, 'https://integrate.api.nvidia.com/v1/chat/completions');
      assert.equal(opts.headers.Authorization, 'Bearer nvapi-test');
      assert.equal(b.model, MODEL_NVIDIA);
      assert.equal(b.stream, false);
      assert.equal(b.chat_template_kwargs.enable_thinking, false);
      assert.equal(b.response_format.type, 'json_schema');
      assert.equal(b.response_format.json_schema.schema.properties.canh_bao.maxItems, 1);
      assert.deepEqual(
        b.messages.map((m) => m.role),
        ['system', 'user'],
      );
      assert.deepEqual(b.messages[1].content[1], {
        type: 'image_url',
        image_url: { url: 'data:image/jpeg;base64,AA==', detail: 'low' },
      });

      return traLoi({ finish_reason: 'stop', message: { content: '{"canh_bao":["A"]}' } })();
    };
    assert.deepEqual(await taoNoiDung(schema, {}, 'thu', ['data:image/jpeg;base64,AA==']), {
      canh_bao: ['A'],
    });

    global.fetch = traLoi({ finish_reason: 'length', message: { content: '{"canh_bao":[' } });
    assert.equal(await goi(), null);
    assert.deepEqual(logs.at(-1)[1], {
      tac_vu: 'thu',
      loai: 'incomplete',
      ly_do: 'length',
    });
    global.fetch = traLoi({ finish_reason: 'private-reason', message: { content: '{}' } });
    assert.equal(await taoNoiDung(schema, {}, 'thu'), null);
    assert.equal(logs.at(-1)[1].ly_do, 'unknown', 'Lý do lạ không được chép vào log');
    for (const content of [['{"canh_bao":["A"]}'], null, undefined, '']) {
      global.fetch = traLoi({ finish_reason: 'stop', message: { content } });
      assert.equal(await taoNoiDung(schema, {}, 'thu'), null, 'Nội dung phải là chuỗi có JSON');
      assert.equal(logs.at(-1)[1].loai, 'transport_or_json');
    }
    global.fetch = traLoi({ finish_reason: 'stop', message: { refusal: 'private-refusal' } });
    assert.equal(await goi(), null);
    global.fetch = traLoi({
      finish_reason: 'stop',
      message: { content: '{"canh_bao":["A","B"]}' },
    });
    assert.equal(await goi(), null, 'Zod gốc vẫn chặn kết quả vượt giới hạn');
    global.fetch = traLoi({ finish_reason: 'stop', message: { content: 'không phải JSON' } });
    assert.equal(await goi(), null);
    global.fetch = async () => ({ ok: false, status: 401 });
    assert.equal(await goi(), null);
    assert.deepEqual(loi, ['incomplete', 'refusal', 'schema', 'transport_or_json', 'http']);
    for (const biMat of ['nvapi-test', 'private-test', 'private-refusal', 'private-reason']) {
      assert.equal(JSON.stringify(logs).includes(biMat), false);
    }

    process.env.AI_PROVIDER = 'nha-la';
    assert.equal(aiSanSang(), false);
  } finally {
    global.fetch = cu.fetch;
    console.warn = cu.warn;
    khoiPhucBienAI(cu.env);
  }
});

test('AI trả lỗi được ghi mã lỗi; không ghi prompt hoặc bí mật; dữ liệu đầu ra sai bị bỏ', async () => {
  const cu = {
    fetch: global.fetch,
    warn: console.warn,
    env: BIEN_AI.map((k) => process.env[k]),
  };
  const logs = [];

  console.warn = (...s) => logs.push(s);

  const schema = z.strictObject({ canh_bao: z.array(z.string().max(5)).max(1) });

  try {
    process.env.AI_ENABLED = 'false';
    global.fetch = async () => {
      throw new Error('Không được gọi khi tắt');
    };
    assert.equal(await taoNoiDung(schema, {}), null);
    process.env.AI_ENABLED = 'true';
    process.env.AI_PROVIDER = 'openai';
    process.env.OPENAI_API_KEY = 'key-test';
    process.env.OPENAI_MODEL = 'model-test';
    global.fetch = async (_url, opts) => {
      const b = JSON.parse(opts.body);

      assert.equal(b.store, false);
      assert.equal(b.max_output_tokens, 6000);
      assert.equal(b.text.format.strict, true);
      assert.equal(b.text.format.schema.properties.canh_bao.maxItems, 1);
      assert.equal(b.text.format.schema.$schema, undefined);
      assert.equal(b.text.format.schema.properties.canh_bao.items.maxLength, undefined);
      assert.equal(b.text.format.schema.properties.canh_bao.items.description, 'Tối đa 5 ký tự');

      return { ok: false, status: 429 };
    };
    assert.equal(await taoNoiDung(schema, { secret: 'private-test' }), null);
    assert.equal(logs[0][1].status, 429);
    assert.equal(JSON.stringify(logs).includes('private-test'), false);
    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        status: 'completed',
        output: [
          { type: 'message', content: [{ type: 'output_text', text: '{"auto_approve":true}' }] },
        ],
      }),
    });
    assert.equal(await taoNoiDung(schema, {}), null);
    assert.equal(logs[1][1].loai, 'schema');
    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        status: 'completed',
        output: [
          {
            type: 'message',
            content: [
              { type: 'output_text', text: JSON.stringify({ canh_bao: ['noi dung qua dai'] }) },
            ],
          },
        ],
      }),
    });
    assert.equal(
      await taoNoiDung(schema, {}),
      null,
      'Kết quả vượt giới hạn vẫn bị Zod gốc từ chối',
    );
    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        status: 'completed',
        output: [
          {
            type: 'message',
            content: [{ type: 'output_text', text: JSON.stringify({ canh_bao: ['A', 'B'] }) }],
          },
        ],
      }),
    });
    assert.equal(await taoNoiDung(schema, {}), null, 'Không chấp nhận số phần tử vượt giới hạn');
    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        status: 'incomplete',
        incomplete_details: { reason: 'max_output_tokens' },
      }),
    });
    assert.equal(await taoNoiDung(schema, {}), null);
    assert.deepEqual(logs.at(-1), [
      'AI_FAILED',
      {
        tac_vu: 'ho_tro',
        loai: 'incomplete',
        ly_do: 'max_output_tokens',
      },
    ]);
    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        status: 'incomplete',
      }),
    });
    assert.equal(await taoNoiDung(schema, {}), null);
    assert.deepEqual(logs.at(-1), ['AI_FAILED', { tac_vu: 'ho_tro', loai: 'incomplete' }]);
    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        status: 'completed',
        output: [
          {
            type: 'message',
            content: [
              { type: 'refusal', refusal: 'private-refusal-test' },
              { type: 'output_text', text: '{"canh_bao":[]}' },
            ],
          },
        ],
      }),
    });
    assert.equal(await taoNoiDung(schema, {}), null);
    assert.deepEqual(logs.at(-1), ['AI_FAILED', { tac_vu: 'ho_tro', loai: 'refusal' }]);
    for (const biMat of ['key-test', 'private-test', 'private-refusal-test']) {
      assert.equal(JSON.stringify(logs).includes(biMat), false);
    }
  } finally {
    global.fetch = cu.fetch;
    console.warn = cu.warn;
    khoiPhucBienAI(cu.env);
  }
});

test('Tên đường trùng mặt chữ với từ sản phẩm: gõ có dấu thì so có dấu', () => {
  for (const cau of ['ghé xem hàng ở đường Cống Quỳnh', 'nhà ở đường Chi Lăng']) {
    assert.equal(coDuLieuRiengTu(cau), true, cau);
  }
  for (const cau of ['Đường may chắc chắn, đường chỉ đều', 'duong kinh 40mm', 'Áo kẻ đường sọc']) {
    assert.equal(coDuLieuRiengTu(cau), false, cau);
  }
});

test('Thống kê AI: lượt gọi, tỉ lệ áp dụng/sửa gợi ý, cảnh báo so với quyết định duyệt', () => {
  const kq = tongHopThongKeAI([
    {
      hanh_dong: 'AI_GOI',
      du_lieu_moi: {
        tac_vu: 'kiem_duyet',
        ket_qua: 'THANH_CONG',
        so_anh: 2,
      },
    },
    {
      hanh_dong: 'AI_GOI',
      du_lieu_moi: JSON.stringify({
        tac_vu: 'x',
        ket_qua: 'schema',
        so_anh: 0,
      }),
    },
    {
      hanh_dong: 'AI_GOI',
      du_lieu_moi: {
        tac_vu: 'x',
        ket_qua: 'DANG_GOI',
        so_anh: 0,
      },
    },
    {
      hanh_dong: 'AI_GOI_Y_PHAN_HOI',
      du_lieu_moi: {
        so_truong_goi_y: 4,
        cac_truong: [
          { truong: 'tieu_de', sua_lai: true },
          { truong: 'thuoc_tinh', sua_lai: false },
        ],
      },
    },
    {
      hanh_dong: 'DUYET_SAN_PHAM',
      du_lieu_moi: {
        trang_thai: 'TU_CHOI',
        canh_bao: ['LIEN_HE'],
        canh_bao_ai: null,
      },
    },
    {
      hanh_dong: 'DUYET_SAN_PHAM',
      du_lieu_moi: {
        trang_thai: 'DA_DUYET',
        canh_bao: [],
        canh_bao_ai: ['SAI_DANH_MUC'],
      },
    },
    {
      hanh_dong: 'DUYET_SAN_PHAM',
      du_lieu_moi: {
        trang_thai: 'DA_DUYET',
        canh_bao: [],
        canh_bao_ai: [],
      },
    },
    { hanh_dong: 'DUYET_SAN_PHAM', du_lieu_moi: { trang_thai: 'DA_DUYET' } },
  ]);

  assert.deepEqual(
    {
      tong: kq.luot_goi.tong,
      ok: kq.luot_goi.thanh_cong,
      dang_goi: kq.luot_goi.dang_goi,
      anh: kq.luot_goi.co_anh,
      loi: kq.luot_goi.loi,
    },
    {
      tong: 3,
      ok: 1,
      dang_goi: 1,
      anh: 1,
      loi: { schema: 1 },
    },
  );
  assert.equal(kq.goi_y.ti_le_ap_dung, 50);
  assert.equal(kq.goi_y.ti_le_sua_lai, 50);
  assert.deepEqual(kq.goi_y.theo_truong.tieu_de, { ap_dung: 1, sua_lai: 1 });
  assert.deepEqual(kq.kiem_duyet.co_canh_bao, { duyet: 1, tu_choi: 1 });
  assert.deepEqual(
    kq.kiem_duyet.khong_canh_bao,
    { duyet: 1, tu_choi: 0 },
    'Bỏ quyết định cũ không có canh_bao',
  );
  assert.deepEqual(kq.kiem_duyet.ai_da_ra_soat.co_canh_bao, { duyet: 1, tu_choi: 0 });
  assert.equal(kq.kiem_duyet.ti_le_tu_choi_khi_co_canh_bao, 50);
  assert.equal(kq.kiem_duyet.ti_le_tu_choi_khi_khong_canh_bao, 0);
  assert.equal(tongHopThongKeAI([]).goi_y.ti_le_ap_dung, null);
});
