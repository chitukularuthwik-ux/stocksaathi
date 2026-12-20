import { useMemo, useState, type RefObject } from 'react';
import { Plus, Search } from 'lucide-react';
import type { Product } from '../../types';
import { formatINR, formatQty } from '../../utils/format';
import { PRODUCT_CATEGORIES } from '../../utils/productValidation';

interface ProductPickerPanelProps {
  products: Product[];
  cartQuantities: Map<string, number>;
  searchInputRef?: RefObject<HTMLInputElement | null>;
  onAddToCart: (product: Product) => void;
}

export function ProductPickerPanel({
  products,
  cartQuantities,
  searchInputRef,
  onAddToCart,
}: ProductPickerPanelProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');

  const categories = useMemo(() => {
    const set = new Set<string>(PRODUCT_CATEGORIES);
    for (const p of products) {
      if (p.category) set.add(p.category);
    }
    return Array.from(set);
  }, [products]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return products.filter((p) => {
      if (category !== 'all' && p.category !== category) return false;
      if (!query) return true;
      return (
        p.name.toLowerCase().includes(query) ||
        p.sku.toLowerCase().includes(query) ||
        p.category.toLowerCase().includes(query)
      );
    });
  }, [products, search, category]);

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <header className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Select products</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Choose items to add to the current sale cart
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative w-full sm:w-52">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
            />
            <input
              ref={searchInputRef}
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or SKU"
              aria-label="Search products to sell"
              className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50/50 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F766E] focus:bg-white focus:outline-none"
            />
          </div>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Filter sale products by category"
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-[#0F766E] focus:outline-none"
          >
            <option value="all">All categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      </header>

      <div className="max-h-[420px] divide-y divide-slate-100 overflow-y-auto">
        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-500">
            No products match your search.
          </div>
        ) : (
          filtered.map((product) => {
            const inCartQty = cartQuantities.get(product.id) ?? 0;
            const outOfStock = product.stockQuantity <= 0;
            const maxedOut = !outOfStock && inCartQty >= product.stockQuantity;

            return (
              <div
                key={product.id}
                className="flex items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-slate-50/60"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900">
                    {product.name}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                    <span className="font-mono">{product.sku}</span>
                    <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                    <span className={outOfStock ? 'font-medium text-red-700' : ''}>
                      {outOfStock
                        ? 'Out of stock'
                        : `${formatQty(product.stockQuantity, product.unit, product.isFractional)} available`}
                    </span>
                    {inCartQty > 0 && (
                      <>
                        <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                        <span className="font-medium text-[#0F766E]">
                          {inCartQty} in cart
                        </span>
                      </>
                    )}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-3">
                  <span className="font-mono text-sm font-medium whitespace-nowrap text-slate-900 tabular-nums">
                    {formatINR(product.sellingPrice)}
                    <span className="ml-0.5 font-sans text-xs font-normal text-slate-500">
                      /{product.unit}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => onAddToCart(product)}
                    disabled={outOfStock || maxedOut}
                    aria-label={`Add ${product.name} to cart`}
                    className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 transition-colors hover:border-[#0F766E] hover:bg-[#F0FDFA] hover:text-[#0F766E] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {outOfStock ? 'Out' : maxedOut ? 'Max' : 'Add'}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
