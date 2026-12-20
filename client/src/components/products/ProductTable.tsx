import { Pencil, Trash2 } from 'lucide-react';
import type { Product } from '../../types';
import { formatINR, formatQty } from '../../utils/format';
import { getStockHealth } from '../../utils/inventory';

interface ProductTableProps {
  products: Product[];
  onView: (product: Product) => void;
  onEdit: (product: Product) => void;
  onDelete: (product: Product) => void;
}

export function ProductTable({
  products,
  onView,
  onEdit,
  onDelete,
}: ProductTableProps) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[960px] border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
            <th className="px-5 py-3">Product</th>
            <th className="px-4 py-3 whitespace-nowrap">SKU</th>
            <th className="px-4 py-3 text-right whitespace-nowrap">Stock</th>
            <th className="px-4 py-3 text-right whitespace-nowrap">Purchase price</th>
            <th className="px-4 py-3 text-right whitespace-nowrap">Selling price</th>
            <th className="px-4 py-3 text-right whitespace-nowrap">Reorder level</th>
            <th className="px-4 py-3 whitespace-nowrap">Status</th>
            <th className="px-5 py-3 text-right whitespace-nowrap">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {products.map((product) => {
            const health = getStockHealth(product);
            const activeBatches = product.batches.filter(
              (b) => b.quantityRemaining > 0
            ).length;

            return (
              <tr key={product.id} className="transition-colors hover:bg-slate-50/70">
                <td className="px-5 py-3.5">
                  <button
                    type="button"
                    onClick={() => onView(product)}
                    className="text-left font-medium text-slate-900 hover:text-[#0F766E]"
                  >
                    {product.name}
                  </button>
                  <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                    {product.category}
                    <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                    {activeBatches} active {activeBatches === 1 ? 'batch' : 'batches'}
                    {product.trackExpiry ? ' · Expiry tracked' : ''}
                  </p>
                </td>
                <td className="px-4 py-3.5 font-mono text-[13px] whitespace-nowrap text-slate-600">
                  {product.sku}
                </td>
                <td className="px-4 py-3.5 text-right font-mono font-medium whitespace-nowrap text-slate-900 tabular-nums">
                  {formatQty(product.stockQuantity, product.unit, product.isFractional)}
                </td>
                <td className="px-4 py-3.5 text-right font-mono whitespace-nowrap text-slate-600 tabular-nums">
                  {formatINR(product.costPrice)}
                </td>
                <td className="px-4 py-3.5 text-right font-mono font-medium whitespace-nowrap text-slate-900 tabular-nums">
                  {formatINR(product.sellingPrice)}
                </td>
                <td className="px-4 py-3.5 text-right font-mono whitespace-nowrap text-slate-600 tabular-nums">
                  {formatQty(product.reorderLevel, product.unit, product.isFractional)}
                </td>
                <td className="px-4 py-3.5">
                  <span
                    className={`whitespace-nowrap text-xs font-medium ${
                      health === 'in_stock'
                        ? 'text-emerald-700'
                        : health === 'low_stock'
                          ? 'text-amber-700'
                          : 'text-red-700'
                    }`}
                  >
                    {health === 'in_stock'
                      ? 'In stock'
                      : health === 'low_stock'
                        ? 'Low stock'
                        : 'Out of stock'}
                  </span>
                </td>
                <td className="px-5 py-3.5 text-right">
                  <div className="inline-flex items-center justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => onEdit(product)}
                      aria-label={`Edit ${product.name}`}
                      title="Edit product"
                      className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(product)}
                      aria-label={`Delete ${product.name}`}
                      title="Delete product"
                      className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
