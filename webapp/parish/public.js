// Shared by the HTTP response and in-app navigation. Never use the request host for canonical URLs.
export const siteOrigin = 'https://gioitrethuongthuy.duwn.id.vn';
export const siteName = 'Giới trẻ Giáo xứ Thượng Thụy';
export const albumCards = [
  { key: 'home-1', source: 'thap-nen', label: 'Tổng quan · Ảnh 1 và tiêu đề', title: 'Chuyện của', accent: 'chúng mình' },
  { key: 'home-2', source: 'ao-dai', label: 'Tổng quan · Ảnh 2' },
  { key: 'home-3', source: 'san-nha-tho', label: 'Tổng quan · Ảnh 3' },
];
export const publicPages = {
  home: {
    path: '/',
    label: 'Trang chủ',
    heading: 'Giới Trẻ Cecilia <span>Giáo Xứ Thượng Thụy</span>',
    about: 'Giới trẻ Cecilia',
    guide: 'Ở Giáo xứ Thượng Thụy, chúng mình cùng tập hát, đọc sách và phục vụ trong Thánh lễ. Mời bạn ghé album của Giới trẻ Thượng Thụy để xem những buổi cầu nguyện, đêm Giáng Sinh và những chuyến đi bác ái.',
    title: siteName + ' | Giới trẻ Cecilia',
    description: 'Gặp gỡ Giới trẻ Cecilia tại Giáo xứ Thượng Thụy. Xem lịch lễ, bài đọc, thánh ca, tin sinh hoạt và album ảnh của Giới trẻ Thượng Thụy.',
  },
  masses: {
    path: '/lich-le',
    label: 'Lịch lễ',
    heading: 'Lịch lễ và thánh ca',
    about: 'Chuẩn bị hát lễ',
    guide: 'Chọn ngày bạn phục vụ rồi kiểm tra tên lễ và giờ cử hành. Trong phần Thánh ca, bạn có thể mở từng bài từ nhập lễ, đáp ca, Alleluia đến dâng lễ, hiệp lễ và kết lễ.',
    title: 'Lịch lễ và thánh ca | Giới trẻ Giáo xứ Thượng Thụy',
    description: 'Tra cứu giờ lễ, địa điểm và các bài hát theo ngày tại Giáo xứ Thượng Thụy. Xem riêng lịch Chúa nhật và lễ trọng của Giới trẻ Thượng Thụy.',
  },
  readings: {
    path: '/bai-doc',
    label: 'Bài đọc',
    heading: 'Bài đọc Thánh lễ',
    about: 'Tìm bài đọc và đáp ca',
    guide: 'Nếu trong ngày có nhiều lễ, hãy chọn đúng lễ trước khi mở bài đọc. Bạn có thể xem bản văn, mở bản nhạc và nghe bản thu khi nhóm đã đăng. Mục “Đang cập nhật” sẽ có nội dung khi được bổ sung.',
    title: 'Bài đọc Thánh lễ và đáp ca | Giới trẻ Thượng Thụy',
    description: 'Chọn ngày và thánh lễ để xem bài đọc, đáp ca và Tin Mừng. Cùng Giới trẻ Thượng Thụy chuẩn bị lời ca, bản nhạc và bản thu cho từng lễ.',
  },
  community: {
    path: '/bang-tin',
    label: 'Bảng tin',
    heading: 'Bảng tin Giới trẻ Thượng Thụy',
    about: 'Kết nối với Giới trẻ Cecilia',
    guide: 'Bạn có thể xem lại ảnh các buổi sinh hoạt trong album hoặc theo dõi Giới trẻ Thượng Thụy trên Facebook và TikTok để cùng tham gia những lần gặp gỡ sắp tới.',
    title: 'Bảng tin và sự kiện | Giới trẻ Cecilia Thượng Thụy',
    description: 'Theo dõi thông báo, sự kiện, hình ảnh sinh hoạt và các hoạt động bác ái của Giới trẻ Cecilia tại Giáo xứ Thượng Thụy.',
  },
};
export const pageAt = (path) => Object.keys(publicPages).find((key) => publicPages[key].path === path);

// These fields are editorial constants. No account, calendar or post data goes into the head.
export function pageHead(page) {
  const { title, description, path } = publicPages[page];
  return `<title>${title}</title>
  <meta name="description" content="${description}" />
  <link rel="canonical" href="${siteOrigin + path}" />
  <meta property="og:title" content="${title}" />
  <meta property="og:description" content="${description}" />
  <meta property="og:url" content="${siteOrigin + path}" />`;
}

export function publicLinks(page) {
  const { about, guide } = publicPages[page];
  const links = Object.entries(publicPages)
    .filter(([key]) => key !== page)
    .map(([, item]) => `<a href="${item.path}">${item.label}</a>`);
  links.push('<a class="album-shortcut" href="/portfolio/">Album ảnh <span aria-hidden="true">↗</span></a>');
  return `<aside class="parish-links" aria-label="Khám phá Giới trẻ Thượng Thụy">
    <h2>${about}</h2><p>${guide}</p>
    <nav aria-label="Các trang công khai">${links.join('')}</nav>
  </aside>`;
}
