import type { NguoiDungDangNhap } from '../types/nghiep-vu';
import {
  taoPhienSchema,
  datGiaSchema,
  huyPhienSchema,
  duyetHuySchema,
} from '../validations/dau-gia.schema';
import type { BoLocDanhSach, TruyVanDanhSach, DuLieuGhi } from '../types/nghiep-vu';
import coSoDuLieu = require('../repositories/ket-noi');
import khoBanGhi = require('../repositories/ban-ghi');
import khoDuLieu = require('../repositories/dau-gia');
import heThong = require('../repositories/he-thong');
import cacNguoiDung = require('../repositories/nguoi-dung');
import cauHinhNghiepVu = require('./cau-hinh');
import danhMucSanPham = require('./danh-muc-san-pham');
import boTinhGia = require('./tinh-gia-tu-dong');
import { baoViecQuanTri, ghiNhatKy, taoThongBao, thongBaoMotLan } from './nhat-ky-thong-bao';
import cacSuKien = require('../sockets/su-kien');
import kiemTra = require('../validations/du-lieu-dau-vao');
import { baoDam, batBuocTonTai, cungId } from '../utils/loi';
import { donViTienNho, chuoiTien } from '../utils/tien';
import thoiGian = require('../utils/thoi-gian');
import { phienCongKhai } from '../utils/du-lieu-cong-khai';
import datCoc = require('./dat-coc');
import { thanhToanSchema } from '../validations/don-hang.schema';
import { taoKhoaYeuCau, ketQuaDaXuLy, luuKetQua } from './yeu-cau-thanh-toan';
import { khoaSanPham } from '../repositories/nghia-vu-san-pham';
import { lyDoKhongTaoPhien, ketQuaSauPhien } from './dieu-kien-tao-phien';

async function tao(nguoiDung: NguoiDungDangNhap, duLieuNhap: unknown) {
  const dauVao = kiemTra.docSchema(taoPhienSchema, duLieuNhap);
  const duLieu = {
    san_pham_id: kiemTra.id(dauVao.san_pham_id),
    phi_van_chuyen: kiemTra.tienVietNam(dauVao.phi_van_chuyen ?? 0, 'Phí vận chuyển'),
    gia_khoi_diem: kiemTra.tienVietNam(dauVao.gia_khoi_diem, 'Giá khởi điểm', true),
    gia_san: dauVao.gia_san == null ? null : kiemTra.tienVietNam(dauVao.gia_san, 'Giá sàn', true),
    gia_mua_ngay:
      dauVao.gia_mua_ngay == null
        ? null
        : kiemTra.tienVietNam(dauVao.gia_mua_ngay, 'Giá mua ngay', true),
    thoi_gian_bat_dau: thoiGian.kiemTraNgayNhap(dauVao.thoi_gian_bat_dau, 'Bắt đầu'),
    thoi_gian_ket_thuc: thoiGian.kiemTraNgayNhap(dauVao.thoi_gian_ket_thuc, 'Kết thúc'),
  };

  baoDam(
    duLieu.gia_san == null || donViTienNho(duLieu.gia_san) >= donViTienNho(duLieu.gia_khoi_diem),
    400,
    'Giá sàn không thấp hơn giá khởi điểm',
  );
  baoDam(
    duLieu.gia_mua_ngay == null ||
      donViTienNho(duLieu.gia_mua_ngay) >= donViTienNho(duLieu.gia_san ?? duLieu.gia_khoi_diem),
    400,
    'Giá mua ngay không thấp hơn giá sàn/khởi điểm',
  );
  baoDam(
    thoiGian.doiThanhNgay(duLieu.thoi_gian_ket_thuc) >
      thoiGian.doiThanhNgay(duLieu.thoi_gian_bat_dau),
    400,
    'Kết thúc phải sau bắt đầu',
  );

  return coSoDuLieu.giaoDich(async () => {
    await heThong.khoaCauHinh();
    await danhMucSanPham.kiemTraNguoiBan(nguoiDung);

    const sanPham = await khoaSanPham(duLieu.san_pham_id);

    baoDam(cungId(sanPham.nguoi_ban_id, nguoiDung.id), 403, 'Sản phẩm không thuộc tài khoản');
    baoDam(sanPham.trang_thai_duyet === 'DA_DUYET', 409, 'Sản phẩm chưa được duyệt');

    await require('./kiem-dinh').kiemTraDuocDauGia(sanPham);

    if (!(await danhMucSanPham.sanPhamDuocTaoPhien(sanPham.id))) {
      const chan = await lyDoKhongTaoPhien(sanPham);

      baoDam(
        false,
        409,
        chan?.ly_do ||
          'Sản phẩm còn phiên, đơn hàng hoặc đề nghị mua tiếp chưa kết thúc; chưa thể tạo phiên mới',
      );
    }

    const thoiGianHienTai = await coSoDuLieu.thoiGianHienTai();

    baoDam(
      thoiGian.doiThanhNgay(duLieu.thoi_gian_ket_thuc) > thoiGian.doiThanhNgay(thoiGianHienTai),
      400,
      'Thời gian kết thúc đã qua',
    );
    baoDam(
      thoiGian.doiThanhNgay(duLieu.thoi_gian_bat_dau).getTime() >=
        thoiGian.doiThanhNgay(thoiGianHienTai).getTime() - 60000,
      400,
      'Không được lên lịch trong quá khứ',
    );

    cauHinhNghiepVu.buocGiaTaiMuc(donViTienNho(duLieu.gia_khoi_diem), await heThong.cacBuocGia());

    const id = await khoBanGhi.them('phien_dau_gia', {
      ...duLieu,
      ...(await cauHinhNghiepVu.chupChinhSachCoc(duLieu.gia_khoi_diem, dauVao.yeu_cau_dat_coc)),
      gia_hien_tai: duLieu.gia_khoi_diem,
      cho_phep_mua_ngay: duLieu.gia_mua_ngay ? 1 : 0,
      thoi_gian_ket_thuc_goc: duLieu.thoi_gian_ket_thuc,
      trang_thai: thoiGian.daHetHan(duLieu.thoi_gian_bat_dau, thoiGianHienTai)
        ? 'HOAT_DONG'
        : 'DA_LEN_LICH',
      nguong_phut_chot_giay: await cauHinhNghiepVu.docSoCauHinh('ANTI_SNIPE_THRESHOLD_SECONDS'),
      so_giay_gia_han: await cauHinhNghiepVu.docSoCauHinh('ANTI_SNIPE_EXTENSION_SECONDS'),
    });

    await ghiNhatKy(nguoiDung.id, 'TAO_PHIEN', 'phien_dau_gia', id);

    return phienCongKhai(await khoDuLieu.layTheoId(id));
  });
}

async function layPhienDangChay(id) {
  const banGhi = batBuocTonTai(await khoDuLieu.layTheoId(kiemTra.id(id), true));
  const thoiGianHienTai = await coSoDuLieu.thoiGianHienTai();

  if (
    banGhi.trang_thai === 'DA_LEN_LICH' &&
    thoiGian.daHetHan(banGhi.thoi_gian_bat_dau, thoiGianHienTai) &&
    !thoiGian.daHetHan(banGhi.thoi_gian_ket_thuc, thoiGianHienTai)
  ) {
    await khoBanGhi.capNhat('phien_dau_gia', id, { trang_thai: 'HOAT_DONG' });

    banGhi.trang_thai = 'HOAT_DONG';
  }

  baoDam(
    banGhi.trang_thai === 'HOAT_DONG' &&
      thoiGian.daHetHan(banGhi.thoi_gian_bat_dau, thoiGianHienTai) &&
      !thoiGian.daHetHan(banGhi.thoi_gian_ket_thuc, thoiGianHienTai),
    409,
    'Phiên chưa bắt đầu hoặc đã kết thúc',
  );
  baoDam(banGhi.trang_thai_duyet === 'DA_DUYET', 409, 'Sản phẩm không đủ điều kiện đấu giá');

  return { row: banGhi, now: thoiGianHienTai };
}

async function kiemTraNguoiMua(nguoiDung: NguoiDungDangNhap, banGhi) {
  const taiKhoan = batBuocTonTai(await cacNguoiDung.layTheoId(nguoiDung.id, true));

  baoDam(
    taiKhoan.vai_tro === 'NGUOI_DUNG' && taiKhoan.trang_thai_tai_khoan === 'HOAT_DONG',
    403,
    'Tài khoản không được tham gia đấu giá',
  );
  baoDam(
    !cungId(banGhi.nguoi_ban_id, nguoiDung.id),
    403,
    'Người bán không được tự đấu giá hoặc mua sản phẩm',
  );

  const diaChi = await cacNguoiDung.diaChiMacDinh(nguoiDung.id);

  baoDam(diaChi, 409, 'Cần thêm địa chỉ giao hàng trước khi tham gia');

  return diaChi;
}

async function datGia(nguoiDung: NguoiDungDangNhap, id, duLieuNhap: unknown) {
  const dauVao = kiemTra.docSchema(datGiaSchema, duLieuNhap);
  const tranGia = kiemTra.tienVietNam(dauVao.gia_toi_da, 'Mức giá tối đa', true);

  return coSoDuLieu.giaoDich(async () => {
    const { row: banGhi, now: thoiGianHienTai } = await layPhienDangChay(id);

    await kiemTraNguoiMua(nguoiDung, banGhi);
    await datCoc.kiemTraQuyenDatGia(banGhi, nguoiDung.id);

    const cacMucToiDa = await khoDuLieu.cacMucToiDa(id);
    const ketQua = boTinhGia.tinhKetQuaDauGia(
      banGhi,
      cacMucToiDa,
      nguoiDung.id,
      tranGia,
      await heThong.cacBuocGia(),
    );

    await coSoDuLieu.truyVan(
      `INSERT INTO tham_gia_phien (phien_dau_gia_id,nguoi_dung_id,gia_toi_da,thoi_gian_dat_gia_toi_da)
       VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE gia_toi_da=VALUES(gia_toi_da),thoi_gian_dat_gia_toi_da=VALUES(thoi_gian_dat_gia_toi_da)`,
      [id, nguoiDung.id, tranGia, thoiGianHienTai],
    );

    let luotTraGiaCuoiId = null;

    for (const phanTu of ketQua.publicBids) {
      luotTraGiaCuoiId = await khoBanGhi.them('luot_tra_gia', {
        phien_dau_gia_id: id,
        nguoi_tra_gia_id: phanTu.bidderId,
        so_tien: chuoiTien(phanTu.price),
        loai_tra_gia: phanTu.type,
        ngay_tao: thoiGianHienTai,
      });
    }

    const daDatGiaSan = banGhi.gia_san == null || ketQua.price >= donViTienNho(banGhi.gia_san);
    const thayDoi: DuLieuGhi = {
      gia_hien_tai: chuoiTien(ketQua.price),
      nguoi_dan_dau_id: ketQua.winnerId,
      dat_gia_san: daDatGiaSan ? 1 : 0,
      tong_luot_tra_gia: Number(banGhi.tong_luot_tra_gia) + ketQua.publicBids.length,
    };

    if (ketQua.validPublicBid && (banGhi.gia_san == null || daDatGiaSan)) {
      thayDoi.cho_phep_mua_ngay = 0;
    }

    const conLai =
      thoiGian.doiThanhNgay(banGhi.thoi_gian_ket_thuc).getTime() -
      thoiGian.doiThanhNgay(thoiGianHienTai).getTime();

    if (
      ketQua.validPublicBid &&
      banGhi.bat_chong_phut_chot &&
      conLai > 0 &&
      conLai <= banGhi.nguong_phut_chot_giay * 1000
    ) {
      baoDam(banGhi.so_giay_gia_han > 0, 409, 'Cấu hình gia hạn không hợp lệ');

      thayDoi.thoi_gian_ket_thuc = thoiGian.congGiay(
        banGhi.thoi_gian_ket_thuc,
        banGhi.so_giay_gia_han,
      );
      thayDoi.so_lan_gia_han = Number(banGhi.so_lan_gia_han) + 1;

      await khoBanGhi.them('nhat_ky_hoat_dong', {
        nguoi_thuc_hien_id: nguoiDung.id,
        hanh_dong: 'GIA_HAN_PHIEN',
        loai_doi_tuong: 'phien_dau_gia',
        doi_tuong_id: id,
        phien_dau_gia_id: id,
        luot_tra_gia_id: luotTraGiaCuoiId,
        du_lieu_moi: JSON.stringify({
          thoi_gian_ket_thuc_cu: banGhi.thoi_gian_ket_thuc,
          thoi_gian_ket_thuc_moi: thayDoi.thoi_gian_ket_thuc,
          so_giay_them: banGhi.so_giay_gia_han,
        }),
      });
    }

    await khoBanGhi.capNhat('phien_dau_gia', id, thayDoi);

    await ghiNhatKy(nguoiDung.id, 'DAT_GIA_TOI_DA', 'phien_dau_gia', id);

    // Không ghi mức tối đa vào nhật ký.
    const lienKet = `/auctions/${id}`;

    if (ketQua.validPublicBid) {
      if (banGhi.nguoi_dan_dau_id && !cungId(banGhi.nguoi_dan_dau_id, ketQua.winnerId)) {
        await taoThongBao(
          banGhi.nguoi_dan_dau_id,
          'BI_VUOT_GIA',
          'Bạn đã bị vượt giá',
          'Có người đang dẫn đầu phiên đấu giá.',
          lienKet,
        );
      }
      if (!cungId(nguoiDung.id, ketQua.winnerId)) {
        await taoThongBao(
          nguoiDung.id,
          'BI_VUOT_GIA',
          'Mức đặt chưa dẫn đầu',
          'Hệ thống đã có giá trả hợp lệ cao hơn hoặc được ưu tiên trước.',
          lienKet,
        );
      }
      if (!cungId(banGhi.nguoi_dan_dau_id, ketQua.winnerId)) {
        await taoThongBao(
          ketQua.winnerId,
          'DANG_DAN_DAU',
          'Bạn đang dẫn đầu',
          'Bạn đang dẫn đầu phiên đấu giá.',
          lienKet,
        );
      }
    }

    const daCapNhat = await khoDuLieu.layTheoId(id);

    if (ketQua.validPublicBid) {
      cacSuKien.phienDauGia(daCapNhat);
    }

    return {
      ...phienCongKhai(daCapNhat),
      ban_dang_dan_dau: cungId(nguoiDung.id, ketQua.winnerId),
      da_ghi_nhan: true,
    };
  });
}

async function muaNgay(nguoiDung: NguoiDungDangNhap, id, duLieuNhap: unknown = {}) {
  const dauVao = kiemTra.docSchema(thanhToanSchema, duLieuNhap);
  const khoa = taoKhoaYeuCau(dauVao);

  return coSoDuLieu.giaoDich(async () => {
    const phien = batBuocTonTai(await khoDuLieu.layTheoId(kiemTra.id(id), true));
    const daXuLy = await ketQuaDaXuLy('MUA_NGAY_THANH_TOAN', khoa, nguoiDung.id, phien.id);
    const dichVuDon = require('./don-hang');

    if (daXuLy) {
      return {
        ...daXuLy,
        phien: phienCongKhai(phien),
        don_hang: daXuLy.don_hang_id
          ? await dichVuDon.chiTiet(nguoiDung, daXuLy.don_hang_id)
          : null,
      };
    }
    if (phien.ly_do_ket_thuc === 'MUA_NGAY' && cungId(phien.nguoi_dan_dau_id, nguoiDung.id)) {
      const don = await require('../repositories/don-hang').donDangXuLyCuaPhien(phien.id);

      baoDam(don && cungId(don.nguoi_mua_id, nguoiDung.id), 409, 'Đơn Mua ngay không còn hiệu lực');

      return {
        ket_qua_mo_phong: 'THANH_CONG',
        phien: phienCongKhai(phien),
        don_hang: await dichVuDon.chiTiet(nguoiDung, don.id),
      };
    }

    const { row: banGhi, now: thoiGianHienTai } = await layPhienDangChay(id);
    const diaChi = await kiemTraNguoiMua(nguoiDung, banGhi);

    baoDam(boTinhGia.choPhepMuaNgay(banGhi), 409, 'Mua ngay không còn hiệu lực');

    if (dauVao.ket_qua_mo_phong === 'THAT_BAI') {
      const ketQua = { ket_qua_mo_phong: 'THAT_BAI', don_hang_id: null };

      await luuKetQua('MUA_NGAY_THANH_TOAN', khoa, nguoiDung.id, id, ketQua);

      await ghiNhatKy(nguoiDung.id, 'MUA_NGAY_THANH_TOAN_THAT_BAI', 'phien_dau_gia', id);

      return {
        ...ketQua,
        phien: phienCongKhai(banGhi),
        don_hang: null,
      };
    }

    await khoBanGhi.capNhat('phien_dau_gia', id, {
      trang_thai: 'DA_KET_THUC',
      ly_do_ket_thuc: 'MUA_NGAY',
      nguoi_dan_dau_id: nguoiDung.id,
      gia_hien_tai: banGhi.gia_mua_ngay,
      dat_gia_san: 1,
      cho_phep_mua_ngay: 0,
      thoi_gian_ket_thuc: thoiGian.ngaySQL(thoiGianHienTai),
    });

    const daCapNhat = await khoDuLieu.layTheoId(id);
    const donHang = await dichVuDon.taoDonNguoiThang(
      daCapNhat,
      nguoiDung.id,
      banGhi.gia_mua_ngay,
      'THANG_DAU_GIA',
      diaChi,
    );
    const daThanhToan = await dichVuDon.thanhToan(nguoiDung, donHang.id, {
      ...dauVao,
      khoa_yeu_cau: khoa,
    });

    baoDam(daThanhToan.trang_thai === 'CHO_GUI_HANG', 409, 'Chưa thanh toán đủ để chốt Mua ngay');

    await datCoc.ketThucPhien(id);

    const ketQua = { ket_qua_mo_phong: 'THANH_CONG', don_hang_id: donHang.id };

    await luuKetQua('MUA_NGAY_THANH_TOAN', khoa, nguoiDung.id, id, ketQua);
    await dongYeuCauHuyConMo(daCapNhat);
    await thongBaoKetThuc(daCapNhat);

    await ghiNhatKy(nguoiDung.id, 'MUA_NGAY_THANH_CONG', 'phien_dau_gia', id);
    cacSuKien.phienDauGia(daCapNhat, 'auction:ended');

    return {
      ...ketQua,
      phien: phienCongKhai(daCapNhat),
      don_hang: daThanhToan,
    };
  });
}

// Phiên đã có kết quả thì yêu cầu hủy còn mở không thể duyệt nữa; đóng lại để người bán biết.
async function dongYeuCauHuyConMo(banGhi) {
  const yeuCau = await khoDuLieu.yeuCauHuyDangCho(banGhi.id);

  if (!yeuCau) {
    return;
  }

  const ghiChu = 'Phiên đã kết thúc trước khi Admin xét yêu cầu hủy.';

  await khoBanGhi.capNhat('yeu_cau_xu_ly', yeuCau.id, {
    trang_thai: 'TU_CHOI',
    ghi_chu_duyet: ghiChu,
    ngay_duyet: await coSoDuLieu.thoiGianHienTai(),
  });

  await ghiNhatKy(null, 'DONG_YEU_CAU_HUY_KHI_KET_THUC', 'phien_dau_gia', banGhi.id);
  await taoThongBao(
    banGhi.nguoi_ban_id,
    'DUYET_HUY_PHIEN',
    'Yêu cầu hủy đã đóng',
    ghiChu,
    `/auctions/${banGhi.id}`,
  );
}

async function thongBaoKetThuc(banGhi) {
  if (banGhi.trang_thai === 'THAT_BAI') {
    await taoThongBao(
      banGhi.nguoi_ban_id,
      'PHIEN_THAT_BAI',
      'Phiên kết thúc không có người thắng',
      banGhi.ly_do_ket_thuc === 'KHONG_DAT_GIA_SAN'
        ? 'Giá cuối chưa đạt giá sàn. Bạn có thể đăng lại sản phẩm.'
        : 'Phiên không có lượt trả giá. Bạn có thể đăng lại sản phẩm.',
      `/auctions/${banGhi.id}`,
    );
  }

  for (const nguoiNhan of await khoDuLieu.nguoiThamGia(banGhi.id)) {
    if (
      cungId(nguoiNhan.nguoi_tra_gia_id, banGhi.nguoi_dan_dau_id) &&
      banGhi.trang_thai === 'DA_KET_THUC'
    ) {
      continue;
    }

    await taoThongBao(
      nguoiNhan.nguoi_tra_gia_id,
      'KET_THUC_PHIEN',
      'Phiên đấu giá đã kết thúc',
      banGhi.trang_thai === 'THAT_BAI'
        ? 'Phiên không có giao dịch thành công.'
        : 'Bạn không thắng phiên đấu giá này.',
      `/auctions/${banGhi.id}`,
    );
  }
}

async function xuLyDenHan(id) {
  return coSoDuLieu.giaoDich(async () => {
    const banGhi = batBuocTonTai(await khoDuLieu.layTheoId(kiemTra.id(id), true));
    const thoiGianHienTai = await coSoDuLieu.thoiGianHienTai();

    if (!['DA_LEN_LICH', 'HOAT_DONG'].includes(banGhi.trang_thai)) {
      return phienCongKhai(banGhi);
    }
    if (!thoiGian.daHetHan(banGhi.thoi_gian_bat_dau, thoiGianHienTai)) {
      return phienCongKhai(banGhi);
    }
    if (!thoiGian.daHetHan(banGhi.thoi_gian_ket_thuc, thoiGianHienTai)) {
      if (banGhi.trang_thai === 'DA_LEN_LICH') {
        await khoBanGhi.capNhat('phien_dau_gia', id, { trang_thai: 'HOAT_DONG' });

        banGhi.trang_thai = 'HOAT_DONG';

        cacSuKien.phienDauGia(banGhi, 'auction:started');
        await ghiNhatKy(null, 'MO_PHIEN', 'phien_dau_gia', id);
      }

      return phienCongKhai(banGhi);
    }

    let trangThai = 'DA_KET_THUC',
      lyDo = 'CO_NGUOI_THANG';

    if (!banGhi.nguoi_dan_dau_id || Number(banGhi.tong_luot_tra_gia) === 0) {
      trangThai = 'THAT_BAI';
      lyDo = 'KHONG_CO_TRA_GIA';
    } else if (
      banGhi.gia_san != null &&
      donViTienNho(banGhi.gia_hien_tai) < donViTienNho(banGhi.gia_san)
    ) {
      trangThai = 'THAT_BAI';
      lyDo = 'KHONG_DAT_GIA_SAN';
    }

    await khoBanGhi.capNhat('phien_dau_gia', id, {
      trang_thai: trangThai,
      ly_do_ket_thuc: lyDo,
      cho_phep_mua_ngay: 0,
    });

    const daCapNhat = await khoDuLieu.layTheoId(id);

    if (trangThai === 'DA_KET_THUC') {
      const don = await require('./don-hang').taoDonNguoiThang(
        daCapNhat,
        banGhi.nguoi_dan_dau_id,
        banGhi.gia_hien_tai,
      );

      await taoThongBao(
        banGhi.nguoi_dan_dau_id,
        'THANG_PHIEN',
        'Bạn đã thắng phiên đấu giá',
        `Giá trúng ${Number(banGhi.gia_hien_tai).toLocaleString('vi-VN')} ₫. Mở đơn để hoàn tất thanh toán.`,
        `/orders/${don.id}`,
      );
    }
    await datCoc.ketThucPhien(id);
    await dongYeuCauHuyConMo(daCapNhat);
    await thongBaoKetThuc(daCapNhat);

    await ghiNhatKy(null, 'KET_THUC_PHIEN', 'phien_dau_gia', id, {
      trang_thai: trangThai,
      ly_do: lyDo,
    });
    cacSuKien.phienDauGia(daCapNhat, 'auction:ended');

    return phienCongKhai(daCapNhat);
  });
}

async function guiYeuCauHuy(nguoiDung: NguoiDungDangNhap, id, duLieuNhap: unknown) {
  const dauVao = kiemTra.docSchema(huyPhienSchema, duLieuNhap);
  const lyDo = kiemTra.chuoi(dauVao.ly_do, 'Lý do', 1000);

  return coSoDuLieu.giaoDich(async () => {
    const banGhi = batBuocTonTai(await khoDuLieu.layTheoId(kiemTra.id(id), true));

    baoDam(cungId(banGhi.nguoi_ban_id, nguoiDung.id), 403, 'Phiên không thuộc tài khoản');
    baoDam(
      ['DA_LEN_LICH', 'HOAT_DONG'].includes(banGhi.trang_thai) &&
        !thoiGian.daHetHan(banGhi.thoi_gian_ket_thuc, await coSoDuLieu.thoiGianHienTai()),
      409,
      'Phiên đã kết thúc',
    );
    baoDam(!(await khoDuLieu.yeuCauHuyDangCho(id)), 409, 'Đã có yêu cầu hủy đang chờ');

    const yeuCauId = await khoBanGhi.them('yeu_cau_xu_ly', {
      loai_yeu_cau: 'HUY_PHIEN',
      phien_dau_gia_id: id,
      nguoi_yeu_cau_id: nguoiDung.id,
      ly_do: lyDo,
    });

    await ghiNhatKy(nguoiDung.id, 'YEU_CAU_HUY_PHIEN', 'phien_dau_gia', id);

    await baoViecQuanTri(
      'YEU_CAU_HUY_PHIEN',
      `Người bán xin hủy phiên #${id}`,
      'Phiên vẫn chạy cho đến khi bạn xử lý yêu cầu.',
      '/admin/auctions',
    );

    return khoBanGhi.layTheoId('yeu_cau_xu_ly', yeuCauId);
  });
}

async function duyetHuyPhien(quanTri: NguoiDungDangNhap, yeuCauId, duLieuNhap: unknown) {
  const dauVao = kiemTra.docSchema(duyetHuySchema, duLieuNhap);
  const trangThai = kiemTra.giaTriLuaChon(dauVao.trang_thai, ['DA_DUYET', 'TU_CHOI'], 'Trạng thái');
  const ghiChu = kiemTra.chuoi(dauVao.ghi_chu_duyet, 'Ghi chú duyệt', 1000);

  return coSoDuLieu.giaoDich(async () => {
    const banDau = batBuocTonTai(await khoBanGhi.layTheoId('yeu_cau_xu_ly', kiemTra.id(yeuCauId)));

    baoDam(banDau.loai_yeu_cau === 'HUY_PHIEN', 404, 'Không tìm thấy yêu cầu hủy phiên');

    const banGhi = batBuocTonTai(await khoDuLieu.layTheoId(banDau.phien_dau_gia_id, true));
    const yeuCauHuy = batBuocTonTai(await khoBanGhi.layTheoId('yeu_cau_xu_ly', yeuCauId, true));

    baoDam(yeuCauHuy.trang_thai === 'CHO_XU_LY', 409, 'Yêu cầu đã xử lý');

    if (trangThai === 'DA_DUYET') {
      baoDam(
        ['DA_LEN_LICH', 'HOAT_DONG'].includes(banGhi.trang_thai) &&
          !thoiGian.daHetHan(banGhi.thoi_gian_ket_thuc, await coSoDuLieu.thoiGianHienTai()),
        409,
        'Phiên đã kết thúc',
      );

      await khoBanGhi.capNhat('phien_dau_gia', banGhi.id, {
        trang_thai: 'DA_HUY',
        ly_do_ket_thuc: 'HUY_THEO_YEU_CAU_NGUOI_BAN',
        cho_phep_mua_ngay: 0,
      });

      await datCoc.ketThucPhien(banGhi.id);

      for (const p of await khoDuLieu.nguoiThamGia(banGhi.id)) {
        await taoThongBao(
          p.nguoi_tra_gia_id,
          'HUY_PHIEN',
          'Phiên đấu giá đã bị hủy',
          ghiChu,
          `/auctions/${banGhi.id}`,
        );
      }

      cacSuKien.phienDauGia(await khoDuLieu.layTheoId(banGhi.id), 'auction:ended');
    }

    await khoBanGhi.capNhat('yeu_cau_xu_ly', yeuCauId, {
      trang_thai: trangThai,
      nguoi_duyet_id: quanTri.id,
      ghi_chu_duyet: ghiChu,
      ngay_duyet: await coSoDuLieu.thoiGianHienTai(),
    });

    await ghiNhatKy(quanTri.id, 'DUYET_HUY_PHIEN', 'phien_dau_gia', banGhi.id, {
      trang_thai: trangThai,
    });
    await taoThongBao(
      banGhi.nguoi_ban_id,
      'DUYET_HUY_PHIEN',
      'Kết quả yêu cầu hủy',
      ghiChu,
      `/auctions/${banGhi.id}`,
    );

    return khoBanGhi.layTheoId('yeu_cau_xu_ly', yeuCauId);
  });
}

async function danhSach(
  nguoiDung: NguoiDungDangNhap,
  truyVan: TruyVanDanhSach = {},
  phamVi: 'public' | 'admin' | 'mine' | 'watchlist' | 'bids' = 'public',
) {
  if (phamVi === 'admin') {
    baoDam(nguoiDung?.vai_tro === 'QUAN_TRI', 403, 'Chỉ quản trị viên được xem toàn bộ phiên');
  }

  const boLoc: BoLocDanhSach = {
    search: truyVan.q ? kiemTra.chuoi(truyVan.q, 'Tìm kiếm', 100) : undefined,
    chiDanhMucDangHoatDong: phamVi === 'public',
    status: truyVan.trang_thai
      ? kiemTra.giaTriLuaChon(
          truyVan.trang_thai,
          ['DA_LEN_LICH', 'HOAT_DONG', 'DA_KET_THUC', 'THAT_BAI', 'DA_HUY'],
          'Trạng thái',
        )
      : undefined,
    categoryId: truyVan.danh_muc_id ? kiemTra.id(truyVan.danh_muc_id) : undefined,
  };

  if (phamVi === 'mine') {
    boLoc.sellerId = nguoiDung.id;
  }
  if (phamVi === 'watchlist') {
    boLoc.watcherId = nguoiDung.id;
  }
  if (phamVi === 'bids') {
    boLoc.bidderId = nguoiDung.id;
  }

  await chotPhienDenHan();

  return (await khoDuLieu.danhSach(kiemTra.phanTrang(truyVan), boLoc)).map(phienCongKhai);
}

// Hàng đợi yêu cầu hủy của Admin: chốt phiên đã hết giờ trước, để yêu cầu của phiên đã kết thúc
// tự đóng (kèm ghi chú) thay vì còn hiện "Chờ xử lý" rồi bị từ chối khi bấm duyệt.
async function danhSachYeuCauHuy(phanTrang) {
  await chotPhienDenHan();

  return khoDuLieu.danhSachYeuCauHuy(phanTrang);
}

// Chốt các phiên đã đến giờ bắt đầu/kết thúc ngay khi có người xem, không chờ tác vụ định kỳ.
// Lỗi của từng phiên (ví dụ người thắng thiếu địa chỉ) không làm hỏng yêu cầu đọc; tác vụ sẽ thử lại.
async function chotPhienDenHan(gioiHan = 20) {
  for (const { id } of (await khoDuLieu.denHan()).slice(0, gioiHan)) {
    try {
      await xuLyDenHan(id);
    } catch {
      // Bỏ qua để trang vẫn hiển thị; trạng thái sẽ được tác vụ định kỳ xử lý lại.
    }
  }
}

async function chiTiet(id) {
  const phienId = kiemTra.id(id);
  const phien = batBuocTonTai(await khoDuLieu.layTheoId(phienId));

  if (['DA_LEN_LICH', 'HOAT_DONG'].includes(phien.trang_thai)) {
    const hienTai = await coSoDuLieu.thoiGianHienTai();
    const denMoc =
      thoiGian.daHetHan(phien.thoi_gian_ket_thuc, hienTai) ||
      (phien.trang_thai === 'DA_LEN_LICH' && thoiGian.daHetHan(phien.thoi_gian_bat_dau, hienTai));

    if (denMoc) {
      try {
        return await xuLyDenHan(phienId);
      } catch {
        // Giữ trạng thái hiện có nếu chưa chốt được; tác vụ định kỳ sẽ xử lý lại.
      }
    }
  }

  return phienCongKhai(phien);
}

async function chiTietCuaToi(nguoiDung: NguoiDungDangNhap, id) {
  // Chốt phiên nếu đã đến hạn trước khi đọc, để người bán thấy đúng kết quả.
  await chiTiet(id);

  const phien = batBuocTonTai(await khoDuLieu.layTheoId(kiemTra.id(id)));

  baoDam(cungId(phien.nguoi_ban_id, nguoiDung.id), 403, 'Phiên không thuộc tài khoản');

  const yeuCau = await khoDuLieu.yeuCauHuyMoiNhat(phien.id);
  const hienTai = await coSoDuLieu.thoiGianHienTai();
  const daHetHan =
    !['DA_LEN_LICH', 'HOAT_DONG'].includes(phien.trang_thai) ||
    thoiGian.daHetHan(phien.thoi_gian_ket_thuc, hienTai);
  const dangCho = yeuCau && ['CHO_XU_LY', 'DANG_XU_LY'].includes(yeuCau.trang_thai);
  const lyDo = daHetHan
    ? 'Phiên đã kết thúc hoặc hết thời gian gửi yêu cầu hủy.'
    : dangCho
      ? 'Yêu cầu hủy đang chờ Admin xử lý. Phiên vẫn tiếp tục cho đến khi được duyệt hủy.'
      : null;

  return {
    ...phienCongKhai(phien),
    yeu_cau_huy_moi_nhat: yeuCau,
    co_the_yeu_cau_huy: !lyDo,
    ly_do_khong_the_huy: lyDo,
    ket_qua_sau_phien: await ketQuaSauPhien(phien),
  };
}

async function lichSu(id, truyVan) {
  batBuocTonTai(await khoDuLieu.layTheoId(kiemTra.id(id)));

  return khoDuLieu.lichSu(id, kiemTra.phanTrang(truyVan));
}

async function theoDoi(nguoiDung: NguoiDungDangNhap, id, bat) {
  batBuocTonTai(await khoDuLieu.layTheoId(kiemTra.id(id)));

  return bat
    ? khoDuLieu.theoDoi(nguoiDung.id, id).then(() => ({ dang_theo_doi: true }))
    : khoDuLieu.boTheoDoi(nguoiDung.id, id).then(() => ({ dang_theo_doi: false }));
}

async function trangThaiTheoDoi(nguoiDung: NguoiDungDangNhap, id) {
  batBuocTonTai(await khoDuLieu.layTheoId(kiemTra.id(id)));

  const thamGia = await khoDuLieu.trangThaiTheoDoi(nguoiDung.id, id);

  return { dang_theo_doi: Boolean(thamGia?.dang_theo_doi) };
}

// Mức tối đa chỉ trả cho chính người đặt, để họ biết cần nâng lên trên mức nào.
// Dùng tên trường riêng: lớp bảo vệ đầu ra vẫn chặn khóa gia_toi_da ở mọi phản hồi khác.
async function mucToiDaCuaToi(nguoiDung: NguoiDungDangNhap, id) {
  batBuocTonTai(await khoDuLieu.layTheoId(kiemTra.id(id)));

  const muc = await khoDuLieu.mucToiDaCuaToi(nguoiDung.id, id);

  return {
    muc_toi_da_cua_toi: muc?.gia_toi_da ?? null,
    thoi_gian_dat: muc?.thoi_gian_dat_gia_toi_da ?? null,
  };
}

async function nhacPhienSapKetThuc(id) {
  return coSoDuLieu.giaoDich(async () => {
    const banGhi = await khoDuLieu.layTheoId(id, true);
    const thoiGianHienTai = await coSoDuLieu.thoiGianHienTai();

    if (
      !banGhi ||
      banGhi.trang_thai !== 'HOAT_DONG' ||
      thoiGian.daHetHan(banGhi.thoi_gian_ket_thuc, thoiGianHienTai) ||
      thoiGian.doiThanhNgay(banGhi.thoi_gian_ket_thuc).getTime() -
        thoiGian.doiThanhNgay(thoiGianHienTai).getTime() >
        600000
    ) {
      return;
    }

    const nhungNguoiNhan = new Set([
      ...(await khoDuLieu.nguoiTheoDoi(id)).map((x) => String(x.nguoi_dung_id)),
      ...(await khoDuLieu.nguoiThamGia(id)).map((x) => String(x.nguoi_tra_gia_id)),
    ]);

    for (const nguoiDungId of nhungNguoiNhan) {
      await thongBaoMotLan(
        nguoiDungId,
        'PHIEN_SAP_KET_THUC',
        'Phiên sắp kết thúc',
        'Phiên bạn quan tâm sẽ kết thúc trong khoảng 10 phút.',
        `/auctions/${id}`,
      );
    }
  });
}

export {
  tao,
  datGia,
  muaNgay,
  xuLyDenHan,
  guiYeuCauHuy,
  duyetHuyPhien,
  danhSach,
  chiTiet,
  chiTietCuaToi,
  lichSu,
  theoDoi,
  trangThaiTheoDoi,
  mucToiDaCuaToi,
  danhSachYeuCauHuy,
  nhacPhienSapKetThuc,
  kiemTraNguoiMua,
};
