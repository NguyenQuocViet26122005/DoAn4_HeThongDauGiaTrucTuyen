import khoBanGhi = require('../repositories/ban-ghi');
import khoDuLieu = require('../repositories/he-thong');
import cacSuKien = require('../sockets/su-kien');
import { kiemTraDuLieuCongKhai } from '../utils/du-lieu-cong-khai';

async function ghiNhatKy(nguoiThucHienId, hanhDong, doiTuong, doiTuongId, duLieu = null) {
  kiemTraDuLieuCongKhai(duLieu);

  return khoBanGhi.them('nhat_ky_hoat_dong', {
    nguoi_thuc_hien_id: nguoiThucHienId || null,
    hanh_dong: hanhDong,
    loai_doi_tuong: doiTuong,
    doi_tuong_id: doiTuongId || null,
    du_lieu_moi: duLieu == null ? null : JSON.stringify(duLieu),
  });
}

async function taoThongBao(nguoiDungId, loai, tieuDe, noiDung, lienKet = null) {
  const duLieu = {
    nguoi_dung_id: nguoiDungId,
    loai: loai,
    tieu_de: tieuDe,
    noi_dung: noiDung,
    duong_dan_lien_ket: lienKet,
  };

  const id = await khoBanGhi.them('thong_bao', duLieu);

  cacSuKien.phatSuKien(`user:${nguoiDungId}`, 'notification:new', {
    id,
    ...duLieu,
    da_doc: 0,
  });

  return id;
}

async function thongBaoMotLan(nguoiDungId, loai, tieuDe, noiDung, lienKet) {
  if (await khoDuLieu.thongBaoDaCo(nguoiDungId, loai, lienKet)) {
    return;
  }

  return taoThongBao(nguoiDungId, loai, tieuDe, noiDung, lienKet);
}

async function thongBaoQuanTri(loai, tieuDe, noiDung, lienKet) {
  for (const quanTri of await khoDuLieu.cacQuanTri()) {
    await thongBaoMotLan(quanTri.id, loai, tieuDe, noiDung, lienKet);
  }
}

// Báo việc mới cho mọi Admin mỗi lần sự kiện xảy ra (gửi duyệt lại vẫn phải báo lại),
// khác thongBaoQuanTri chỉ báo một lần cho cùng loại và cùng đối tượng.
async function baoViecQuanTri(loai, tieuDe, noiDung, lienKet) {
  for (const quanTri of await khoDuLieu.cacQuanTri()) {
    await taoThongBao(quanTri.id, loai, tieuDe, noiDung, lienKet);
  }
}

export { ghiNhatKy, taoThongBao, thongBaoMotLan, thongBaoQuanTri, baoViecQuanTri };
