import path from 'node:path';
import { expect, test } from '@playwright/test';
import { dangNhap, moPhien } from './ho-tro';

// Cả chuỗi đăng bán → kiểm định → duyệt → tạo phiên, đi bằng nút như người dùng.
test.describe.configure({ mode: 'serial' });

const anh = path.resolve('src/assets/khong-gian-dau-gia.webp');
const ten = 'Bình gốm chạy trọn chuỗi kiểm định';
let sanPham = '';
let hoSo = '';

test('Người bán chọn ảnh trước, một nút vừa lưu vừa gửi duyệt', async ({ page }) => {
  await dangNhap(page, 'seller', '/nguoi-ban/san-pham/moi');
  await page.getByLabel('Tên sản phẩm', { exact: true }).fill(ten);
  await page.getByLabel('Mô tả chi tiết', { exact: true }).fill('Hàng dùng để kiểm thử luồng.');
  await page.getByLabel('Danh mục', { exact: true }).fill('Danh mục kiểm thử giao diện');
  await page.keyboard.press('Enter');

  const gui = page.getByRole('button', { name: 'Lưu và gửi duyệt' });

  await expect(gui).toBeDisabled();
  await page.getByLabel('Chọn ảnh sản phẩm').setInputFiles([anh]);
  await expect(page.getByText('Sẽ tải lên khi bạn lưu')).toBeVisible();
  await expect(page.getByText(/Còn thiếu:/)).toBeVisible();
  await expect(gui).toBeDisabled();

  await page.getByLabel('serial', { exact: true }).fill('SN-01');
  await page.getByLabel('nam', { exact: true }).fill('2024');
  for (const [nhan, giaTri] of [
    ['mau', 'Vàng'],
    ['hop', 'Có'],
  ]) {
    await page.getByLabel(nhan, { exact: true }).click();
    await page.locator('.ant-select-item-option', { hasText: giaTri }).last().click();
  }
  await page.getByLabel('ngay', { exact: true }).click();
  await page.locator('.ant-picker-cell-in-view').first().click();

  await gui.click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Gửi duyệt|Vẫn gửi/ })
    .click();
  await expect(page).toHaveURL(/\/nguoi-ban\/san-pham\/\d+$/);
  await expect(page.getByRole('heading', { name: 'Theo dõi sản phẩm' })).toBeVisible();
  await expect(page.getByText('1/12 ảnh đã lưu')).toBeVisible();
  sanPham = page.url().split('/').at(-1)!;
});

test('Admin được báo có sản phẩm mới, mở hồ sơ kiểm định từ thông báo', async ({ page }) => {
  await dangNhap(page, 'admin', '/tai-khoan/thong-bao');
  await page
    .locator('.the-don', { hasText: 'Có sản phẩm chờ duyệt' })
    .first()
    .getByRole('link')
    .click();
  await expect(page).toHaveURL(new RegExp(`/quan-tri/san-pham/${sanPham}$`));
  await page.getByRole('button', { name: 'Mở hồ sơ kiểm định' }).click();
  await page.getByRole('button', { name: 'Mở hồ sơ', exact: true }).click();
  await expect(page).toHaveURL(/\/quan-tri\/kiem-dinh\/\d+$/);
  hoSo = page.url().split('/').at(-1)!;
  // Hàng chưa gửi thì chưa có nút tiếp nhận.
  await expect(page.getByRole('button', { name: 'Ghi nhận tiếp nhận' })).toHaveCount(0);
});

test('Người bán được dẫn thẳng tới bước khai báo gửi hàng', async ({ page }) => {
  await dangNhap(page, 'seller', `/nguoi-ban/san-pham/${sanPham}`);
  await page.getByRole('link', { name: 'Khai báo gửi hàng' }).click();
  await page.getByRole('button', { name: 'Khai báo gửi hàng' }).click();
  await page.getByLabel('Đơn vị vận chuyển').fill('Giao hàng thử');
  await page.getByLabel('Mã vận đơn đến trung tâm').fill('VD-E2E-1');
  await page.getByRole('button', { name: 'Xác nhận lưu hồ sơ' }).click();
  await expect(page.getByText('VD-E2E-1')).toBeVisible();
});

test('Admin tiếp nhận kèm bắt đầu, ghi kết quả kèm báo cáo rồi duyệt', async ({ page }) => {
  await dangNhap(page, 'admin', `/quan-tri/kiem-dinh/${hoSo}`);
  await page.getByRole('button', { name: 'Ghi nhận tiếp nhận' }).click();
  await page.getByLabel('Tình trạng khi nhận').fill('Nguyên niêm phong');
  await page.getByLabel('Chọn biên bản tiếp nhận').setInputFiles(anh);
  await page.getByRole('button', { name: 'Tiếp nhận và bắt đầu kiểm định' }).click();

  await page.getByRole('button', { name: 'Ghi kết quả kiểm định' }).click();

  const hop = page.getByRole('dialog');

  await hop.getByLabel('Kết quả', { exact: true }).click();
  await page.locator('.ant-select-item-option').first().click();
  await hop.getByLabel('Tên chuyên gia').fill('Chuyên gia thử');
  await hop.getByLabel('Đơn vị kiểm định').fill('Trung tâm thử');
  await hop.getByLabel('Nhận xét của chuyên gia').fill('Đúng mô tả');
  await hop.getByRole('button', { name: 'Xác nhận lưu hồ sơ' }).click();
  await expect(hop.getByText('Hãy chọn báo cáo kiểm định trước khi ghi kết quả.')).toBeVisible();
  await hop.getByLabel('Chọn báo cáo kiểm định').setInputFiles(anh);
  await hop.getByRole('button', { name: 'Xác nhận lưu hồ sơ' }).click();

  await expect(page.getByText('Kiểm định đạt, hàng đang được trung tâm giữ')).toBeVisible();
  await expect(page.locator('.tep-ho-so article')).toHaveCount(2);
  await page.screenshot({ path: 'test-results/kiem-dinh-dat.png', fullPage: true });
  await page.getByRole('button', { name: 'Xem và duyệt sản phẩm' }).click();
  await page.getByRole('button', { name: 'Duyệt sản phẩm' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Duyệt sản phẩm' }).click();
  await expect(page.getByText(/Chỉ xử lý sản phẩm đang chờ duyệt/)).toBeVisible();
});

test('Người bán tạo phiên ngay từ trang sản phẩm đã duyệt', async ({ page }) => {
  await dangNhap(page, 'seller', `/nguoi-ban/san-pham/${sanPham}`);
  await expect(page.getByRole('heading', { name: 'Sẵn sàng đấu giá' })).toBeVisible();
  // Chữ trên nút phải khác màu nền: kiểu liên kết trong khung bên từng làm chữ vàng trên nền vàng.
  const mau = await page
    .getByRole('link', { name: 'Tạo phiên đấu giá' })
    .evaluate((nut) => [getComputedStyle(nut).color, getComputedStyle(nut).backgroundColor]);

  expect(mau[0]).not.toBe(mau[1]);
  await page.screenshot({ path: 'test-results/buoc-tiep-theo.png' });
  await page.getByRole('link', { name: 'Tạo phiên đấu giá' }).click();
  await expect(page).toHaveURL(new RegExp(`san_pham_id=${sanPham}`));
  await expect(page.getByText(ten).first()).toBeVisible();
});

test('Người mua chưa có địa chỉ thêm ngay trong trang phiên và chọn nhanh mức đặt', async ({
  page,
}) => {
  let daThem = false;

  // Giả lập tài khoản chưa có địa chỉ cho đến khi biểu mẫu được lưu.
  await page.route('**/api/users/me/addresses', async (r) => {
    if (r.request().method() === 'POST') {
      daThem = true;
    } else if (!daThem) {
      await r.fulfill({ json: { success: true, data: [] } });

      return;
    }
    await r.continue();
  });
  await dangNhap(page, 'b');
  await moPhien(page, 'Phiên kiểm thử không cọc');

  const phien = page.url();

  await page.getByRole('button', { name: 'Thêm địa chỉ nhận hàng' }).click();
  for (const [nhan, giaTri] of [
    ['Tên người nhận', 'Người nhận thử'],
    ['Số điện thoại', '0900000001'],
    ['Tỉnh / thành phố', 'Hà Nội'],
    ['Quận / huyện hoặc khu vực', 'Ba Đình'],
    ['Phường / xã', 'Điện Biên'],
    ['Số nhà, đường và thông tin nhận hàng', 'Số 1'],
  ]) {
    await page.getByLabel(nhan).fill(giaTri);
  }
  await page.getByRole('button', { name: 'Lưu địa chỉ' }).click();
  await expect(page.getByRole('link', { name: /Quản lý địa chỉ/ })).toBeVisible();
  expect(page.url()).toBe(phien);

  const nhanh = page.getByRole('group', { name: 'Chọn nhanh mức tối đa' }).getByRole('button');

  await expect(nhanh).toHaveCount(3);
  await nhanh.first().click();
  await expect(page.getByLabel('Mức tối đa bí mật của bạn')).not.toHaveValue('');
  await page.screenshot({ path: 'test-results/dat-gia-nhanh.png', fullPage: true });
});
