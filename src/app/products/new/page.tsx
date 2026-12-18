'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  Save,
  Plus,
  RefreshCw,
  Info,
  DollarSign,
  X,
  PlusCircle
} from 'lucide-react';

const productSchema = z.object({
  name: z.string().min(1, 'Item Name is required'),
  categoryId: z.string().min(1, 'Category is required'),
  unitId: z.string().min(1, 'Unit is required'),
  wholesalePrice: z.string().min(1, 'Price is required').refine(v => !isNaN(parseFloat(v)) && parseFloat(v) >= 0, 'Must be a valid positive number'),
  status: z.enum(['ACTIVE', 'INACTIVE']),
  description: z.string().optional(),
});

type ProductFormValues = z.infer<typeof productSchema>;

function ProductFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editId = searchParams.get('id');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Metadata dropdown state
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [brands, setBrands] = useState<{ id: string; name: string }[]>([]);
  const [units, setUnits] = useState<{ id: string; name: string }[]>([]);
  const [warehouses, setWarehouses] = useState<{ id: string; name: string }[]>([]);

  // Metadata Dialog State
  const [metaModal, setMetaModal] = useState<{ open: boolean; type: 'category' | 'unit'; name: string; error: string | null }>({
    open: false,
    type: 'category',
    name: '',
    error: null,
  });

  // Deal Items Builder State (for combo deals with multiple items)
  const [dealItems, setDealItems] = useState<{ qty: string; item: string }[]>([]);

  // Preserve non-restaurant backend fields when editing existing items
  const [hiddenMeta, setHiddenMeta] = useState({
    sku: '',
    barcode: '',
    brandId: '',
    purchasePrice: '0',
    minimumPrice: '0',
    minimumStock: '0',
    taxPercentage: '0',
  });

  const {
    register,
    handleSubmit,
    setValue,
    reset,
    formState: { errors },
  } = useForm<ProductFormValues>({
    resolver: zodResolver(productSchema),
    defaultValues: {
      name: '',
      categoryId: '',
      unitId: '',
      wholesalePrice: '0',
      status: 'ACTIVE',
      description: '',
    },
  });

  // Load Dropdowns metadata
  const loadMetadata = async () => {
    try {
      if (typeof window !== 'undefined' && window.electron) {
        const metadata = await window.electron.invoke('products:get-metadata');
        setCategories(metadata?.categories || []);
        setBrands(metadata?.brands || []);
        setUnits(metadata?.units || []);
        setWarehouses(metadata?.warehouses || []);
      }
    } catch (err) {
      console.error('Error fetching metadata:', err);
    }
  };

  // Load Product for Edit
  const loadProductForEdit = async (id: string) => {
    try {
      if (typeof window !== 'undefined' && window.electron) {
        const list = await window.electron.invoke('products:list');
        const prod = list?.find((p: any) => p.id === id);
        if (prod) {
          setHiddenMeta({
            sku: prod.sku || '',
            barcode: prod.barcode || '',
            brandId: prod.brandId || '',
            purchasePrice: prod.purchasePrice?.toString() || '0',
            minimumPrice: prod.minimumPrice?.toString() || '0',
            minimumStock: prod.minimumStock?.toString() || '0',
            taxPercentage: prod.taxPercentage?.toString() || '0',
          });
          reset({
            name: prod.name,
            categoryId: prod.categoryId,
            unitId: prod.unitId,
            wholesalePrice: prod.wholesalePrice.toString(),
            status: prod.status as 'ACTIVE' | 'INACTIVE',
            description: prod.description || '',
          });
        }
      }
    } catch (err) {
      console.error('Error loading product details:', err);
    }
  };

  useEffect(() => {
    async function init() {
      setLoading(true);
      await loadMetadata();
      if (editId) {
        await loadProductForEdit(editId);
      }
      setLoading(false);
    }
    init();
  }, [editId]);

  // Submit Handler
  const onSubmit = async (values: ProductFormValues) => {
    setSaving(true);
    setSaveError(null);
    try {
      if (typeof window !== 'undefined' && window.electron) {
        const autoSku = `ITEM-${Math.floor(100000 + Math.random() * 900000)}`;
        const autoBarcode = `1000${Math.floor(10000000 + Math.random() * 90000000)}`;
        const defaultBrandId = brands[0]?.id || '';
        const defaultWarehouseId = warehouses[0]?.id || '';

        const payload = {
          name: values.name,
          sku: editId ? hiddenMeta.sku : autoSku,
          barcode: editId ? hiddenMeta.barcode : autoBarcode,
          categoryId: values.categoryId,
          brandId: editId ? hiddenMeta.brandId : defaultBrandId,
          unitId: values.unitId,
          purchasePrice: editId ? hiddenMeta.purchasePrice : '0',
          wholesalePrice: values.wholesalePrice,
          retailPrice: values.wholesalePrice,
          minimumPrice: editId ? hiddenMeta.minimumPrice : '0',
          minimumStock: editId ? hiddenMeta.minimumStock : '0',
          openingStock: editId ? undefined : '9999',
          warehouseId: defaultWarehouseId,
          taxPercentage: editId ? hiddenMeta.taxPercentage : '0',
          status: values.status,
          description: values.description || '',
        };

        let res;
        if (editId) {
          res = await window.electron.invoke('products:update', editId, payload);
        } else {
          // Pass unit name for accounting log references
          const selectedUnit = units.find(u => u.id === values.unitId);
          res = await window.electron.invoke('products:create', {
            ...payload,
            unitName: selectedUnit?.name || 'Serving',
          });
        }

        if (res?.success) {
          if (typeof window !== 'undefined') {
            window.location.assign('/products');
          } else {
            router.replace('/products');
          }
        } else {
          setSaveError(res?.error || 'Failed to save menu item.');
        }
      }
    } catch (err: any) {
      setSaveError(err.message || 'Communication error with saving pipeline.');
    } finally {
      setSaving(false);
    }
  };

  // Create Metadata (Category/Unit) Inline
  const handleSaveMetadata = async () => {
    const cleanName = metaModal.name.trim();
    if (!cleanName) return;
    try {
      if (typeof window !== 'undefined' && window.electron) {
        const res = await window.electron.invoke('products:create-metadata', {
          type: metaModal.type,
          name: cleanName,
        });

        if (res.success) {
          // Refresh list and select item
          await loadMetadata();
          if (metaModal.type === 'category') {
            setValue('categoryId', res.item.id);
          } else if (metaModal.type === 'unit') {
            setValue('unitId', res.item.id);
          }
          setMetaModal({ open: false, type: 'category', name: '', error: null });
        } else {
          setMetaModal((prev) => ({ ...prev, error: res.error }));
        }
      }
    } catch (err: any) {
      setMetaModal((prev) => ({ ...prev, error: err.message }));
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-10 bg-slate-900/60 rounded-xl animate-pulse w-48" />
        <div className="h-96 bg-slate-900/40 rounded-2xl animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <button
          onClick={() => router.push('/products')}
          className="p-2 rounded-xl border border-slate-800 bg-slate-900/40 hover:bg-slate-900/80 text-slate-400 hover:text-slate-200 transition cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-indigo-100 to-slate-200">
            {editId ? 'Edit Menu Item' : 'Add Menu Item'}
          </h1>
          <p className="text-xs text-slate-500 font-medium mt-1">
            {editId ? 'Update dish price, category, or status' : 'Add a new dish, deal, or item to your restaurant menu'}
          </p>
        </div>
      </div>

      {/* Global Save Error Banner */}
      {saveError && (
        <div className="bg-red-950/40 border border-red-800/40 rounded-2xl p-4 text-xs text-red-200">
          <span className="font-semibold">{saveError}</span>
        </div>
      )}

      {/* Form Card */}
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-8">
        <div className="bg-slate-900/40 border border-slate-800/80 backdrop-blur-md rounded-2xl p-6 shadow-xl space-y-6">
          <h2 className="text-sm font-bold text-slate-200 border-b border-slate-800 pb-3 flex items-center gap-2">
            <Info className="w-4.5 h-4.5 text-indigo-400" />
            <span>Menu Item Details</span>
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Name */}
            <div className="space-y-2 col-span-1 md:col-span-3">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">Item / Dish Name *</label>
              <input
                type="text"
                placeholder="E.g., Chicken Fajita Pizza (Large)"
                {...register('name')}
                className={`w-full bg-slate-950/50 border ${
                  errors.name ? 'border-red-500/80 focus:ring-red-500/20' : 'border-slate-800 focus:border-indigo-500 focus:ring-indigo-500/20'
                } rounded-xl py-3 px-4 text-xs text-slate-200 placeholder-slate-600 focus:outline-none focus:ring-4 transition duration-200`}
              />
              {errors.name && <p className="text-[10px] text-red-400 font-medium px-1">{errors.name.message}</p>}
            </div>

            {/* Category */}
            <div className="space-y-2">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">Category *</label>
              <div className="flex gap-2">
                <select
                  {...register('categoryId')}
                  className={`flex-1 bg-slate-950/50 border ${
                    errors.categoryId ? 'border-red-500/80' : 'border-slate-800'
                  } rounded-xl py-3 px-3.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500`}
                >
                  <option value="">Select Category</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setMetaModal({ open: true, type: 'category', name: '', error: null })}
                  className="bg-slate-950 border border-slate-800 hover:border-slate-700 text-slate-400 hover:text-slate-200 rounded-xl px-3 flex items-center justify-center transition cursor-pointer"
                  title="Add Category Inline"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              {errors.categoryId && <p className="text-[10px] text-red-400 font-medium px-1">{errors.categoryId.message}</p>}
            </div>

            {/* Unit */}
            <div className="space-y-2">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">Serving / Unit *</label>
              <div className="flex gap-2">
                <select
                  {...register('unitId')}
                  className={`flex-1 bg-slate-950/50 border ${
                    errors.unitId ? 'border-red-500/80' : 'border-slate-800'
                  } rounded-xl py-3 px-3.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500`}
                >
                  <option value="">Select Unit</option>
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>{u.name}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setMetaModal({ open: true, type: 'unit', name: '', error: null })}
                  className="bg-slate-950 border border-slate-800 hover:border-slate-700 text-slate-400 hover:text-slate-200 rounded-xl px-3 flex items-center justify-center transition cursor-pointer"
                  title="Add Unit Inline"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              {errors.unitId && <p className="text-[10px] text-red-400 font-medium px-1">{errors.unitId.message}</p>}
            </div>

            {/* Status */}
            <div className="space-y-2">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">Status *</label>
              <select
                {...register('status')}
                className="w-full bg-slate-950/50 border border-slate-800 rounded-xl py-3 px-3.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
              >
                <option value="ACTIVE">ACTIVE</option>
                <option value="INACTIVE">INACTIVE</option>
              </select>
            </div>
          </div>
        </div>

        {/* Pricing & Description */}
        <div className="bg-slate-900/40 border border-slate-800/80 backdrop-blur-md rounded-2xl p-6 shadow-xl space-y-6">
          <h2 className="text-sm font-bold text-slate-200 border-b border-slate-800 pb-3 flex items-center gap-2">
            <DollarSign className="w-4.5 h-4.5 text-emerald-400" />
            <span>Price & Description</span>
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Sale Price */}
            <div className="space-y-2">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">Sale Price (PKR) *</label>
              <input
                type="text"
                placeholder="0"
                {...register('wholesalePrice')}
                className={`w-full bg-slate-950/50 border ${
                  errors.wholesalePrice ? 'border-red-500/80' : 'border-slate-800'
                } rounded-xl py-3 px-4 text-xs text-slate-200 placeholder-slate-600 focus:outline-none focus:ring-4 focus:ring-indigo-500/20 transition`}
              />
              {errors.wholesalePrice && <p className="text-[10px] text-red-400 font-medium px-1">{errors.wholesalePrice.message}</p>}
            </div>

            {/* Description */}
            <div className="space-y-2 col-span-1 md:col-span-2">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">Description (Optional)</label>
              <textarea
                placeholder="Enter dish description, ingredients, deal items, etc."
                {...register('description')}
                rows={2}
                className="w-full bg-slate-950/50 border border-slate-800 rounded-xl py-3 px-4 text-xs text-slate-200 placeholder-slate-600 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition resize-none"
              />
            </div>
          </div>

          {/* Deal / Combo Items Builder */}
          <div className="pt-4 border-t border-slate-800/80 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-amber-400 px-1">
                  Deal / Combo Items (Optional)
                </label>
                <p className="text-[11px] text-slate-500 px-1">
                  Add multiple items for a deal (e.g. 2 Small Pizza, 2 Burger, 1 Litre Cold Drink)
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const next = [...dealItems, { qty: '1', item: '' }];
                  setDealItems(next);
                }}
                className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-semibold flex items-center gap-1.5 transition"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Deal Item
              </button>
            </div>

            {dealItems.length > 0 && (
              <div className="space-y-2">
                <datalist id="deal-item-suggestions">
                  <option value="Small Pizza" />
                  <option value="Regular Pizza" />
                  <option value="Large Pizza" />
                  <option value="Jumbo Pizza" />
                  <option value="Burger" />
                  <option value="Pizza Axe Roll" />
                  <option value="Mexican Sandwich" />
                  <option value="Half Pasta" />
                  <option value="Full Pasta" />
                  <option value="Buddy Cold Drink" />
                  <option value="1 Litre Cold Drink" />
                </datalist>
                {dealItems.map((row, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="number"
                      min="1"
                      value={row.qty}
                      onChange={(e) => {
                        const next = dealItems.map((r, i) => (i === idx ? { ...r, qty: e.target.value } : r));
                        setDealItems(next);
                        setValue(
                          'description',
                          next
                            .filter((r) => r.item.trim())
                            .map((r) => {
                              const text = r.item.trim();
                              return /^\d+\s+/.test(text) ? text : `${r.qty || '1'} ${text}`;
                            })
                            .join(', ')
                        );
                      }}
                      placeholder="Qty"
                      className="w-20 bg-slate-950/50 border border-slate-800 rounded-xl py-2 px-3 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                    />
                    <input
                      type="text"
                      list="deal-item-suggestions"
                      value={row.item}
                      onChange={(e) => {
                        const next = dealItems.map((r, i) => (i === idx ? { ...r, item: e.target.value } : r));
                        setDealItems(next);
                        setValue(
                          'description',
                          next
                            .filter((r) => r.item.trim())
                            .map((r) => {
                              const text = r.item.trim();
                              return /^\d+\s+/.test(text) ? text : `${r.qty || '1'} ${text}`;
                            })
                            .join(', ')
                        );
                      }}
                      placeholder="Item name (e.g. Small Pizza, Burger, Cold Drink)"
                      className="flex-1 bg-slate-950/50 border border-slate-800 rounded-xl py-2 px-3 text-xs text-slate-200 placeholder-slate-600 focus:outline-none focus:border-amber-500"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const next = dealItems.filter((_, i) => i !== idx);
                        setDealItems(next);
                        setValue(
                          'description',
                          next
                            .filter((r) => r.item.trim())
                            .map((r) => {
                              const text = r.item.trim();
                              return /^\d+\s+/.test(text) ? text : `${r.qty || '1'} ${text}`;
                            })
                            .join(', ')
                        );
                      }}
                      className="p-2 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 transition"
                      title="Remove item"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Action Bottom Bar */}
        <div className="flex justify-end gap-4">
          <button
            type="button"
            onClick={() => router.push('/products')}
            className="border border-slate-800 bg-slate-900/40 hover:bg-slate-900/80 text-slate-400 px-6 py-3.5 rounded-xl font-bold text-xs transition cursor-pointer"
          >
            Cancel
          </button>
          <motion.button
            whileHover={{ scale: 1.01 }}
            whileTap={{ scale: 0.99 }}
            type="submit"
            disabled={saving}
            className="bg-gradient-to-r from-indigo-500 to-emerald-500 hover:from-indigo-600 hover:to-emerald-600 text-white rounded-xl px-8 py-3.5 font-bold text-xs shadow-xl shadow-indigo-500/10 hover:shadow-indigo-500/20 transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {saving ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Saving Details...</span>
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                <span>Save Product</span>
              </>
            )}
          </motion.button>
        </div>
      </form>

      {/* Inline Create Metadata Modal (Category/Brand/Unit) */}
      <AnimatePresence>
        {metaModal.open && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-4"
            >
              <div className="flex justify-between items-center border-b border-slate-800 pb-3">
                <h3 className="font-bold text-sm text-slate-200 capitalize">Add New {metaModal.type}</h3>
                <button
                  onClick={() => setMetaModal({ open: false, type: 'category', name: '', error: null })}
                  className="text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {metaModal.error && (
                <div className="bg-red-950/40 border border-red-800/40 rounded-xl p-3 text-xs text-red-200">
                  <span className="font-semibold">{metaModal.error}</span>
                </div>
              )}

              <div className="space-y-2">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">Name</label>
                <input
                  type="text"
                  placeholder={`Enter ${metaModal.type} name`}
                  value={metaModal.name}
                  onChange={(e) => setMetaModal((prev) => ({ ...prev, name: e.target.value, error: null }))}
                  className="w-full bg-slate-950/50 border border-slate-800 rounded-xl py-2.5 px-4 text-xs text-slate-200 placeholder-slate-600 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => setMetaModal({ open: false, type: 'category', name: '', error: null })}
                  className="flex-1 border border-slate-800 hover:bg-slate-950 text-slate-400 rounded-xl py-2.5 font-bold text-xs transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveMetadata}
                  className="flex-1 bg-gradient-to-r from-indigo-500 to-emerald-500 hover:from-indigo-600 hover:to-emerald-600 text-white rounded-xl py-2.5 font-bold text-xs transition flex items-center justify-center gap-1 cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>Create Item</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function ProductFormPage() {
  return (
    <Suspense fallback={<div className="p-6 text-xs text-slate-400">Loading...</div>}>
      <ProductFormContent />
    </Suspense>
  );
}
