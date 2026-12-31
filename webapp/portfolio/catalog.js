import { albumCards } from '../parish/public.js';
import { displayDate } from '../parish/dates.js';

// Stable keys keep edits attached to the same image even when the gallery is reordered.
export const topics = ['Giáng Sinh', 'Thánh giá', 'Thánh lễ', 'Cầu nguyện', 'Bác ái', 'Bên nhau'];
const collection = [
  [3, 'thap-nen', 'Quây quần cầu nguyện bên ánh nến'],
  [4, 'tet-toc', 'Tết tóc bên hiên nhà'],
  [1, 'ruoc', 'Đoàn rước trong đêm'],
  [2, 'tieng-dan', 'Tiếng đàn trong thánh lễ'],
  [5, 'ao-dai', 'Sắc áo dài trước cung thánh'],
  [0, 'san-nha-tho', 'Sân nhà thờ trong đêm Giáng Sinh'],
  [2, 'loi-vao', 'Theo lối giữa hai hàng ghế'],
  [3, 'lang-dong', 'Giây phút lắng đọng'],
  [0, 'hau-truong', 'Cùng nhau sau cánh gà'],
  [2, 'phung-vu', 'Đọc sách thánh tại giảng đài'],
  [5, 'tuoi-tre', 'Nụ cười tuổi trẻ'],
  [1, 'chiem-ngam', 'Chiêm ngắm Thánh giá'],
  [0, 'cay-thong', 'Góc tập bên cây thông'],
  [4, 'cham-soc', 'Chải tóc cho em'],
  [3, 'loi-kinh', 'Lời kinh trong đêm'],
  [2, 'doan-dang-le', 'Đoàn dâng lễ tiến vào nhà thờ'],
  [1, 'len-duong', 'Thánh giá lên đường'],
  [4, 'ben-em', 'Bên các em nhỏ'],
  [5, 'bac-them', 'Gặp nhau trên bậc thềm'],
  [3, 'ben-lua', 'Bên ánh lửa'],
  [0, 'hat-mung', 'Cùng hát mừng Giáng Sinh'],
  [4, 'cung-di', 'Cùng lên đường'],
  [2, 'cung-thanh', 'Thánh giá trong cung thánh'],
  [5, 'suoi-am', 'Quây quần bên bếp lửa'],
  [5, 'quay-quan', 'Quây quần bên bàn ăn'],
  [1, 'sac-do', 'Dải lụa đỏ trên Thánh giá'],
  [0, 'giang-sinh', 'Nụ cười bên cây thông'],
  [2, 'loi-chua', 'Công bố Lời Chúa'],
  [3, 'hoa-thanh-gia', 'Hoa dưới chân Thánh giá'],
  [5, 'nhom-ban', 'Bên nhau trong nhà thờ'],
  [1, 'loi-ca', 'Cùng cất tiếng hát'],
  [0, 'hang-da', 'Bên hang đá Giáng Sinh'],
  [5, 'bua-an', 'Cùng chuẩn bị bữa ăn'],
  [5, 'sau-buoi-tap', 'Một buổi tối bên nhau'],
  [3, 'ngon-nen', 'Ngọn nến trước cung thánh'],
  [2, 'chia-se', 'Kỷ niệm sau thánh lễ'],
  [0, 'khuc-dao', 'Khúc dạo đầu bên phím đàn'],
  [1, 'cau-nguyen', 'Cầu nguyện nơi sân nhà thờ'],
  [0, 'mang-co', 'Hài nhi Giêsu trong máng cỏ'],
  [5, 'niem-vui', 'Chung một niềm vui'],
  [1, 'don-thanh-gia', 'Đón Thánh giá về giáo xứ'],
  [4, 'chung-tay', 'Chung tay trong một buổi tối'],
  [2, 'img-3045', 'Giới trẻ Thượng Thụy cùng cha và Sơ trước cung thánh'],
  [0, 'dem-dien', 'Phía sau sân khấu đêm Giáng Sinh'],
  [2, 'dang-le', 'Phút dâng lễ'],
  [1, 'chao-kinh', 'Trước Thánh giá'],
  [4, 'se-chia', 'Một chút sẻ chia'],
  [5, 'hai-thap', 'Kỷ niệm dưới hai tháp chuông'],
  [2, 'ca-doan', 'Giới trẻ cùng hát lễ'],
  [0, 'ban-dan', 'Chuẩn bị đàn cho đêm diễn'],
  [5, 'gia-dinh', 'Giới trẻ Thượng Thụy bên Thánh giá'],
  [2, 'bai-doc', 'Bài đọc trong thánh lễ'],
  [3, 'anh-sang', 'Những ngọn nến giữa cộng đoàn'],
  [2, 'dong-hanh', 'Cùng cha và Sơ sau thánh lễ'],
  [2, 'thanh-le', 'Giây phút bên bàn thờ'],
  [5, 'gap-go', 'Gặp gỡ nơi sân nhà thờ'],
  [5, 'trai-tim', 'Từ những trái tim Thượng Thụy'],
  [1, 'huong-ve', 'Cùng hướng về Thánh giá'],
];
export const photos = collection.map(([group, source, caption]) => ({
  key: 'photo-' + source,
  group,
  source,
  caption,
  limit: 160,
}));
const chapterData = [
  [
    'Đêm',
    'Giáng Sinh.',
    'san-nha-tho',
    'Trước giờ diễn, chúng mình ngồi sau sân khấu, dò lại từng trang nhạc. Tối đến, cả sân nhà thờ sáng đèn.',
  ],
  [
    'Bên',
    'Thánh giá.',
    'huong-ve',
    'Dọc con đường về nhà thờ, chúng mình cùng bước sau Thánh giá. Về đến sân, cả nhóm đứng cạnh nhau, cùng hát và cầu nguyện.',
  ],
  [
    'Chung một',
    'lời ca.',
    'hat-mung',
    'Một người mở trang sách, một người dạo đàn. Từ hàng ghế phía dưới, chúng mình cùng cất tiếng hát đáp ca.',
  ],
  [
    'Phút',
    'lặng thinh.',
    'thap-nen',
    'Bên những ngọn nến nhỏ, chúng mình ngồi lại cùng nhau. Có những lời nguyện chỉ cần thầm thĩ trong lòng.',
  ],
  [
    'Một chút',
    'yêu thương.',
    'se-chia',
    'Có những lúc, chăm sóc một người chỉ đơn giản là ngồi xuống bên em, nhẹ tay gỡ từng lọn tóc rồi tết lại thật gọn.',
  ],
  [
    'Sau',
    'giờ lễ.',
    'tuoi-tre',
    'Có hôm cả nhóm nán lại để chụp một tấm ảnh. Có hôm chỉ cần ngồi ăn cùng nhau là đã có một buổi tối đáng nhớ.',
  ],
];
export const chapters = chapterData.map(([title, accent, source, caption], i) => ({
  key: 'chapter-' + (i + 1),
  label: topics[i],
  title,
  accent,
  source,
  caption,
  limit: 180,
}));
export const scenes = [
  {
    key: 'cover',
    label: 'Ảnh bìa',
    source: 'img-3045',
    caption: 'Chuyện của chúng mình, từ sân nhà thờ.',
    limit: 72,
  },
  { key: 'intro', label: 'Lời giới thiệu', title: 'Từ những lần gặp gỡ', accent: 'thành một mái nhà.' },
  ...['ao-dai', 'ngon-nen', 'khuc-dao', 'tet-toc'].map((source, i) => ({
    key: 'float-' + (i + 1),
    source,
    label: 'Ảnh nổi ' + (i + 1),
  })),
  ...chapters,
  { key: 'closing', label: 'Lời kết', source: 'gia-dinh', title: 'Hẹn gặp bạn', accent: 'ở sân nhà thờ.' },
  ...albumCards,
];
export const entries = new Map([...scenes, ...photos].map((e) => [e.key, e]));
export const captions = new Map(photos.map((p) => [p.source, p.caption]));
export function imageURL(item, small = false) {
  if (item.photos?.length) return '/api/parish/photos/' + item.photos[small ? 1 : 0];
  return '/portfolio/album/' + item.source + (small ? '-sm' : '') + '.webp';
}

// The six permanent stories keep their numeric group IDs across upgrades.
// A missing library is an existing installation that only has per-photo edits.
export function defaultLibrary() {
  return { version: 0, order: photos.map((photo) => photo.key), events: [] };
}
export function albumGroups(library) {
  return [...library.events, ...topics.map((name, index) => ({ id: String(index), name }))];
}
export function groupLabel(group) {
  return group.date ? group.name + ' · ' + displayDate(group.date) : group.name;
}
export function galleryPhotos({ library = defaultLibrary(), entries: overrides = {} }) {
  return library.order.map((key) => {
    const item = { ...(entries.get(key) || { key, limit: 160 }), ...overrides[key] };
    return { ...item, group: String(item.group) };
  });
}
export const batchLimit = 12;
