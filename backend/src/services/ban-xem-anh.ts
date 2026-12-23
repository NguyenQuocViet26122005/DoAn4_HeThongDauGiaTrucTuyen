import { randomUUID } from 'node:crypto';
import { baoDam } from '../utils/loi';

// Ảnh đã che chữ chờ người dùng xem lại. Chỉ ảnh đã xem mới được gửi AI.
// phamVi gắn bản xem với đúng việc (đăng bán, hoặc rà soát một sản phẩm) để mã không dùng chéo.
const THOI_HAN = 10 * 60000;
const SO_BAN_TOI_DA = 30;
// Bản mới đẩy bản cũ nhất của chính người đó ra, nên một người không chiếm hết chỗ của người khác.
const SO_BAN_MOI_NGUOI = 2;
const cacBan = new Map<
  string,
  { nguoiDung: string; phamVi: string; hetHan: number; anh: string[] }
>();

// Map giữ thứ tự thêm vào, nên phần tử đầu là bản cũ nhất.
const banCua = (nguoiDungId) =>
  [...cacBan].filter(([, ban]) => ban.nguoiDung === String(nguoiDungId)).map(([ma]) => ma);

export function baoDamConChoXem(nguoiDungId) {
  for (const [ma, ban] of cacBan) {
    if (ban.hetHan < Date.now()) {
      cacBan.delete(ma);
    }
  }

  baoDam(
    cacBan.size < SO_BAN_TOI_DA || banCua(nguoiDungId).length >= SO_BAN_MOI_NGUOI,
    429,
    'Có nhiều bản xem trước đang chờ; vui lòng thử lại sau',
  );
}

export function luuBanXem(nguoiDungId, phamVi: string, anh: string[]) {
  const cacBanCu = banCua(nguoiDungId);

  while (cacBanCu.length >= SO_BAN_MOI_NGUOI) {
    cacBan.delete(cacBanCu.shift());
  }

  const ma = randomUUID();

  cacBan.set(ma, {
    nguoiDung: String(nguoiDungId),
    phamVi,
    hetHan: Date.now() + THOI_HAN,
    anh,
  });

  return ma;
}

export function layAnhDaXem(ma: string, nguoiDungId, phamVi: string) {
  const ban = cacBan.get(ma);

  baoDam(
    ban &&
      ban.nguoiDung === String(nguoiDungId) &&
      ban.phamVi === phamVi &&
      ban.hetHan > Date.now(),
    404,
    'Bản xem trước đã hết hạn hoặc không thuộc bạn',
  );

  return ban.anh;
}

// Bỏ bản xem đã dùng xong hoặc người dùng không muốn gửi. Mã lạ hoặc của người khác thì bỏ qua.
export function boBanXem(ma: string, nguoiDungId) {
  if (cacBan.get(ma)?.nguoiDung === String(nguoiDungId)) {
    cacBan.delete(ma);
  }

  return { da_bo: true };
}
