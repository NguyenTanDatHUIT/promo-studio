import { describe, expect, it } from 'vitest';
import { selectCrawlLinks } from '../../../src/main/ingest/url';

describe('selectCrawlLinks', () => {
  const base = 'https://appmarket.vn/';

  it('keeps same-site pages, prefers nav links, skips files/login/duplicates', () => {
    const picked = selectCrawlLinks(
      base,
      [
        { href: 'https://appmarket.vn/blog/bai-viet-dai/chi-tiet', inNav: false },
        { href: 'https://appmarket.vn/gia', inNav: true },
        { href: 'https://www.appmarket.vn/gia#top', inNav: true },
        { href: 'https://appmarket.vn/login', inNav: true },
        { href: 'https://appmarket.vn/brochure.pdf', inNav: true },
        { href: 'https://other.com/x', inNav: true },
        { href: 'https://appmarket.vn/', inNav: true },
        { href: 'https://appmarket.vn/tinh-nang', inNav: true },
      ],
      5,
    );
    expect(picked).toEqual([
      'https://appmarket.vn/gia',
      'https://appmarket.vn/tinh-nang',
      'https://appmarket.vn/blog/bai-viet-dai/chi-tiet',
    ]);
  });

  it('respects the limit', () => {
    const links = Array.from({ length: 10 }, (_, i) => ({
      href: `https://appmarket.vn/p${i}`,
      inNav: true,
    }));
    expect(selectCrawlLinks(base, links, 2)).toHaveLength(2);
  });
});
