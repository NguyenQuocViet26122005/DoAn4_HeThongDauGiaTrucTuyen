const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { taoDuLieuKiemThu, hoanTac, phienDauGia } = require('../helpers/du-lieu-mau');
const records = require('../../dist/repositories/ban-ghi');
const dauGia = require('../../dist/services/dau-gia');
const donHang = require('../../dist/services/don-hang');
const tranhChap = require('../../dist/services/tranh-chap');

// Đơn người bán tự gửi, đã thanh toán đủ, đang chờ gửi hàng.
async function donChoGuiHang(d) {
  const phien = await phienDauGia(d, { gia_mua_ngay: '20000000', cho_phep_mua_ngay: 1 });
  const { don_hang: don } = await dauGia.muaNgay(d.a, phien, {});

  assert.equal(don.trang_thai, 'CHO_GUI_HANG');

  return { phien, don };
}

async function yeuCauHuy(d, don) {
  const hoSo = await tranhChap.mo(d.a, don.id, {
    ly_do: 'KHAC',
    mo_ta: 'Tôi muốn dừng nhận hàng trước khi người bán gửi.',
    yeu_cau_huy: true,
  });

  await tranhChap.tiepNhan(d.admin, hoSo.id);

  return hoSo;
}

test('Yêu cầu hủy trước khi gửi: Admin không chấp nhận thì đơn quay lại chờ gửi hàng và đi tiếp tới hoàn tất', async () => {
  await hoanTac(async () => {
    const d = await taoDuLieuKiemThu();
    const { don } = await donChoGuiHang(d);
    const hanCu = (await records.layTheoId('don_hang', don.id)).han_nguoi_ban_gui_hang;
    const hoSo = await yeuCauHuy(d, don);

    await assert.rejects(
      donHang.guiHang(d.seller, don.id, { don_vi_van_chuyen: 'Test', ma_van_don: 'T-1' }),
      { status: 409 },
      'Đang chờ Admin xét thì người bán chưa gửi hàng',
    );
    await assert.rejects(
      tranhChap.giaiQuyet(d.admin, hoSo.id, { ket_qua: 'NGUOI_BAN', ket_qua_xu_ly: 'Giải ngân.' }),
      { status: 409 },
      'Chưa giao hàng thì không giải ngân',
    );
    await assert.rejects(
      tranhChap.giaiQuyet(d.admin, hoSo.id, {
        ket_qua: 'TIEP_TUC',
        so_tien_hoan: '1000',
        ket_qua_xu_ly: 'Tiếp tục.',
      }),
      { status: 400 },
      'Tiếp tục giao dịch không kèm hoàn tiền',
    );

    const ketQua = await tranhChap.giaiQuyet(d.admin, hoSo.id, {
      ket_qua: 'TIEP_TUC',
      ket_qua_xu_ly: 'Không có căn cứ hủy; người bán tiếp tục gửi hàng.',
    });
    const sau = await records.layTheoId('don_hang', don.id);

    assert.equal(ketQua.trang_thai, 'GIAI_QUYET_CHO_NGUOI_BAN');
    assert.equal(sau.trang_thai, 'CHO_GUI_HANG');
    assert.equal(sau.trang_thai_giu_tien, 'DANG_GIU', 'Tiền vẫn được giữ trung gian');
    assert.ok(
      new Date(sau.han_nguoi_ban_gui_hang).getTime() >= new Date(hanCu).getTime(),
      'Hạn gửi hàng không bị rút ngắn',
    );

    await donHang.guiHang(d.seller, don.id, { don_vi_van_chuyen: 'Test', ma_van_don: 'T-1' });
    await donHang.xacNhanDaGiao(d.a, don.id);
    await donHang.xacNhanHoanThanh(d.a, don.id);
    assert.equal((await records.layTheoId('don_hang', don.id)).trang_thai, 'HOAN_THANH');
  });
});

test('Không cho tiếp tục giao dịch khi hàng đã giao tới người mua', async () => {
  await hoanTac(async () => {
    const d = await taoDuLieuKiemThu();
    const { don } = await donChoGuiHang(d);

    await donHang.guiHang(d.seller, don.id, { don_vi_van_chuyen: 'Test', ma_van_don: 'T-2' });
    await donHang.xacNhanDaGiao(d.a, don.id);

    const hoSo = await tranhChap.mo(d.a, don.id, {
      ly_do: 'HONG_HOC',
      mo_ta: 'Mặt kính bị nứt khi mở hộp.',
    });

    await tranhChap.tiepNhan(d.admin, hoSo.id);
    await assert.rejects(
      tranhChap.giaiQuyet(d.admin, hoSo.id, { ket_qua: 'TIEP_TUC', ket_qua_xu_ly: 'Tiếp tục.' }),
      { status: 409 },
    );
  });
});

after(require('../helpers/dong-ket-noi').dongKetNoiMotLan);
