const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { taoDuLieuKiemThu, sanPham, hoanTac } = require('../helpers/du-lieu-mau');
const coSoDuLieu = require('../../dist/repositories/ket-noi');
const kiemDinh = require('../../dist/services/kiem-dinh');
const sanPhamDichVu = require('../../dist/services/danh-muc-san-pham');

const demThongBao = async (nguoiDungId, loai, lienKet) =>
  Number(
    (
      await coSoDuLieu.layMot(
        'SELECT COUNT(*) AS so FROM thong_bao WHERE nguoi_dung_id=? AND loai=? AND duong_dan_lien_ket=?',
        [nguoiDungId, loai, lienKet],
      )
    ).so,
  );

async function hoSoDangGui(d) {
  const sp = await sanPham(d, { trang_thai_duyet: 'CHO_XU_LY', bat_buoc_kiem_dinh: 1 });
  const hoSo = await kiemDinh.tao(d.admin, sp);

  await kiemDinh.guiTrungTam(d.seller, hoSo.id, { don_vi_van_chuyen: 'Thử', ma_van_don: 'X9' });

  return { sp, hoSo };
}

test('Người bán gửi hàng thì Admin được báo; trung tâm nhận thì người bán được báo', () =>
  hoanTac(async () => {
    const d = await taoDuLieuKiemThu();
    const { hoSo } = await hoSoDangGui(d);
    const lienKet = `/inspections/${hoSo.id}`;

    assert.equal(await demThongBao(d.admin.id, 'HANG_DANG_DEN_TRUNG_TAM', lienKet), 1);

    const daNhan = await kiemDinh.nhanHang(d.admin, hoSo.id, {
      tinh_trang_khi_nhan: 'Nguyên niêm phong',
      so_kien: 1,
    });

    // Không chọn kiểm định ngay thì vẫn dừng ở bước đã nhận hàng.
    assert.equal(daNhan.trang_thai, 'DA_NHAN_TAI_TRUNG_TAM');
    assert.equal(await demThongBao(d.seller.id, 'TRUNG_TAM_DA_NHAN_HANG', lienKet), 1);
  }));

test('Tiếp nhận và bắt đầu ngay ghi đủ hai mốc, vẫn bắt buộc báo cáo trước kết quả', () =>
  hoanTac(async () => {
    const d = await taoDuLieuKiemThu();
    const { hoSo } = await hoSoDangGui(d);
    const nhan = {
      tinh_trang_khi_nhan: 'Nguyên niêm phong',
      so_kien: 1,
      bat_dau_ngay: true,
    };
    const daNhan = await kiemDinh.nhanHang(d.admin, hoSo.id, nhan);

    assert.equal(daNhan.trang_thai, 'DANG_KIEM_DINH');
    assert.ok(daNhan.ngay_nhan_trung_tam);

    const nhatKy = await coSoDuLieu.truyVan(
      "SELECT hanh_dong FROM nhat_ky_hoat_dong WHERE loai_doi_tuong='kiem_dinh_san_pham' AND doi_tuong_id=? ORDER BY id",
      [hoSo.id],
    );

    assert.deepEqual(nhatKy.map((muc) => muc.hanh_dong).slice(-2), [
      'XAC_NHAN_TRUNG_TAM_NHAN_HANG',
      'BAT_DAU_KIEM_DINH',
    ]);
    await assert.rejects(kiemDinh.nhanHang(d.admin, hoSo.id, nhan), { status: 409 });
    await assert.rejects(
      kiemDinh.ghiKetQua(d.admin, hoSo.id, {
        ket_qua: 'DAT',
        ten_chuyen_gia: 'Chuyên gia',
        don_vi_kiem_dinh: 'Trung tâm',
        ngay_kiem_dinh: new Date().toISOString(),
        nhan_xet: 'Đạt',
      }),
      { status: 409, message: /báo cáo/ },
    );
  }));

test('Chủ sản phẩm thấy ngay có tạo phiên được không; người khác không thấy', () =>
  hoanTac(async () => {
    const d = await taoDuLieuKiemThu();
    const daDuyet = await sanPham(d, { trang_thai_duyet: 'DA_DUYET', bat_buoc_kiem_dinh: 0 });
    const choDuyet = await sanPham(d, { trang_thai_duyet: 'CHO_XU_LY', bat_buoc_kiem_dinh: 0 });
    const cuaChu = await sanPhamDichVu.chiTiet(d.seller, daDuyet);

    assert.equal(cuaChu.co_the_tao_phien, true);
    assert.equal(cuaChu.ly_do_khong_tao_phien, null);

    const chuaDuyet = await sanPhamDichVu.chiTiet(d.seller, choDuyet);

    assert.equal(chuaDuyet.co_the_tao_phien, false);
    assert.match(chuaDuyet.ly_do_khong_tao_phien, /chờ Admin/);
    assert.equal('co_the_tao_phien' in (await sanPhamDichVu.chiTiet(null, daDuyet)), false);
  }));

after(require('../helpers/dong-ket-noi').dongKetNoiMotLan);
