export interface CatalogProduct {
  sku: string;
  name: string;
  price: number;
  blurb: string;
}

export const CATALOG: CatalogProduct[] = [
  {
    sku: 'sku-classic-tee',
    name: 'Classic Tee',
    price: 25,
    blurb: 'In stock at seed. Real Mongo decrement on checkout.',
  },
  {
    sku: 'sku-limited-hoodie',
    name: 'Limited Hoodie',
    price: 65,
    blurb: 'Seeded at 0 units — checkout will 409 and escalate.',
  },
  {
    sku: 'sku-mug',
    name: 'Ceramic Mug',
    price: 12,
    blurb: 'Plenty on hand. Use this while you stop other services mid-order.',
  },
];
