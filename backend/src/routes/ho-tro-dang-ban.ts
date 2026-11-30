import { Router } from 'express';
import multer = require('multer');
import { yeuCauDangNhap, nguoiBan, quanTri } from '../middlewares/xac-thuc';
import gioiHan = require('../middlewares/gioi-han-yeu-cau');
import xuLyHTTP = require('../controllers/xu-ly-http');
import { id } from '../validations/du-lieu-dau-vao';
import { raSoat } from '../services/kiem-duyet-tin';
import { thamKhaoGia } from '../services/tham-khao-gia';
import { chuanBiAnh, ghiPhanHoiGoiY, goiYTuAnh } from '../services/dang-ban-tu-anh';
import { aiSanSang } from '../services/ai';
import { luotAIHomNay } from '../services/luot-ai';
import { thongKeAI } from '../services/thong-ke-ai';

const boDinhTuyen = Router();
boDinhTuyen.use('/listing-support', yeuCauDangNhap(), gioiHan({ limit: 12, windowMs: 60000 }));
boDinhTuyen.get(
  '/listing-support/status',
  xuLyHTTP(async () => ({
    ai_san_sang: aiSanSang(),
    con_luot_hom_nay: aiSanSang() ? (await luotAIHomNay()).con_luot : false,
  })),
);
boDinhTuyen.get('/listing-support/stats', quanTri, xuLyHTTP(thongKeAI));
boDinhTuyen.post(
  '/listing-support/products/:id/review',
  xuLyHTTP((r) => raSoat(r.user, id(r.params.id), r.body)),
);
boDinhTuyen.get(
  '/listing-support/products/:id/prices',
  nguoiBan,
  xuLyHTTP((r) => thamKhaoGia(r.user, id(r.params.id))),
);
boDinhTuyen.post(
  '/listing-support/products/:id/suggestion-feedback',
  nguoiBan,
  xuLyHTTP((r) => ghiPhanHoiGoiY(r.user, id(r.params.id), r.body)),
);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 5,
    fields: 0,
    parts: 6,
  },
});
boDinhTuyen.post(
  '/listing-support/photos/prepare',
  nguoiBan,
  upload.array('photos', 5),
  xuLyHTTP((r) => chuanBiAnh(r.user, r.files as Express.Multer.File[])),
);
boDinhTuyen.post(
  '/listing-support/photos/suggest',
  nguoiBan,
  xuLyHTTP((r) => goiYTuAnh(r.user, r.body)),
);
export = boDinhTuyen;
