// Gọi thử model AI thật đang cấu hình trong backend/.env. Không đọc/ghi CSDL, không in khóa.
// Dùng: npm --prefix backend run thu:ai -- "đường dẫn ảnh 1" "đường dẫn ảnh 2"
require('../dist/config/moi-truong');
const fs = require('node:fs/promises');
const { existsSync } = require('node:fs');
const { z } = require('zod');
const { aiSanSang, taoNoiDung, tenNhaCungCapAI } = require('../dist/services/ai');
const { cheChu, voiBoDocChu } = require('../dist/services/doc-chu-anh');

const schema = z.strictObject({
  tieu_de: z.string().max(200).nullable(),
  mo_ta: z.string().max(600).nullable(),
  mau_sac: z.string().max(60).nullable(),
  can_bo_sung: z.array(z.string().max(200)).max(5),
});

async function chay() {
  if (!aiSanSang()) {
    console.error(
      'AI chưa sẵn sàng. Trong backend/.env cần AI_ENABLED=true, AI_PROVIDER=nvidia và NVIDIA_API_KEY.',
    );
    process.exitCode = 1;

    return;
  }

  // npm trên Windows chèn dấu ^ vào đường dẫn có khoảng trắng; bỏ đi khi tệp ghi nguyên không tồn tại.
  const tep = process.argv
    .slice(2, 7)
    .map((duongDan) => (existsSync(duongDan) ? duongDan : duongDan.replaceAll('^', '')));
  const thieu = tep.filter((duongDan) => !existsSync(duongDan));

  if (thieu.length) {
    console.error('Không tìm thấy tệp ảnh:', thieu.join(', '));
    process.exitCode = 1;

    return;
  }

  const anh = tep.length
    ? await voiBoDocChu(async (worker) => {
        const ds = [];

        for (const duongDan of tep) {
          ds.push(await cheChu(await fs.readFile(duongDan), worker));
        }

        return ds;
      })
    : [];
  const batDau = Date.now();
  const ketQua = await taoNoiDung(
    schema,
    {
      nhiem_vu: 'Gợi ý tiêu đề và mô tả tin đăng bằng tiếng Việt. Không chắc thì để null.',
      ghi_chu: anh.length ? '' : 'Bình gốm men lam, cao khoảng 30 cm, miệng bình có vết sứt nhỏ.',
    },
    'thu_ai',
    anh,
  );

  console.log(`${tenNhaCungCapAI()} · ${anh.length} ảnh · ${Date.now() - batDau} ms`);
  if (ketQua) {
    console.log(JSON.stringify(ketQua, null, 2));
  } else {
    console.error('Không có kết quả hợp lệ; xem dòng AI_FAILED ở trên (http 401/403: sai khóa).');
    process.exitCode = 1;
  }
}

chay().catch((loi) => {
  console.error('Không thử được:', loi.code || loi.message);
  process.exitCode = 1;
});
