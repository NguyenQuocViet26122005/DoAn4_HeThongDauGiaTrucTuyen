const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');
const { randomUUID } = require('node:crypto');
const { taoDuLieuKiemThu, sanPham, hoanTac } = require('../helpers/du-lieu-mau');
const records = require('../../dist/repositories/ban-ghi');
const db = require('../../dist/repositories/ket-noi');
const { cauHinh } = require('../../dist/config/moi-truong');
const { luuDauVan } = require('../../dist/services/dau-van-anh');
const { raSoat } = require('../../dist/services/kiem-duyet-tin');
const { chuanBiAnh, goiYTuAnh, ghiPhanHoiGoiY } = require('../../dist/services/dang-ban-tu-anh');
const { thongKeAI } = require('../../dist/services/thong-ke-ai');
const dichVu = require('../../dist/services/danh-muc-san-pham');

const traVe = (obj) => ({
  status: 'completed',
  output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(obj) }] }],
});

test('Đo lường AI: kiểm duyệt có ảnh, trần lượt/ngày, phản hồi gợi ý, cảnh báo lúc duyệt và thống kê Admin', async () => {
  const khoa = ['AI_ENABLED', 'OPENAI_API_KEY', 'OPENAI_MODEL', 'AI_GIOI_HAN_NGAY'];
  const envCu = khoa.map((k) => process.env[k]);
  const fetchCu = global.fetch;
  const tep = [];
  let server;

  try {
    await hoanTac(async () => {
      const d = await taoDuLieuKiemThu();
      const sp = await sanPham(d, {
        tieu_de: 'Bình gốm men lam',
        mo_ta: 'Bình gốm vẽ tay, có vết xước nhỏ ở đáy.',
        trang_thai_duyet: 'CHO_XU_LY',
      });
      const buffer = await sharp({
        create: {
          width: 64,
          height: 64,
          channels: 3,
          background: {
            r: 30,
            g: 90,
            b: 160,
          },
        },
      })
        .png()
        .toBuffer();
      const ten = `${randomUUID()}.png`;
      const local = path.join(cauHinh.uploadRoot, 'product', String(d.seller.id), ten);

      await fs.mkdir(path.dirname(local), { recursive: true });
      await fs.writeFile(local, buffer);
      tep.push(local, `${local}.fingerprint.json`);
      await luuDauVan(local, buffer);
      await records.them('tep_dinh_kem', {
        loai_tep: 'ANH_SAN_PHAM',
        san_pham_id: sp,
        nguoi_tai_len_id: d.seller.id,
        duong_dan_tep: `/api/uploads/files/product/${d.seller.id}/${ten}`,
        la_anh_chinh: 1,
      });

      const cacYeuCau = [];
      let phanHoiGia = traVe({ canh_bao: ['ANH_KHONG_KHOP_MO_TA'] });

      process.env.AI_ENABLED = 'true';
      process.env.OPENAI_API_KEY = 'key-test';
      process.env.OPENAI_MODEL = 'model-test';
      process.env.AI_GIOI_HAN_NGAY = '2';
      global.fetch = async (_url, opt) => {
        cacYeuCau.push(JSON.parse(opt.body));

        return { ok: true, json: async () => phanHoiGia };
      };

      // 1. AI rà soát xem ảnh đã che chữ; kết quả và lượt gọi được ghi nhật ký.
      const lan1 = await raSoat(d.seller, sp, { dung_ai: true });

      assert.equal(cacYeuCau.length, 1);

      const noiDung = cacYeuCau[0].input[0].content;

      assert.equal(noiDung.filter((c) => c.type === 'input_image').length, 1);
      assert.ok(noiDung[1].image_url.startsWith('data:image/jpeg;base64,'), 'Chỉ gửi ảnh đã che');
      assert.equal(lan1.anh_ai_da_xem, 1);
      assert.deepEqual(
        lan1.canh_bao_ai.map((c) => c.ma),
        ['ANH_KHONG_KHOP_MO_TA'],
      );

      const nhatKy = async (hanhDong) =>
        db.truyVan('SELECT du_lieu_moi FROM nhat_ky_hoat_dong WHERE hanh_dong=? ORDER BY id', [
          hanhDong,
        ]);
      const json = (v) => (typeof v === 'string' ? JSON.parse(v) : v);

      assert.deepEqual(json((await nhatKy('AI_GOI'))[0].du_lieu_moi), {
        tac_vu: 'kiem_duyet',
        ket_qua: 'THANH_CONG',
        so_anh: 1,
      });

      // 2. Lỗi của provider vẫn tính là một lượt; hết lượt thì không gọi AI nữa.
      phanHoiGia = { status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } };
      await raSoat(d.admin, sp, { dung_ai: true });
      assert.equal(json((await nhatKy('AI_GOI'))[1].du_lieu_moi).ket_qua, 'incomplete');

      const lan3 = await raSoat(d.admin, sp, { dung_ai: true });

      assert.equal(cacYeuCau.length, 2, 'Hết lượt trong ngày không gọi AI');
      assert.match(lan3.thong_bao, /hết lượt AI/);
      assert.ok(lan3.canh_bao, 'Cảnh báo cơ bản vẫn trả về khi hết lượt');

      // 3. Quyết định duyệt ghi cảnh báo cơ bản và kết quả AI gần nhất có mã.
      await dichVu.duyet(d.admin, sp, {
        trang_thai_duyet: 'TU_CHOI',
        ly_do_tu_choi: 'Ảnh khác mô tả',
      });

      const quyetDinh = json(
        (
          await db.truyVan(
            "SELECT du_lieu_moi FROM nhat_ky_hoat_dong WHERE hanh_dong='DUYET_SAN_PHAM' AND doi_tuong_id=?",
            [sp],
          )
        )[0].du_lieu_moi,
      );

      assert.deepEqual(quyetDinh, {
        trang_thai: 'TU_CHOI',
        canh_bao: [],
        canh_bao_ai: ['ANH_KHONG_KHOP_MO_TA'],
      });

      // 4. Gợi ý từ ảnh cấp mã dùng một lần; phản hồi chỉ nhận trường có trong gợi ý.
      process.env.AI_GIOI_HAN_NGAY = '20';

      const cacAnh = await Promise.all(
        [1, 2, 3].map((i) =>
          sharp({
            create: {
              width: 48,
              height: 48,
              channels: 3,
              background: {
                r: 50 * i,
                g: 80,
                b: 40,
              },
            },
          })
            .jpeg()
            .toBuffer(),
        ),
      );
      const taoGoiY = async () => {
        const xem = await chuanBiAnh(
          d.seller,
          cacAnh.map((b) => ({ mimetype: 'image/jpeg', buffer: b })),
        );

        phanHoiGia = traVe({
          danh_muc_id: String(d.categoryId),
          tieu_de: 'Bình gốm men lam vẽ tay',
          tinh_trang_san_pham: null,
          mo_ta: 'Bình gốm nhìn từ ba góc.',
          thuoc_tinh: [],
          can_bo_sung: [],
        });

        return goiYTuAnh(d.seller, {
          ma: xem.ma,
          ghi_chu: 'Bình gốm',
          xac_nhan_anh_an_toan: true,
        });
      };
      const goiY = await taoGoiY();

      assert.ok(goiY.ma_goi_y);
      await assert.rejects(
        ghiPhanHoiGoiY(d.seller, sp, {
          ma_goi_y: goiY.ma_goi_y,
          cac_truong: [{ truong: 'tinh_trang_san_pham', sua_lai: false }],
        }),
        { status: 400 },
        'Trường không có trong gợi ý bị từ chối',
      );
      await assert.rejects(
        ghiPhanHoiGoiY(d.b, sp, {
          ma_goi_y: goiY.ma_goi_y,
          cac_truong: [{ truong: 'tieu_de', sua_lai: false }],
        }),
        { status: 404 },
        'Mã gợi ý của người khác không dùng được',
      );
      assert.deepEqual(
        await ghiPhanHoiGoiY(d.seller, sp, {
          ma_goi_y: goiY.ma_goi_y,
          cac_truong: [
            { truong: 'tieu_de', sua_lai: true },
            { truong: 'mo_ta', sua_lai: false },
          ],
        }),
        { da_ghi: true },
      );
      await assert.rejects(
        ghiPhanHoiGoiY(d.seller, sp, {
          ma_goi_y: goiY.ma_goi_y,
          cac_truong: [{ truong: 'tieu_de', sua_lai: true }],
        }),
        { status: 404 },
        'Mã gợi ý chỉ dùng một lần',
      );

      // 5. Thống kê Admin tổng hợp đúng các nhật ký trên.
      const tk = await thongKeAI();

      assert.equal(tk.luot_goi.tong, 3);
      assert.equal(tk.luot_goi.co_anh, 3, 'Hai lượt rà soát và một lượt gợi ý đều có ảnh');
      assert.deepEqual(tk.luot_goi.loi, { incomplete: 1 });
      assert.equal(tk.goi_y.so_lan, 1);
      assert.equal(tk.goi_y.so_truong_goi_y, 3);
      assert.equal(tk.goi_y.so_truong_ap_dung, 2);
      assert.equal(tk.goi_y.so_truong_sua_lai, 1);
      assert.deepEqual(tk.kiem_duyet.co_canh_bao, { duyet: 0, tu_choi: 1 });
      assert.equal(tk.hom_nay.da_dung, 3);

      // 6. Chỉ Admin xem thống kê; trạng thái báo còn lượt.
      const token = {};

      for (const vaiTro of ['seller', 'admin']) {
        token[vaiTro] = (
          await require('../../dist/services/nguoi-dung').dangNhap({
            email: d[vaiTro].email,
            mat_khau: d.password,
          })
        ).token;
      }
      server = http.createServer(require('../../dist/ung-dung'));
      await new Promise((ok) => server.listen(0, '127.0.0.1', ok));

      const goc = `http://127.0.0.1:${server.address().port}/api/listing-support`;
      const goi = (url, vaiTro) =>
        fetchCu(goc + url, { headers: { Authorization: `Bearer ${token[vaiTro]}` } });

      assert.equal((await goi('/stats', 'seller')).status, 403);
      assert.equal((await goi('/stats', 'admin')).status, 200);
      assert.deepEqual((await (await goi('/status', 'seller')).json()).data, {
        ai_san_sang: true,
        con_luot_hom_nay: true,
      });
    });
  } finally {
    global.fetch = fetchCu;
    khoa.forEach((k, i) => {
      if (envCu[i] === undefined) {
        delete process.env[k];
      } else {
        process.env[k] = envCu[i];
      }
    });
    await new Promise((ok) => (server ? server.close(ok) : ok()));
    for (const file of tep) {
      await fs.rm(file, { force: true });
    }
  }
});
after(require('../helpers/dong-ket-noi').dongKetNoiMotLan);
