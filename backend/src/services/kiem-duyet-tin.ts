import type { NguoiDungDangNhap } from '../types/nghiep-vu';
import { baoDam, batBuocTonTai, cungId } from '../utils/loi';
import { docSchema } from '../validations/du-lieu-dau-vao';
import kho = require('../repositories/ban-ghi');
import sanPham = require('../repositories/danh-muc-san-pham');
import hoTro = require('../repositories/ho-tro-dang-ban');
import fs = require('node:fs/promises');
import { anhGiongNhau, docDauVan, tepAnhCucBo } from './dau-van-anh';
import { z } from 'zod';
import { aiSanSang } from './ai';
import { cheChu, voiBoDocChu } from './doc-chu-anh';
import { goiAICoGioiHan, luotAIHomNay, THONG_BAO_HET_LUOT } from './luot-ai';
import { baoDamConChoXem, boBanXem, layAnhDaXem, luuBanXem } from './ban-xem-anh';
import { ghiNhatKy } from './nhat-ky-thong-bao';

export function khongDau(s: string) {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

const CHU_SO = {
  khong: '0',
  o: '0',
  mot: '1',
  hai: '2',
  ba: '3',
  bon: '4',
  tu: '4',
  nam: '5',
  lam: '5',
  sau: '6',
  bay: '7',
  tam: '8',
  chin: '9',
};
const DAY_SO_TRON_CHU = new RegExp(
  `(?:(?:${Object.keys(CHU_SO).join('|')}|\\d)[\\s,._\\-/()]*){10,}`,
  'g',
);

// Số di động viết xen kẽ chữ và chữ số, ví dụ "không 9 một 2 ba 4 năm 6 bảy 8" hoặc "09 một 2345678".
function coSoTronChu(text: string) {
  return (text.match(DAY_SO_TRON_CHU) ?? []).some((day) => {
    // Mỗi phần là đúng một chữ số; nhom cho biết các chữ số viết liền nhau.
    const cacPhan = (day.match(/[a-z]+|\d+/g) ?? []).flatMap((tu, nhom) =>
      tu in CHU_SO
        ? [
            {
              so: CHU_SO[tu],
              laChu: true,
              dauNhom: true,
              nhom,
            },
          ]
        : [...tu].map((so, i) => ({
            so,
            laChu: false,
            dauNhom: i === 0,
            nhom,
          })),
    );

    return cacPhan.some((phan, dau) => {
      // Số điện thoại bắt đầu ở đầu một nhóm; số 0 nằm trong "20 30 40" thì không phải.
      if (!phan.dauNhom) {
        return false;
      }

      const khop = /^(?:0|84)[35789]\d{8}/.exec(
        cacPhan
          .slice(dau, dau + 11)
          .map((p) => p.so)
          .join(''),
      );

      if (!khop) {
        return false;
      }

      const cacPhanKhop = cacPhan.slice(dau, dau + khop[0].length);

      // Chỉ có "không" đứng đầu thì dễ là câu thường ("không 36 37 38 39 40"),
      // nên chỉ tính khi phần sau chia thành ít nhóm như cách viết số điện thoại.
      return (
        cacPhanKhop.slice(1).some((p) => p.laChu) ||
        (phan.laChu && new Set(cacPhanKhop.slice(1).map((p) => p.nhom)).size <= 3)
      );
    });
  });
}

// Email che dấu @ hoặc dấu chấm: "ten [at] gmail [dot] com", "ten a còng gmail chấm com".
// Dấu @, [at] hoặc "a còng" có dấu đã đủ rõ nên nhận mọi đuôi tên miền. Chữ "at", "a cong" không dấu
// trùng với từ thường ("ồ ạt", "a công") nên chỉ nhận khi kết thúc bằng đuôi tên miền phổ biến.
const EMAIL_CHE_RO =
  /[\w.+-]\s*(?:@|[[({]\s*(?:at|a\s*c[òo]ng)\s*[\])}]|\ba\s*còng(?!\p{L}))\s*(?:[\w-]+\s*(?:\.|[[({]\s*(?:dot|ch[ấa]m)\s*[\])}]|\b(?:dot|ch[ấa]m)\b)\s*){1,4}[a-z]{2,}/u;
const EMAIL_CHE_KHONG_DAU =
  /[\w.+-]\s*\b(?:at|a\s*cong)\b\s*(?:[\w-]+\s*(?:\.|\b(?:dot|cham)\b)\s*){1,4}(?:com|vn|net|org|me|io|edu|gov|info|dev|app|biz|co|xyz|shop|store|online|site|asia)\b/;

function coEmailCheDau(goc: string, text: string) {
  return EMAIL_CHE_RO.test(goc.toLowerCase().normalize('NFC')) || EMAIL_CHE_KHONG_DAU.test(text);
}

export function canhBaoVanBan(tieuDe: string, moTa: string) {
  const text = khongDau(`${tieuDe}\n${moTa}`);
  const ds: { ma: string; noi_dung: string }[] = [];

  if (
    /(?<!\d)(?:\+?84|0)(?:[\s().-]*\d){8,10}(?!\d)/.test(text) ||
    /\bzalo\b|\blien\s*he\b/.test(text) ||
    coSoTronChu(text)
  ) {
    ds.push({
      ma: 'LIEN_HE',
      noi_dung: 'Có dấu hiệu số điện thoại hoặc liên hệ ngoài sàn. Hãy bỏ thông tin liên hệ.',
    });
  }
  if (/[\w.+-]\s*@\s*[\w.-]+\.[a-z]{2,}/.test(text) || coEmailCheDau(`${tieuDe}\n${moTa}`, text)) {
    ds.push({
      ma: 'EMAIL',
      noi_dung: 'Có địa chỉ email trong tin đăng. Hãy bỏ email khỏi nội dung công khai.',
    });
  }
  if (/(?:https?:\/\/|www\.)\S+|[a-z0-9]\.(?:com|vn|net|org|me|io)(?:\/|\b)/.test(text)) {
    ds.push({
      ma: 'LIEN_KET',
      noi_dung: 'Có liên kết ngoài trong tin đăng. Kiểm tra và bỏ đường dẫn giao dịch ngoài sàn.',
    });
  }
  if (
    /(?:100\s*%\s*(?:hang\s*)?(?:that|chinh hang|auth)|(?:hang that|chinh hang|authentic|auth|zin)\s*100\s*%|cam ket tuyet doi)/.test(
      text,
    )
  ) {
    ds.push({
      ma: 'CAM_KET',
      noi_dung:
        'Có cam kết tính xác thực tuyệt đối. Mô tả chứng cứ hiện có; kết quả kiểm định do đơn vị kiểm định xác nhận.',
    });
  }

  return ds;
}

export async function hoSoDuocXem(user: NguoiDungDangNhap, id: string) {
  const p = batBuocTonTai(await kho.layTheoId('san_pham', id));

  baoDam(
    user.vai_tro === 'QUAN_TRI' || cungId(user.id, p.nguoi_ban_id),
    403,
    'Không có quyền rà soát hồ sơ này',
  );

  return p;
}

export async function canhBaoCoBan(p) {
  const canhBao = canhBaoVanBan(p.tieu_de, p.mo_ta);
  const anh = await sanPham.danhSachAnh(p.id);
  const dauVan = (await Promise.all(anh.map((a) => docDauVan(a.duong_dan_anh)))).filter(Boolean);
  let khongDocDuoc = anh.length - dauVan.length;
  let trung = false;

  if (dauVan.length) {
    for (const a of await hoTro.anhNguoiBanKhac(p.nguoi_ban_id)) {
      const dv = await docDauVan(a.duong_dan_tep);

      if (!dv) {
        khongDocDuoc++;
      } else if (dauVan.some((x) => anhGiongNhau(x, dv))) {
        trung = true;
        break;
      }
    }
  }
  if (trung) {
    canhBao.push({
      ma: 'ANH_TRUNG',
      noi_dung:
        'Có ảnh trùng hoặc gần giống ảnh của người bán khác. Cần xác minh nguồn ảnh; đây không phải kết luận gian lận.',
    });
  }

  return { canh_bao: canhBao, anh_chua_doi_chieu: khongDocDuoc };
}

function coDiaChi(s: string) {
  const text = s.normalize('NFC').toLowerCase();
  const bien = '(?<![\\p{L}\\p{N}])';
  const nhanDiaChi = new RegExp(
    `${bien}(?:địa chỉ|dia chi|đ/c|d/c|số nhà|so nha)\\s*(?::\\s*[\\p{L}\\p{N}]|\\d)`,
    'u',
  );
  const donVi = new RegExp(
    `${bien}(phường|quận|huyện|thôn|ngõ|hẻm|xã|tỉnh|thành phố)\\s+([\\p{L}\\p{N}]+)`,
    'gu',
  );
  const duong = new RegExp(`${bien}(?:đường|duong)\\s+([\\p{L}\\p{N}]+)`, 'gu');
  const tuSanPhamCoDau =
    'kính may chỉ sọc khâu viền nét vân cong thẳng kẻ gân truyền mòn chéo cắt ray ống rãnh'.split(
      ' ',
    );
  // Người gõ có dấu thì so có dấu ("Cống" khác "cong", "Chi" khác "chỉ"); gõ không dấu mới so không dấu.
  const tuSanPham = new Set(
    text === khongDau(text) ? tuSanPhamCoDau.map(khongDau) : tuSanPhamCoDau,
  );
  // Các đơn vị viết không dấu cần số hoặc ngữ cảnh giao nhận; không dò từ rời.
  const khongDauCoSo = new RegExp(
    `${bien}(?:phuong|quan|huyen|thon|ngo|hem|xa|tinh|thanh pho)\\s+\\d`,
    'u',
  );
  const giaoNhan = new RegExp(
    `${bien}(?:giao(?: hàng| hang)?|nhận(?: hàng| hang)?|nhan(?: hang)?|ở|o|tại|tai)\\s+(?:tại\\s+|tai\\s+)?(?:số\\s+|so\\s+)?\\d{1,4}[a-z]?(?:[/.-]\\d+)?\\s+[\\p{L}]+`,
    'u',
  );
  const donViCoDiaDanh = [...text.matchAll(donVi)].some(
    ([, donVi, tuSau]) =>
      !(donVi === 'tỉnh' && tuSau === 'táo') && !(donVi === 'xã' && tuSau === 'hội'),
  );
  const duongCoDiaDanh = [...text.matchAll(duong)].some(
    ([, tuSau]) => !tuSanPham.has(text === khongDau(text) ? khongDau(tuSau) : tuSau),
  );

  return (
    nhanDiaChi.test(text) ||
    donViCoDiaDanh ||
    duongCoDiaDanh ||
    khongDauCoSo.test(text) ||
    giaoNhan.test(text)
  );
}

// Xét từng giá trị, tránh ghép hai trường JSON thành một chuỗi liên hệ giả.
function cacDoanVanBan(s: string): string[] {
  try {
    const doc = (v: unknown): string[] => {
      if (typeof v === 'string') {
        return [v];
      }
      if (Array.isArray(v)) {
        return v.flatMap(doc);
      }
      if (v && typeof v === 'object') {
        return Object.values(v).flatMap(doc);
      }

      return [];
    };
    const duLieu = JSON.parse(s);

    return duLieu && typeof duLieu === 'object' ? doc(duLieu) : [s];
  } catch {
    return [s];
  }
}

export function coLienHe(s: string) {
  return cacDoanVanBan(s).some((doan) => {
    const text = khongDau(doan);

    return (
      canhBaoVanBan('', doan).some((x) => ['LIEN_HE', 'EMAIL', 'LIEN_KET'].includes(x.ma)) ||
      /\b(?:khong|mot|hai|ba|bon|nam|sau|bay|tam|chin)(?:[\s,.-]+(?:khong|mot|hai|ba|bon|nam|sau|bay|tam|chin)){5,}\b/.test(
        text,
      )
    );
  });
}

// Đầu vào gửi AI phải loại cả liên hệ lẫn địa chỉ; đầu ra gợi ý chỉ dò liên hệ.
export function coDuLieuRiengTu(s: string) {
  return coLienHe(s) || cacDoanVanBan(s).some(coDiaChi);
}

// Giải thích từng mã ngay trong yêu cầu: chỉ đưa tên mã thì model báo nhầm cả tin bình thường.
const MA_CHU = ['SO_LIEN_HE_VIET_LACH', 'MAU_THUAN_THUOC_TINH', 'SAI_DANH_MUC'] as const;
const MA_ANH = ['ANH_KHONG_KHOP_DANH_MUC', 'ANH_KHONG_KHOP_MO_TA'] as const;
const LUAT_CHU = `Rà soát tin đăng bán. Đa số tin là bình thường: khi đó trả canh_bao là mảng rỗng. Chỉ thêm một mã khi chỉ ra được đúng chi tiết trong du_lieu chứng minh mã đó; không chắc thì bỏ qua. Một tin có thể có nhiều mã. Xét từng mã độc lập: có mã này không làm tăng khả năng có mã khác.
SO_LIEN_HE_VIET_LACH: nội dung tìm cách đưa số điện thoại, tài khoản hoặc ứng dụng nhắn tin để giao dịch ngoài sàn, kể cả số viết bằng chữ hay tách rời. Phải có câu chỉ cách liên lạc; mô tả món hàng, chất liệu, kích thước hoặc sai danh mục, sai thuộc tính không phải là liên hệ.
MAU_THUAN_THUOC_TINH: tiêu đề hoặc mô tả nói trái hẳn với một giá trị trong thuoc_tinh (ví dụ mô tả ghi bạc, thuộc tính ghi vàng). thuoc_tinh rỗng, thiếu thông tin hoặc mô tả ngắn không phải mâu thuẫn.
SAI_DANH_MUC: món hàng rõ ràng thuộc loại khác hẳn danh_muc. Tên danh mục rộng hoặc hàng cũ, cổ vẫn là đúng.`;
// Khi tin đã có hai lỗi khác, model hay thêm luôn mã liên hệ. Bắt trích câu để máy chủ đối chiếu được.
const LUAT_TRICH = `
cau_lien_he: chép nguyên văn câu trong tieu_de hoặc mo_ta chỉ cách liên lạc ngoài sàn; không có câu như vậy thì null và không thêm SO_LIEN_HE_VIET_LACH.`;
const LUAT_ANH = `
ANH_KHONG_KHOP_DANH_MUC: ảnh rõ ràng là món thuộc loại khác danh_muc.
ANH_KHONG_KHOP_MO_TA: ảnh rõ ràng trái mô tả hoặc thuộc tính về màu, chất liệu, loại.
Ảnh có mảng xám do hệ thống che chữ; bỏ qua mảng đó.`;
const LUAT_CHUNG = `
Không đánh giá thật/giả, chất lượng ảnh hay giá trị. Không kết luận gian lận.`;

// Không gửi ảnh thì khuôn không có mã về ảnh, để AI không thể nhận xét ảnh không tồn tại.
export function yeuCauRaSoat(soAnh: number) {
  const cacMa: readonly string[] = soAnh ? [...MA_CHU, ...MA_ANH] : MA_CHU;

  return {
    khuon: z.strictObject({
      cau_lien_he: z.string().max(500).nullable(),
      canh_bao: z.array(z.enum(cacMa)).max(cacMa.length),
    }),
    nhiem_vu: LUAT_CHU + (soAnh ? LUAT_ANH : '') + LUAT_CHUNG + LUAT_TRICH,
  };
}

const chiConChu = (s: string) =>
  khongDau(s)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

// Bỏ mã trùng; chỉ giữ mã liên hệ khi câu AI trích có thật trong tin.
export function locMaAI(
  ai: { cau_lien_he?: string | null; canh_bao: string[] },
  tin: { tieu_de: string; mo_ta: string | null },
) {
  const cau = chiConChu(ai.cau_lien_he ?? '');
  const coCau = cau !== '' && chiConChu(`${tin.tieu_de} ${tin.mo_ta ?? ''}`).includes(cau);

  return [...new Set(ai.canh_bao)].filter((ma) => ma !== 'SO_LIEN_HE_VIET_LACH' || coCau);
}

const nhanAI = {
  SO_LIEN_HE_VIET_LACH: 'Có dấu hiệu liên hệ được viết lách. Admin cần đọc và kiểm tra lại.',
  MAU_THUAN_THUOC_TINH: 'Mô tả có thể mâu thuẫn thuộc tính. Đối chiếu lại trước khi duyệt.',
  SAI_DANH_MUC: 'Sản phẩm có thể sai danh mục. Đối chiếu đặc điểm sản phẩm với danh mục đã chọn.',
  ANH_KHONG_KHOP_DANH_MUC:
    'Ảnh có thể cho thấy món thuộc danh mục khác. Đối chiếu ảnh với danh mục đã chọn.',
  ANH_KHONG_KHOP_MO_TA:
    'Ảnh có thể khác mô tả hoặc thuộc tính (màu, chất liệu, loại). Đối chiếu ảnh với nội dung tin.',
};
const SO_ANH_TOI_DA = 3;

const phamViRaSoat = (sanPhamId: string) => `ra_soat:${sanPhamId}`;

// Che chữ ảnh của tin rồi trả về để người dùng xem lại; bước này chưa gửi gì cho AI.
export async function chuanBiAnhRaSoat(user: NguoiDungDangNhap, id: string) {
  await hoSoDuocXem(user, id);

  baoDam(aiSanSang(), 503, 'Chưa cấu hình AI; kiểm tra cơ bản vẫn sử dụng được');

  const cacTep = (await sanPham.danhSachAnh(id))
    .map((a) => tepAnhCucBo(a.duong_dan_anh))
    .filter(Boolean)
    .slice(0, SO_ANH_TOI_DA);

  baoDam(cacTep.length, 400, 'Tin chưa có ảnh trên máy chủ để AI xem; hãy rà soát phần chữ');
  baoDam((await luotAIHomNay()).con_luot, 429, THONG_BAO_HET_LUOT);
  baoDamConChoXem(user.id);

  const anh = await voiBoDocChu(async (worker) => {
    const ketQua: string[] = [];

    for (const tep of cacTep) {
      try {
        ketQua.push(await cheChu(await fs.readFile(tep), worker));
      } catch {
        // Bỏ ảnh không đọc được hoặc không che được chữ; không gửi ảnh chưa che.
      }
    }

    return ketQua;
  });

  baoDam(anh.length, 422, 'Không xử lý được ảnh nào của tin; hãy rà soát phần chữ');

  return {
    ma: luuBanXem(user.id, phamViRaSoat(id), anh),
    anh,
    thong_bao:
      (anh.length < cacTep.length ? 'Một số ảnh không xử lý được nên AI sẽ không xem. ' : '') +
      'Xem từng ảnh đã che chữ. Máy có thể bỏ sót chữ: nếu còn số điện thoại, email hoặc địa chỉ thì không gửi, chỉ rà soát phần chữ.',
  };
}

export async function raSoat(user: NguoiDungDangNhap, id: string, body: unknown) {
  const { dung_ai, ma_anh } = docSchema(
    z.strictObject({
      dung_ai: z.boolean().default(false),
      // Mã bản xem trước mà người dùng đã đồng ý gửi; không có thì AI chỉ rà soát phần chữ.
      ma_anh: z.string().uuid().optional(),
    }),
    body,
  );
  const p = await hoSoDuocXem(user, id);
  const coBan = await canhBaoCoBan(p);
  const dm = batBuocTonTai(await kho.layTheoId('danh_muc', p.danh_muc_id));
  const thuocTinh = (await sanPham.cacGiaTri(id)).map((t) => ({
    ten: t.ten_thuoc_tinh,
    gia_tri: t.gia_tri,
  }));
  const input = {
    tieu_de: p.tieu_de,
    mo_ta: p.mo_ta,
    danh_muc: dm.ten,
    thuoc_tinh: thuocTinh,
  };
  const riengTu = coDuLieuRiengTu(JSON.stringify(input));
  const ketQua = {
    ...coBan,
    canh_bao_ai: [] as { ma: string; noi_dung: string }[],
    anh_ai_da_xem: 0,
    ai_san_sang: aiSanSang(),
    thong_bao: null as string | null,
  };

  if (!dung_ai) {
    return ketQua;
  }
  if (riengTu) {
    ketQua.thong_bao =
      'Nội dung có thể chứa thông tin riêng tư hoặc liên hệ. Bỏ thông tin này trước khi yêu cầu AI.';

    return ketQua;
  }
  if (!aiSanSang()) {
    ketQua.thong_bao = 'Chưa nhận được đánh giá AI. Cảnh báo cơ bản vẫn sử dụng được.';

    return ketQua;
  }

  const anh = ma_anh ? layAnhDaXem(ma_anh, user.id, phamViRaSoat(id)) : [];
  const yeuCau = yeuCauRaSoat(anh.length);
  const { ket_qua: ai, het_luot: hetLuot } = await goiAICoGioiHan(
    yeuCau.khuon,
    {
      nhiem_vu: yeuCau.nhiem_vu,
      so_anh: anh.length,
      du_lieu: input,
    },
    'kiem_duyet',
    anh,
  );

  if (!ai) {
    ketQua.thong_bao = hetLuot
      ? THONG_BAO_HET_LUOT
      : 'Chưa nhận được đánh giá AI. Cảnh báo cơ bản vẫn sử dụng được.';

    return ketQua;
  }

  const cacMa = locMaAI(ai, input);

  ketQua.canh_bao_ai = cacMa.map((ma) => ({ ma, noi_dung: nhanAI[ma] }));
  ketQua.anh_ai_da_xem = anh.length;
  // AI đã trả lời thì bản xem hết việc; nếu AI lỗi thì giữ lại để thử tiếp mà không phải che chữ lại.
  if (ma_anh) {
    boBanXem(ma_anh, user.id);
  }

  // Lưu mã cảnh báo AI gần nhất để khi Admin duyệt/từ chối có thể đối chiếu độ chính xác.
  await ghiNhatKy(user.id, 'AI_RA_SOAT_TIN', 'san_pham', id, {
    canh_bao_ai: cacMa,
    so_anh: anh.length,
  });

  return ketQua;
}
