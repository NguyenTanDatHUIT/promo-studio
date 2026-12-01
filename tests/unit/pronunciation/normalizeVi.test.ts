import { describe, expect, it } from 'vitest';
import {
  loadBuiltInPronDict,
  normalizeVi,
} from '../../../src/main/media/normalizeVi';

const REQUIRED_64_CASES: ReadonlyArray<[number, string, string, { needsAquaDict?: boolean; expectUnresolved?: string }?]> = [
  [1, 'AI', 'ây ai'],
  [2, 'Ai đó đã gọi', 'ai đó đã gọi'],
  [3, 'Chúng tôi dùng AI để tối ưu', 'chúng tôi dùng ây ai để tối ưu'],
  [4, 'CRM', 'xi a em'],
  [5, 'KPI', 'cây pi ai'],
  [6, 'ROI', 'a âu ai'],
  [7, 'SEO', 'ét i âu'],
  [8, 'SaaS', 'xát'],
  [9, 'API', 'ây pi ai'],
  [10, 'QR', 'kiu a'],
  [11, 'USB', 'diu ét bi'],
  [12, 'VAT', 'vi ây ti'],
  [13, 'CEO', 'xi i âu'],
  [14, 'HR', 'ếch a'],
  [15, 'B2B', 'bi tu bi'],
  [16, '4G', 'bốn gi'],
  [17, '5G', 'năm gi'],
  [18, 'Wi-Fi', 'oai phai'],
  [19, 'app', 'áp'],
  [20, 'online', 'on-lai'],
  [21, 'video', 'vi-đê-ô'],
  [22, 'marketing', 'mác-két-ting'],
  [23, '3.990.000đ', 'ba triệu chín trăm chín mươi nghìn đồng'],
  [24, '3.990.000 đồng', 'ba triệu chín trăm chín mươi nghìn đồng'],
  [25, '99k', 'chín mươi chín nghìn'],
  [26, '1,5 triệu', 'một phẩy năm triệu'],
  [27, '1tr5', 'một triệu rưỡi'],
  [28, '$99', 'chín mươi chín đô la'],
  [29, '20%', 'hai mươi phần trăm'],
  [30, 'giảm 50%', 'giảm năm mươi phần trăm'],
  [31, '15', 'mười lăm'],
  [32, '21', 'hai mươi mốt'],
  [33, '24', 'hai mươi tư'],
  [34, '105', 'một trăm linh năm'],
  [35, '2.050', 'hai nghìn không trăm năm mươi'],
  [36, '1.500.000', 'một triệu năm trăm nghìn'],
  [37, '30/11/2026', 'ngày ba mươi tháng mười một năm hai nghìn không trăm hai mươi sáu'],
  [38, '30/11', 'ngày ba mươi tháng mười một'],
  [39, '8h30', 'tám giờ ba mươi'],
  [40, '20h', 'hai mươi giờ'],
  [41, '24/7', 'hai mươi tư trên bảy'],
  [42, '0901 234 567', 'không chín không một hai ba bốn năm sáu bảy'],
  [43, '1900 1234', 'một chín không không một hai ba bốn'],
  [44, '220V', 'hai trăm hai mươi vôn'],
  [45, '5.000 mAh', 'năm nghìn mi-li-am-pe giờ'],
  [46, '15 kg', 'mười lăm ki-lô-gam'],
  [47, '2 m²', 'hai mét vuông'],
  [48, '1080p', 'một nghìn không trăm tám mươi pi'],
  [49, '30x40 cm', 'ba mươi nhân bốn mươi xen-ti-mét'],
  [50, 'www.aqua.vn', 'a-qua chấm vê en', { needsAquaDict: true }],
  [51, 'https://aqua.vn/may-loc', 'a-qua chấm vê en gạch chéo may gạch ngang loc', { needsAquaDict: true }],
  [52, 'info@aqua.vn', 'in-phô a còng a-qua chấm vê en', { needsAquaDict: true }],
  [53, 'Top 10', 'tốp mười'],
  [54, 'thứ 2', 'thứ hai'],
  [55, 'phòng 302', 'phòng ba không hai'],
  [56, 'Q&A', 'kiu và ây'],
  [57, 'R&D', 'a và đi'],
  [58, 'A/B', 'ây bi'],
  [59, 'H2O', 'ếch hai âu'],
  [60, 'ƯU ĐÃI HÔM NAY', 'ưu đãi hôm nay'],
  [61, 'Tải app ngay!', 'tải áp ngay'],
  [62, 'Giảm 20% đến hết 30/12', 'giảm hai mươi phần trăm đến hết ngày ba mươi tháng mười hai'],
  [63, '✓ Bảo hành 24 tháng', 'bảo hành hai mươi tư tháng'],
  [64, 'Máy lọc Aqua giá 3.990.000đ', 'máy lọc aqua giá ba triệu chín trăm chín mươi nghìn đồng', { expectUnresolved: 'Aqua' }],
];

describe('normalizeVi (22-PRONUNCIATION.md)', () => {
  const builtIn = loadBuiltInPronDict();

  it.each(REQUIRED_64_CASES)(
    'case #%i: %s -> %s',
    (_id, input, expected, opts) => {
      const res = normalizeVi(input, {
        dict: builtIn,
        projectOverrides: opts?.needsAquaDict
          ? [{ term: 'aqua', spoken: 'a-qua', caseSensitive: false }]
          : [],
      });

      const normSpoken = res.spokenText.replace(/\s+/g, ' ').trim().toLowerCase();
      const normExpected = expected.replace(/\s+/g, ' ').trim().toLowerCase();
      expect(normSpoken).toBe(normExpected);

      if (opts?.expectUnresolved) {
        expect(res.unresolved.some((u) => u.term === opts.expectUnresolved)).toBe(true);
      }
    },
  );

  it('supports numberStyle options (tu/bon, linh/le, nghin/ngan) and dictionary priority built-in < global < project', () => {
    const custom = normalizeVi('2.104 chiếc giá 24k dùng AI', {
      dict: builtIn,
      numberStyle: { four: 'bon', zeroTen: 'le', thousand: 'ngan' },
      globalOverrides: [{ term: 'AI', spoken: 'trí tuệ nhân tạo', caseSensitive: true }],
      projectOverrides: [{ term: 'AI', spoken: 'ây ai riêng', caseSensitive: true }],
    });

    expect(custom.spokenText.toLowerCase()).toContain('hai ngàn một trăm lẻ bốn');
    expect(custom.spokenText.toLowerCase()).toContain('hai mươi bốn ngàn');
    expect(custom.spokenText.toLowerCase()).toContain('ây ai riêng');
  });

  it('is deterministic and leaves zero ASCII digits in spokenText', () => {
    const samples = [
      'Giảm 35% từ 8h30 đến 17h ngày 15/08/2026 tại phòng 405, hotline 1800 9090, giá 1.250.000đ.',
      'Combo 3 chai 500ml giá 299k, giao hàng 24/7 qua https://shop.vn/combo-3.',
    ];

    for (const s of samples) {
      const a = normalizeVi(s, { dict: builtIn });
      const b = normalizeVi(s, { dict: builtIn });
      expect(a).toEqual(b);
      expect(/\d/.test(a.spokenText)).toBe(false);
      expect(a.displayTokens.length).toBeGreaterThan(0);
      expect(a.spokenWordCounts.length).toBe(a.displayTokens.length);
    }
  });

  it('never splits Vietnamese words starting with single-letter unit/currency letters (2 giờ, 100 suất, 5 kỳ, ...)', () => {
    const cases: ReadonlyArray<[string, string]> = [
      ['2 giờ', 'hai giờ'],
      ['100 suất', 'một trăm suất'],
      ['5 điểm', 'năm điểm'],
      ['2 đơn hàng', 'hai đơn hàng'],
      ['5 kỳ', 'năm kỳ'],
      ['2 kênh', 'hai kênh'],
      ['3 mẫu', 'ba mẫu'],
      ['10 lần', 'mười lần'],
      ['5 phút', 'năm phút'],
      ['500g', 'năm trăm gam'],
      ['500 g', 'năm trăm gam'],
      ['10s', 'mười giây'],
    ];

    for (const [input, expected] of cases) {
      const res = normalizeVi(input, { dict: builtIn });
      expect(res.spokenText.replace(/\s+/g, ' ').trim().toLowerCase()).toBe(expected);
      expect(res.unresolved).toEqual([]);
    }
  });
});
