'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  Search,
  ShoppingCart,
  Trash2,
  Save,
  CheckCircle,
  AlertCircle,
  RefreshCw,
  Printer,
  X,
  User,
  Coins,
  Sparkles,
  Minus,
  Plus
} from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';

interface Customer {
  id: string;
  name: string;
  phone: string;
  creditLimit: number;
}

interface Product {
  id: string;
  name: string;
  sku: string;
  barcode: string;
  description?: string;
  purchasePrice: number;
  wholesalePrice: number;
  retailPrice: number;
  taxPercentage: number;
  currentStock: number;
  unit: { name: string };
  category?: { id?: string; name: string };
}

interface SalesLineItem {
  cartKey: string;
  productId: string;
  name: string;
  flavour?: string;
  sku: string;
  barcode: string;
  quantity: number;
  wholesalePrice: number;
  taxPercentage: number;
  discount: number; // Flat discount
  taxAmount: number;
  total: number;
  unitName: string;
  currentStock: number;
}

const COLD_DRINK_FLAVOURS = ['Pepsi', 'Mirinda', 'Coke', '7Up'] as const;

interface DealItemConfig {
  label: string;
  kind: 'pizza' | 'drink' | 'fixed';
  count: number;
  selections: string[];
}

const PIZZA_FLAVOURS: Array<{ name: string; spice?: 'mild' | 'spicy' }> = [
  { name: 'Tikka', spice: 'mild' },
  { name: 'Fajita', spice: 'mild' },
  { name: 'Sicilian', spice: 'spicy' },
  { name: 'Mughlai Peri Kick', spice: 'spicy' },
  { name: 'Nawabi 1000 AXE', spice: 'spicy' },
  { name: 'Chicken Supreme', spice: 'mild' },
  { name: 'Arabian Ranch' },
  { name: 'Cheese Lover' },
  { name: 'Italian Bite' },
  { name: 'Creamy Pro Max', spice: 'mild' },
  { name: 'Afgani Tikka' },
  { name: 'Malai Boti' },
  { name: 'Mamamia Classic', spice: 'spicy' },
  { name: "Veggie's Blaster", spice: 'mild' },
  { name: "Creamy & Veggie's", spice: 'spicy' },
  { name: 'Creamy Tikka', spice: 'mild' },
  { name: 'Beef Pepperoni', spice: 'spicy' },
  { name: 'Kababish AXE', spice: 'mild' },
];

export default function POSPage() {
  const router = useRouter();
  const { user } = useAuth();

  // Database options states
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [checkingOut, setCheckingOut] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Form states
  const [customerId, setCustomerId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().split('T')[0]);
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [paidAmount, setPaidAmount] = useState(0);
  const [invoiceDiscount, setInvoiceDiscount] = useState('');

  // Search
  const [productSearch, setProductSearch] = useState('');
  const [showResults, setShowResults] = useState(false);

  // POS Invoice Items
  const [items, setItems] = useState<SalesLineItem[]>([]);

  // Pizza Flavour Picker Modal state
  const [flavourModal, setFlavourModal] = useState<{ open: boolean; product: Product | null }>({
    open: false,
    product: null,
  });

  // Deal Items Details Modal state
  const [dealModal, setDealModal] = useState<{
    open: boolean;
    product: Product | null;
    items: DealItemConfig[];
    activeItemIdx: number;
    activeSlotIdx: number;
  }>({
    open: false,
    product: null,
    items: [],
    activeItemIdx: 0,
    activeSlotIdx: 0,
  });

  // Thermal print receipt state (80mm Black Copper BC-85AC)
  const [printModal, setPrintModal] = useState<{ open: boolean; invoiceId: string | null }>({
    open: false,
    invoiceId: null,
  });
  const [printers, setPrinters] = useState<Array<{ name: string; displayName: string; isDefault: boolean }>>([]);
  const [selectedPrinter, setSelectedPrinter] = useState('');
  const [printingThermal, setPrintingThermal] = useState(false);
  const [printFeedback, setPrintFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [companyInfo, setCompanyInfo] = useState<{
    name: string;
    address: string;
    phone: string;
    email: string;
    terms: string;
  }>({
    name: '1000 AXE PIZZA',
    address: 'Qasimabad, Hyderabad',
    phone: '0313-3008008 | 0315-5599215 | 0302-2106994',
    email: 'orders@1000axepizza.pk',
    terms: 'Thank you for ordering from 1000 AXE PIZZA! Please visit again.',
  });

  const loadPOSMeta = async () => {
    if (!user) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      if (typeof window !== 'undefined' && window.electron) {
        const [customerList, meta, productList, settings, printerList] = await Promise.all([
          window.electron.invoke('parties:list-customers'),
          window.electron.invoke('products:get-metadata'),
          window.electron.invoke('products:list'),
          window.electron.invoke('settings:get').catch(() => ({})),
          window.electron.invoke('pos:list-printers').catch(() => []),
        ]);

        const installedPrinters: Array<{ name: string; displayName: string; isDefault: boolean }> =
          printerList || [];
        setPrinters(installedPrinters);
        const savedPrinter =
          typeof window !== 'undefined'
            ? window.localStorage.getItem('pixenova:thermal_printer') || ''
            : '';
        const matchedSaved = installedPrinters.find((p) => p.name === savedPrinter)?.name;
        const matchedThermal = installedPrinters.find((p) =>
          /black\s*copper|bc-?85|pos-?80|pos80|thermal|80mm|receipt/i.test(p.name)
        )?.name;
        setSelectedPrinter(matchedSaved || matchedThermal || '');

        if (settings && Object.keys(settings).length > 0) {
          setCompanyInfo({
            name: settings['company:name'] || '1000 AXE PIZZA',
            address: settings['company:address'] || 'Qasimabad, Hyderabad',
            phone: settings['company:phone'] || '0313-3008008 | 0315-5599215 | 0302-2106994',
            email: settings['company:email'] || 'orders@1000axepizza.pk',
            terms: settings['invoice:terms'] || 'Thank you for ordering from 1000 AXE PIZZA! Please visit again.',
          });
        }

        const loadedCustomers: Customer[] = customerList || [];
        setCustomers(loadedCustomers);
        setProducts(productList || []);

        if (loadedCustomers.length > 0) {
          const takeaway = loadedCustomers.find((c) =>
            c.name.toLowerCase().includes('takeaway')
          );
          setCustomerId((prev) => prev || takeaway?.id || loadedCustomers[0].id);
        }

        if (meta?.warehouses?.length > 0) {
          setWarehouseId(meta.warehouses[0].id);
        }
      }
    } catch (err) {
      console.error('POS Loading Error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPOSMeta();
  }, [user]);

  const isPizzaStyleProduct = (prod: Product) => {
    return prod.category?.name === 'Pizza Crust & Sizes' || prod.sku.startsWith('PZ-');
  };

  const isDealProduct = (prod: Product) => {
    const desc = (prod.description || '').toLowerCase();
    return (
      prod.category?.name === 'Special Deals' ||
      prod.category?.name === 'Double Feast Meal' ||
      Boolean(prod.category?.name?.toLowerCase().includes('deal')) ||
      prod.name.toLowerCase().includes('deal') ||
      prod.sku.startsWith('DEAL-') ||
      prod.sku.startsWith('DFM-') ||
      (desc.includes(',') && (desc.includes('pizza') || desc.includes('drink') || desc.includes('coldrink')))
    );
  };

  const parseDealItems = (prod: Product): DealItemConfig[] => {
    const isDoubleFeast =
      prod.sku.startsWith('DFM-') || prod.category?.name === 'Double Feast Meal';

    const rawParts = isDoubleFeast
      ? [prod.name.split(' - ')[1]?.trim() || prod.name]
      : prod.description
        ? prod.description.split(',').map((s) => s.trim()).filter(Boolean)
        : [prod.name];

    return rawParts.map((rawLabel) => {
      const label = rawLabel.replace(/^(\d+)\s+(?=\d+\s+)/, '');
      const qtyMatch = label.match(/^(\d+)\s+/);
      const qty = qtyMatch ? parseInt(qtyMatch[1], 10) : 1;
      const isRoll = /\broll\b/i.test(label);
      const isPizza = !isRoll && /\bpizza\b/i.test(label);
      const isDrink = /\bdrink\b/i.test(label);
      const kind: 'pizza' | 'drink' | 'fixed' = isPizza
        ? 'pizza'
        : isDrink
          ? 'drink'
          : 'fixed';
      const count = kind === 'fixed' ? 0 : qty;
      return {
        label,
        kind,
        count,
        selections: Array(count).fill(''),
      };
    });
  };

  const handleProductClick = (prod: Product) => {
    if (isPizzaStyleProduct(prod) || prod.name.toLowerCase().startsWith('cold drink')) {
      setFlavourModal({ open: true, product: prod });
      return;
    }
    if (isDealProduct(prod)) {
      const parsedItems = parseDealItems(prod);
      const firstConfigurableIdx = parsedItems.findIndex((item) => item.kind !== 'fixed');
      setDealModal({
        open: true,
        product: prod,
        items: parsedItems,
        activeItemIdx: firstConfigurableIdx > -1 ? firstConfigurableIdx : 0,
        activeSlotIdx: 0,
      });
      return;
    }
    addProductToPOS(prod);
  };

  const addProductToPOS = (prod: Product, flavour?: string) => {
    const cartKey = flavour ? `${prod.id}::${flavour}` : prod.id;
    const displayName = flavour ? `${prod.name} - ${flavour}` : prod.name;
    const existingIdx = items.findIndex((item) => item.cartKey === cartKey);
    const totalUsedForProd = items
      .filter((item) => item.productId === prod.id)
      .reduce((sum, item) => sum + item.quantity, 0);

    if (totalUsedForProd + 1 > prod.currentStock) {
      alert(`Insufficient stock. Only ${prod.currentStock} units available for ${prod.name}`);
      return;
    }

    if (existingIdx > -1) {
      const updated = [...items];
      const item = updated[existingIdx];

      const qty = item.quantity + 1;
      const baseVal = qty * item.wholesalePrice;
      const tax = baseVal * (item.taxPercentage / 100);

      updated[existingIdx] = {
        ...item,
        quantity: qty,
        taxAmount: tax,
        total: baseVal - item.discount,
      };
      setItems(updated);
    } else {
      const qty = 1;
      const baseVal = qty * prod.wholesalePrice;
      const tax = baseVal * (prod.taxPercentage / 100);

      const newItem: SalesLineItem = {
        cartKey,
        productId: prod.id,
        name: displayName,
        flavour,
        sku: prod.sku,
        barcode: prod.barcode,
        quantity: qty,
        wholesalePrice: prod.wholesalePrice,
        taxPercentage: prod.taxPercentage,
        discount: 0,
        taxAmount: tax,
        total: baseVal,
        unitName: prod.unit?.name || 'Pcs',
        currentStock: prod.currentStock,
      };
      setItems([...items, newItem]);
    }
    setProductSearch('');
    setShowResults(false);
  };

  const handleUpdateItemField = (index: number, field: keyof SalesLineItem, val: number) => {
    const updated = [...items];
    const item = { ...updated[index], [field]: val };

    const qty = field === 'quantity' ? val : item.quantity;
    const price = field === 'wholesalePrice' ? val : item.wholesalePrice;
    const discount = field === 'discount' ? val : item.discount;
    
    // Safety check on quantity against stock
    if (field === 'quantity' && val > item.currentStock) {
      alert(`Cannot sell more than available stock (${item.currentStock} units).`);
      return;
    }

    const baseVal = qty * price;
    const tax = baseVal * (item.taxPercentage / 100);

    updated[index] = {
      ...item,
      quantity: qty,
      wholesalePrice: price,
      discount,
      taxAmount: tax,
      total: baseVal - discount,
    };
    setItems(updated);
  };

  const handleRemoveItem = (index: number) => {
    setItems(items.filter((_, i) => i !== index));
  };

  // Pricing calculations
  const totalSubtotal = items.reduce((sum, item) => sum + (item.quantity * item.wholesalePrice), 0);
  const itemDiscounts = items.reduce((sum, item) => sum + item.discount, 0);
  const totalTax = items.reduce((sum, item) => sum + item.taxAmount, 0);
  const maxInvoiceDiscount = Math.max(0, totalSubtotal - itemDiscounts + totalTax);
  const parsedInvoiceDiscount = Math.min(
    maxInvoiceDiscount,
    Math.max(0, parseFloat(invoiceDiscount) || 0)
  );
  const totalDiscount = itemDiscounts + parsedInvoiceDiscount;
  const grandTotal = Math.max(0, totalSubtotal - totalDiscount + totalTax);
  const dueAmount = grandTotal - paidAmount;

  const handleFullPayment = () => {
    setPaidAmount(grandTotal);
  };

  // Submit / POS Checkout
  const handleCheckout = async () => {
    if (!customerId) {
      setErrorMsg('Please select a customer / order type for this sale.');
      return;
    }
    if (items.length === 0) {
      setErrorMsg('Please add products to checkout.');
      return;
    }

    setCheckingOut(true);
    setErrorMsg(null);

    const flavourSummary = items
      .filter((item) => item.flavour)
      .map((item) => `${item.name} x${item.quantity}`)
      .join(', ');

    const payload = {
      userId: user?.id,
      customerId,
      invoiceDate,
      warehouseId,
      discount: totalDiscount,
      taxAmount: totalTax,
      grandTotal,
      paidAmount,
      dueAmount,
      paymentMethod,
      notes: flavourSummary,
      items: items.map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
        wholesalePrice: item.wholesalePrice,
        discount: item.discount,
        taxAmount: item.taxAmount,
        total: item.total,
      })),
    };

    try {
      if (typeof window !== 'undefined' && window.electron) {
        const res = await window.electron.invoke('sales:create', payload);
        if (res.success) {
          setPrintModal({ open: true, invoiceId: res.invoiceNumber });
        } else {
          setErrorMsg(res.error || 'Failed to complete checkout.');
        }
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Error processing sales checkout.');
    } finally {
      setCheckingOut(false);
    }
  };

  const handlePrintReceipt = async () => {
    const printContent = document.getElementById('printable-receipt-area');
    if (!printContent) return;

    setPrintingThermal(true);
    setPrintFeedback(null);
    try {
      if (typeof window !== 'undefined' && window.electron) {
        const res = await window.electron.invoke('pos:print-thermal', {
          htmlContent: printContent.innerHTML,
          deviceName: selectedPrinter || undefined,
        });
        if (res?.success) {
          setPrintFeedback({
            type: 'success',
            message: `Printed 80mm receipt (${res.printedTo || 'Thermal Printer'}).`,
          });
        } else {
          setPrintFeedback({
            type: 'error',
            message: res?.error || 'Could not print receipt. Check USB printer connection/driver.',
          });
        }
      }
    } catch (err: any) {
      setPrintFeedback({
        type: 'error',
        message: err?.message || 'Thermal print failed.',
      });
    } finally {
      setPrintingThermal(false);
    }
  };

  const handleClosePrintModal = () => {
    setPrintModal({ open: false, invoiceId: null });
    setPrintFeedback(null);
    setItems([]); // Clear cart
    setPaidAmount(0);
    setInvoiceDiscount('');
    loadPOSMeta(); // Refresh stocks list
  };

  const availableFlavours = React.useMemo(() => {
    const dbFlavours = products
      .filter((p) => p.category?.name === 'Pizza Flavours' || p.sku.startsWith('FLV-'))
      .map((p) => p.name.replace(/^Pizza Flavour:\s*/i, '').trim())
      .filter(Boolean);

    const existingLower = new Set(PIZZA_FLAVOURS.map((f) => f.name.toLowerCase()));
    const extraFlavours = dbFlavours
      .filter((name) => !existingLower.has(name.toLowerCase()))
      .map((name) => ({ name }));

    return [...PIZZA_FLAVOURS, ...extraFlavours];
  }, [products]);

  const [selectedPosCategory, setSelectedPosCategory] = useState<string | null>(null);

  const getPosCategoryName = (p: Product) =>
    p.name.toLowerCase().startsWith('special deal') ? 'Special Deals' : p.category?.name || 'Other';

  const displayedProducts = products.filter(
    (p) =>
      p.category?.name !== 'Pizza Flavours' &&
      !p.sku.startsWith('FLV-') &&
      (p.name.toLowerCase().includes(productSearch.toLowerCase()) ||
        p.sku.toLowerCase().includes(productSearch.toLowerCase()) ||
        p.barcode.includes(productSearch))
  );

  const posCategories = React.useMemo(() => {
    const map: Record<string, number> = {};
    displayedProducts.forEach((p) => {
      const cat = getPosCategoryName(p);
      map[cat] = (map[cat] || 0) + 1;
    });
    return Object.entries(map).sort((a, b) => a[0].localeCompare(b[0]));
  }, [displayedProducts]);

  const categoryProducts = selectedPosCategory
    ? displayedProducts.filter((p) => getPosCategoryName(p) === selectedPosCategory)
    : displayedProducts;

  const selectedCustomer = customers.find((c) => c.id === customerId);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-10 bg-slate-900/60 rounded-xl animate-pulse w-48" />
        <div className="h-96 bg-slate-900/40 rounded-2xl animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto h-[calc(100vh-3rem)] flex flex-col overflow-hidden">
      {/* Title & Till Alert */}
      <div className="flex justify-between items-center flex-shrink-0">
        <div className="flex items-center gap-3">
          <button
            onClick={() => router.push('/sales')}
            className="p-2 rounded-xl border border-slate-800 bg-slate-900/40 hover:bg-slate-900/80 text-slate-400 hover:text-slate-200 transition cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-indigo-100 to-slate-200">
              Sale Invoice
            </h1>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="bg-red-950/40 border border-red-800/40 rounded-xl p-4 text-xs text-red-200 flex items-center gap-2 flex-shrink-0">
          <AlertCircle className="w-5 h-5 text-red-400 flex-shrink-0" />
          <span className="font-semibold">{errorMsg}</span>
        </div>
      )}

      {/* POS Core Canvas split */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-3 gap-6 overflow-hidden">
        {/* Left Side: Product Grid Catalog & Search */}
        <div className="lg:col-span-2 flex flex-col space-y-4 overflow-hidden h-full">
          {/* Search Input */}
          <div className="flex-shrink-0">
            {/* General Catalog Search */}
            <div className="relative">
              <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Search className="h-4.5 w-4.5 text-slate-500" />
              </span>
              <input
                type="text"
                placeholder="Search menu items by Name/SKU..."
                value={productSearch}
                onChange={(e) => {
                  setProductSearch(e.target.value);
                }}
                className="w-full bg-slate-900/40 border border-slate-800 rounded-xl py-2.5 pl-9 pr-3 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          {/* Large Scrollable Grid of Categories / Products */}
          <div className="flex-1 bg-slate-900/40 border border-slate-800/80 rounded-2xl p-4 flex flex-col overflow-hidden shadow-xl min-h-0">
            <div className="flex justify-between items-center mb-3 flex-shrink-0 border-b border-slate-800 pb-2">
              <div className="flex items-center gap-2">
                {selectedPosCategory && !productSearch.trim() && (
                  <button
                    type="button"
                    onClick={() => setSelectedPosCategory(null)}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold transition"
                  >
                    ← Categories
                  </button>
                )}
                <span className="text-xs font-bold text-slate-200">
                  {productSearch.trim()
                    ? 'Search Results'
                    : selectedPosCategory
                    ? selectedPosCategory
                    : 'Main Categories'}
                </span>
              </div>
              <span className="text-[10px] text-slate-500 font-mono font-bold">
                {!productSearch.trim() && !selectedPosCategory
                  ? `${posCategories.length} Categories`
                  : `${categoryProducts.length} Items Matching`}
              </span>
            </div>

            {!productSearch.trim() && !selectedPosCategory ? (
              <div className="flex-1 overflow-y-auto grid grid-cols-2 md:grid-cols-3 gap-4 pr-1">
                {posCategories.map(([catName, count]) => (
                  <button
                    key={catName}
                    type="button"
                    onClick={() => setSelectedPosCategory(catName)}
                    className="text-left p-5 rounded-2xl border border-slate-800 bg-slate-950/40 hover:bg-slate-950 transition flex flex-col justify-between h-36 cursor-pointer group hover:border-indigo-500/50"
                  >
                    <div>
                      <h4 className="font-extrabold text-[16px] text-slate-100 line-clamp-2 leading-snug group-hover:text-indigo-400 transition">
                        {catName}
                      </h4>
                    </div>
                    <div className="flex justify-between items-center w-full mt-2 pt-2 border-t border-slate-800/40">
                      <span className="text-[12px] font-bold text-indigo-400 font-mono">
                        {count} Items
                      </span>
                      <span className="text-[11px] text-slate-400 group-hover:text-indigo-300">
                        Open →
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto grid grid-cols-2 md:grid-cols-3 gap-4 pr-1">
                {categoryProducts.map((p) => {
                const isOutOfStock = p.currentStock <= 0;
                const isPizza = isPizzaStyleProduct(p);
                const isDeal = isDealProduct(p);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleProductClick(p)}
                    disabled={isOutOfStock}
                    className="text-left p-5 rounded-2xl border border-slate-800 bg-slate-950/40 hover:bg-slate-950 transition flex flex-col justify-between h-36 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed group hover:border-indigo-500/50"
                  >
                    <div>
                      <h4 className="font-extrabold text-[15px] text-slate-200 line-clamp-2 leading-snug group-hover:text-indigo-400 transition">
                        {p.name}
                      </h4>
                      <span className="text-[10px] text-slate-500 uppercase mt-1 block font-mono">
                        {p.sku}
                      </span>
                    </div>

                    <div className="flex justify-between items-center w-full mt-2 pt-2 border-t border-slate-800/40">
                      <span className="text-[13px] font-black text-emerald-500 font-mono">
                        PKR {p.wholesalePrice.toFixed(2)}
                      </span>
                      {isOutOfStock ? (
                        <span className="text-[8px] font-extrabold px-2 py-0.5 rounded font-mono bg-rose-950/40 text-rose-400 border border-rose-900/20">
                          Out of Stock
                        </span>
                      ) : isPizza ? (
                        <span className="text-[8px] font-extrabold px-2 py-0.5 rounded font-mono bg-indigo-950/40 text-indigo-400 border border-indigo-900/30">
                          Pick Flavour
                        </span>
                      ) : isDeal ? (
                        <span className="text-[8px] font-extrabold px-2 py-0.5 rounded font-mono bg-amber-950/40 text-amber-400 border border-amber-900/30">
                          View Items
                        </span>
                      ) : null}
                    </div>
                  </button>
                );
              })}
              {categoryProducts.length === 0 && (
                <div className="col-span-full py-16 text-center text-slate-500 text-xs">
                  No products matched the search key.
                </div>
              )}
            </div>
            )}
          </div>
        </div>

        {/* Right Side: Cart list + Order Dispatch Checkout Panel */}
        <div className="bg-slate-900/40 border border-slate-800/80 backdrop-blur-md rounded-2xl p-4 shadow-xl flex flex-col overflow-hidden h-full">
          {/* Section 1: Cart Items List (flexible top part) */}
          <div className="flex-1 flex flex-col overflow-hidden min-h-0 border-b border-slate-800/60 pb-4 mb-4">
            <div className="flex justify-between items-center mb-3 flex-shrink-0">
              <div className="flex items-center gap-2">
                <ShoppingCart className="w-4 h-4 text-indigo-400 animate-pulse" />
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-200">
                  Order Receipt
                </h3>
              </div>
              <span className="text-[10px] bg-slate-950 text-indigo-400 px-2 py-0.5 rounded font-bold">
                {items.length} Items
              </span>
            </div>

            {/* Scrollable Receipt stack */}
            <div className="flex-1 overflow-y-auto space-y-3 pr-1 min-h-0">
              {items.length > 0 ? (
                items.map((item, idx) => (
                  <div
                    key={item.cartKey}
                    className="p-3 bg-slate-950/60 border border-slate-800 rounded-xl space-y-2 hover:border-slate-700 transition"
                  >
                    <div className="flex justify-between items-start gap-1">
                      <div className="flex-1 min-w-0">
                        <h4 className="font-extrabold text-[11px] text-slate-200 line-clamp-1 leading-snug">
                          {item.name}
                        </h4>
                        <span className="text-[8px] text-slate-500 block uppercase font-mono">
                          {item.sku}
                        </span>
                      </div>
                      <button
                        onClick={() => handleRemoveItem(idx)}
                        className="text-slate-500 hover:text-rose-400 p-0.5 transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-1 pt-1.5 border-t border-slate-800/20">
                      {/* Qty edit */}
                      <div className="flex items-center gap-1">
                        <span className="text-[8px] text-slate-500 font-bold uppercase">Qty:</span>
                        <div className="flex items-center bg-slate-900 border border-slate-800 rounded overflow-hidden">
                          <button
                            type="button"
                            onClick={() => {
                              const newQty = Math.max(1, item.quantity - 1);
                              handleUpdateItemField(idx, 'quantity', newQty);
                            }}
                            className="px-1.5 py-1 text-slate-400 hover:text-rose-500 hover:bg-slate-800/50 transition cursor-pointer select-none"
                          >
                            <Minus className="w-2.5 h-2.5" />
                          </button>
                          <input
                            type="number"
                            min="1"
                            max={item.currentStock}
                            value={item.quantity}
                            onChange={(e) => {
                              const val = parseInt(e.target.value, 10);
                              if (!isNaN(val)) {
                                handleUpdateItemField(
                                  idx,
                                  'quantity',
                                  Math.min(item.currentStock, Math.max(1, val))
                                );
                              }
                            }}
                            className="w-8 bg-transparent text-center text-[10px] font-bold text-slate-200 focus:outline-none border-x border-slate-800/40 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const newQty = Math.min(item.currentStock, item.quantity + 1);
                              handleUpdateItemField(idx, 'quantity', newQty);
                            }}
                            className="px-1.5 py-1 text-slate-400 hover:text-emerald-500 hover:bg-slate-800/50 transition cursor-pointer select-none"
                          >
                            <Plus className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      </div>

                      {/* Price edit */}
                      <div className="flex items-center gap-1">
                        <span className="text-[8px] text-slate-500 font-bold uppercase">Price:</span>
                        <input
                          type="number"
                          step="0.01"
                          value={item.wholesalePrice}
                          readOnly
                          disabled
                          className="w-16 bg-slate-900/50 border border-slate-800 rounded py-0.5 px-1 text-center text-[10px] font-bold text-emerald-400 opacity-80 cursor-not-allowed focus:outline-none"
                        />
                      </div>

                      {/* Total */}
                      <div className="text-right text-[10px] font-black text-slate-200 font-mono">
                        PKR {item.total.toFixed(2)}
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <div className="h-full flex flex-col items-center justify-center text-center text-slate-500 text-[11px] py-12">
                  <ShoppingCart className="w-8 h-8 text-slate-700 mb-2" />
                  <span>Click products on the left to build order receipt</span>
                </div>
              )}
            </div>
          </div>

          {/* Section 2: Order Dispatch details + calculations (fixed bottom part) */}
          <div className="space-y-4 flex-shrink-0 overflow-y-auto max-h-[50%] pr-1">
            {/* Customer Select */}
            <div className="space-y-1">
              <label className="text-[9px] font-bold uppercase tracking-wider text-slate-400 px-1">
                Order Type / Customer *
              </label>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl py-2 px-3 text-[11px] text-slate-200 focus:outline-none"
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              {selectedCustomer && (
                <div className="text-[9px] text-indigo-400 font-bold px-1 mt-0.5">
                  Credit Limit: PKR {selectedCustomer.creditLimit.toFixed(2)}
                </div>
              )}
            </div>

            {/* Payment Method */}
            <div className="space-y-1">
              <label className="text-[9px] font-bold uppercase tracking-wider text-slate-400 px-1">
                Payment Method
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl py-2 px-3 text-[11px] text-slate-200 focus:outline-none font-bold"
              >
                <option value="CASH">CASH TRANSACTION</option>
                <option value="CREDIT">CREDIT ACCOUNT (A/R)</option>
                <option value="PARTIAL">PARTIAL PAYMENT DEPOSIT</option>
              </select>
            </div>

            {/* Calculations Summary */}
            <div className="border-t border-slate-800 pt-3.5 space-y-2 text-[11px] font-medium text-slate-400">
              <div className="flex justify-between">
                <span>Subtotal:</span>
                <span className="font-mono">PKR {totalSubtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between items-center text-rose-400">
                <span>Discount (PKR):</span>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[10px]">-PKR</span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    placeholder="0"
                    value={invoiceDiscount}
                    onChange={(e) => setInvoiceDiscount(e.target.value)}
                    className="w-24 bg-slate-950 border border-slate-800 rounded-lg py-1 px-2 text-right font-mono text-[11px] font-bold text-rose-400 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>
              <div className="flex justify-between">
                <span>Tax:</span>
                <span className="font-mono">+PKR {totalTax.toFixed(2)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-800 pt-2 text-xs font-black text-slate-100">
                <span>Grand Total:</span>
                <span className="text-emerald-400 font-mono text-sm">PKR {grandTotal.toFixed(2)}</span>
              </div>

              {paymentMethod === 'PARTIAL' && (
                <div className="space-y-1.5 pt-1.5 border-t border-slate-800/40">
                  <div className="flex justify-between items-center">
                    <span className="text-[9px] font-bold uppercase text-slate-400">Amount Received (PKR):</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max={grandTotal}
                      value={paidAmount}
                      onChange={(e) => setPaidAmount(parseFloat(e.target.value) || 0)}
                      className="w-20 bg-slate-950 border border-slate-800 rounded py-0.5 px-1.5 text-right font-mono text-[10px] font-bold text-slate-200 focus:outline-none"
                    />
                  </div>
                  <div className="flex justify-between text-[10px] text-rose-400 font-bold">
                    <span>Due Balance:</span>
                    <span className="font-mono">PKR {dueAmount.toFixed(2)}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Action buttons */}
            <button
              onClick={handleCheckout}
              disabled={checkingOut}
              className="w-full mt-2 bg-gradient-to-r from-indigo-500 to-emerald-500 hover:from-indigo-600 hover:to-emerald-600 text-white rounded-xl py-3 font-bold text-xs shadow-lg shadow-indigo-500/10 hover:shadow-indigo-500/20 transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {checkingOut ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Processing...</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>Save & Print Invoice</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* POS Receipt & A4 Invoice Print Modal Overlay */}
      <AnimatePresence>
        {printModal.open && printModal.invoiceId && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overflow-y-auto">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-xl bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl flex flex-col max-h-[90vh]"
            >
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-slate-800 pb-3 gap-3 flex-shrink-0">
                <div className="text-left">
                  <h3 className="font-extrabold text-sm text-slate-200">80mm Thermal Receipt</h3>
                  <p className="text-[10px] text-slate-500 font-mono">Bill #: {printModal.invoiceId}</p>
                </div>

                <div className="flex items-center gap-2 flex-shrink-0 ml-auto sm:ml-0">
                  <button
                    onClick={handlePrintReceipt}
                    disabled={printingThermal}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl px-4 py-2 font-bold text-xs transition flex items-center gap-1.5 cursor-pointer shadow disabled:opacity-50"
                  >
                    {printingThermal ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <Printer className="w-4 h-4" />
                    )}
                    <span>{printingThermal ? 'Printing...' : 'Print 80mm Receipt'}</span>
                  </button>
                  <button
                    onClick={handleClosePrintModal}
                    className="text-slate-400 hover:text-slate-200 cursor-pointer p-1"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* 80mm Printer Selection Bar */}
              <div className="mt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-950/60 border border-slate-800 rounded-xl p-2.5 flex-shrink-0">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">
                  Printer (80mm):
                </span>
                <select
                  value={selectedPrinter}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedPrinter(val);
                    if (typeof window !== 'undefined') {
                      window.localStorage.setItem('pixenova:thermal_printer', val);
                    }
                  }}
                  className="flex-1 bg-slate-900 border border-slate-800 rounded-lg py-1.5 px-2.5 text-[11px] font-semibold text-slate-200 focus:outline-none"
                >
                  <option value="">Auto-Detect Thermal / System Print Dialog</option>
                  {printers.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.displayName} {p.isDefault ? '(Default)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              {printFeedback && (
                <div
                  className={`mt-2.5 rounded-xl px-3 py-2 text-[11px] font-semibold flex-shrink-0 border ${
                    printFeedback.type === 'success'
                      ? 'bg-emerald-950/40 border-emerald-800/50 text-emerald-300'
                      : 'bg-rose-950/40 border-rose-800/50 text-rose-300'
                  }`}
                >
                  {printFeedback.message}
                </div>
              )}

              {/* Thermal Receipt Body */}
              <div className="flex-1 overflow-y-auto py-5 px-2 bg-slate-950/40 rounded-2xl mt-3 min-h-0">
                <div
                  id="printable-receipt-area"
                  style={{ color: '#000000', backgroundColor: '#ffffff' }}
                  className="bg-white text-black p-4 rounded border border-slate-200 max-w-[80mm] mx-auto text-[10px] font-mono leading-tight shadow-inner text-left"
                >
                    <div className="text-center">
                      <img
                        src="/logo.jpg"
                        alt={companyInfo.name}
                        style={{ width: '120px', height: '120px', objectFit: 'contain', margin: '0 auto 4px auto', display: 'block', borderRadius: '6px' }}
                      />
                      <div style={{ fontStyle: 'italic', fontWeight: 900, fontSize: '10px', letterSpacing: '0.8px', color: '#000000', textTransform: 'uppercase', marginBottom: '2px' }}>
                        TASTE THE RUSH
                      </div>
                      <h2 className="text-xs font-black uppercase tracking-wider">{companyInfo.name}</h2>
                      <div className="text-[9px] mt-0.5">
                        {companyInfo.address}<br />
                        Phone: {companyInfo.phone}
                      </div>
                    </div>
                    
                    <hr className="border-t border-dashed border-black my-2" />
                    
                    <table className="w-full text-[9px] border-none text-black">
                      <tbody>
                        <tr>
                          <td>Cashier:</td>
                          <td className="text-right">{user?.name}</td>
                        </tr>
                        <tr>
                          <td>Bill Num:</td>
                          <td className="text-right font-bold">{printModal.invoiceId}</td>
                        </tr>
                        <tr>
                          <td>Date / Time:</td>
                          <td className="text-right">{new Date().toLocaleString()}</td>
                        </tr>
                        <tr>
                          <td>Order Type:</td>
                          <td className="text-right">{selectedCustomer?.name || 'Takeaway'}</td>
                        </tr>
                      </tbody>
                    </table>

                    <hr className="border-t border-dashed border-black my-2" />

                    <table className="w-full text-[9px] border-none text-black">
                      <thead>
                        <tr className="font-bold border-b border-dashed border-black">
                          <td className="pb-1 text-left">Item</td>
                          <td className="pb-1 text-center w-8">Qty</td>
                          <td className="pb-1 text-right w-12">Rate</td>
                          <td className="pb-1 text-right w-14">Total</td>
                        </tr>
                      </thead>
                      <tbody>
                        {items.map((item) => (
                          <tr key={item.cartKey}>
                            <td className="py-1">{item.name}</td>
                            <td className="py-1 text-center">{item.quantity}</td>
                            <td className="py-1 text-right">{item.wholesalePrice.toFixed(0)}</td>
                            <td className="py-1 text-right font-bold">{item.total.toFixed(0)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    <hr className="border-t border-dashed border-black my-2" />

                    <table className="w-full text-[9px] border-none text-black">
                      <tbody>
                        <tr>
                          <td>Subtotal:</td>
                          <td className="text-right">Rs. {totalSubtotal.toFixed(0)}</td>
                        </tr>
                        {totalDiscount > 0 && (
                          <tr>
                            <td>Discount:</td>
                            <td className="text-right">-Rs. {totalDiscount.toFixed(0)}</td>
                          </tr>
                        )}
                        {totalTax > 0 && (
                          <tr>
                            <td>Tax:</td>
                            <td className="text-right">+Rs. {totalTax.toFixed(0)}</td>
                          </tr>
                        )}
                        <tr className="font-black border-t border-dashed border-black text-[11px]">
                          <td className="pt-1">GRAND TOTAL:</td>
                          <td className="pt-1 text-right">Rs. {grandTotal.toFixed(0)}</td>
                        </tr>
                        {paidAmount > 0 && (
                          <>
                            <tr>
                              <td>Paid:</td>
                              <td className="text-right">Rs. {paidAmount.toFixed(0)}</td>
                            </tr>
                            <tr className="font-bold">
                              <td>Balance Due:</td>
                              <td className="text-right">Rs. {dueAmount.toFixed(0)}</td>
                            </tr>
                          </>
                        )}
                      </tbody>
                    </table>

                    <hr className="border-t border-dashed border-black my-2" />

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '8px', fontSize: '8px', color: '#000000' }}>
                      <div style={{ textAlign: 'left', flex: 1 }}>
                        <div style={{ fontWeight: 'bold', marginBottom: '2px' }}>*** Thank you! ***</div>
                        <div>{companyInfo.terms}</div>
                      </div>
                      <img
                        src="/qr.jpg"
                        alt="Scan QR"
                        style={{ width: '58px', height: '58px', objectFit: 'contain', borderRadius: '4px', flexShrink: 0 }}
                      />
                    </div>
                  </div>
              </div>

              {/* Action buttons */}
              <div className="flex gap-3 mt-4 flex-shrink-0">
                <button
                  onClick={handleClosePrintModal}
                  className="flex-1 bg-slate-950 border border-slate-800 hover:border-slate-700 text-slate-400 rounded-xl py-2.5 font-bold text-xs transition cursor-pointer text-center"
                >
                  Start New Session
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Pizza Flavour Picker Modal */}
      <AnimatePresence>
        {flavourModal.open && flavourModal.product && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl space-y-5 max-h-[88vh] flex flex-col text-left"
            >
              <div className="flex justify-between items-start border-b border-slate-800 pb-4 flex-shrink-0">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-400">
                    {flavourModal.product.name.toLowerCase().startsWith('cold drink')
                      ? 'Cold Drink Flavours'
                      : 'Extreme Pizza Flavours'}
                  </span>
                  <h3 className="font-extrabold text-lg text-slate-100 mt-0.5">
                    {flavourModal.product.name}
                  </h3>
                  <p className="text-xs font-bold text-emerald-400 font-mono mt-0.5">
                    PKR {flavourModal.product.wholesalePrice.toFixed(2)} — Select a flavour to add
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setFlavourModal({ open: false, product: null })}
                  className="text-slate-400 hover:text-slate-200 p-1 rounded-lg hover:bg-slate-800/60 transition cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 overflow-y-auto pr-1 min-h-0">
                {(flavourModal.product.name.toLowerCase().startsWith('cold drink')
                  ? [
                      { name: 'Pepsi', category: 'Cold Drink' },
                      { name: 'Mirinda', category: 'Cold Drink' },
                      { name: 'Coke', category: 'Cold Drink' },
                      { name: '7Up', category: 'Cold Drink' },
                    ]
                  : availableFlavours
                ).map((flavour) => (
                  <button
                    key={flavour.name}
                    type="button"
                    onClick={() => {
                      if (flavourModal.product) {
                        addProductToPOS(flavourModal.product, flavour.name);
                      }
                      setFlavourModal({ open: false, product: null });
                    }}
                    className="p-3.5 rounded-2xl border border-slate-800 bg-slate-950/60 hover:bg-indigo-950/40 hover:border-indigo-500/60 transition text-left flex items-center justify-between gap-2 cursor-pointer group"
                  >
                    <span className="font-bold text-xs text-slate-200 group-hover:text-indigo-300 transition">
                      {flavour.name}
                    </span>
                    {flavour.spice === 'spicy' && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-950/60 text-rose-400 border border-rose-800/40 font-bold flex-shrink-0">
                        Spicy
                      </span>
                    )}
                    {flavour.spice === 'mild' && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-950/60 text-emerald-400 border border-emerald-800/40 font-bold flex-shrink-0">
                        Mild
                      </span>
                    )}
                  </button>
                ))}
              </div>

              <div className="flex justify-end pt-2 border-t border-slate-800 flex-shrink-0">
                <button
                  type="button"
                  onClick={() => setFlavourModal({ open: false, product: null })}
                  className="px-5 py-2.5 rounded-xl border border-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-950 font-bold text-xs transition cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Deal Items Details Modal */}
      <AnimatePresence>
        {dealModal.open && dealModal.product && (() => {
          const activeDealItem = dealModal.items[dealModal.activeItemIdx];
          const closeDealModal = () =>
            setDealModal({
              open: false,
              product: null,
              items: [],
              activeItemIdx: 0,
              activeSlotIdx: 0,
            });

          const handleSelectDealSlotOption = (optionName: string) => {
            setDealModal((prev) => {
              const updatedItems = prev.items.map((item, idx) => {
                if (idx !== prev.activeItemIdx) return item;
                const nextSelections = [...item.selections];
                nextSelections[prev.activeSlotIdx] = optionName;
                return { ...item, selections: nextSelections };
              });

              const currentItem = updatedItems[prev.activeItemIdx];
              let nextItemIdx = prev.activeItemIdx;
              let nextSlotIdx = prev.activeSlotIdx;

              if (currentItem) {
                const nextEmptyInCurrent = currentItem.selections.findIndex((s) => !s);
                if (nextEmptyInCurrent !== -1) {
                  nextSlotIdx = nextEmptyInCurrent;
                } else if (prev.activeSlotIdx + 1 < currentItem.count) {
                  nextSlotIdx = prev.activeSlotIdx + 1;
                } else {
                  const nextUnfinishedItem = updatedItems.findIndex(
                    (it, i) => i > prev.activeItemIdx && it.kind !== 'fixed' && it.selections.some((s) => !s)
                  );
                  if (nextUnfinishedItem !== -1) {
                    nextItemIdx = nextUnfinishedItem;
                    nextSlotIdx = Math.max(
                      0,
                      updatedItems[nextUnfinishedItem].selections.findIndex((s) => !s)
                    );
                  }
                }
              }

              return {
                ...prev,
                items: updatedItems,
                activeItemIdx: nextItemIdx,
                activeSlotIdx: nextSlotIdx,
              };
            });
          };

          const dealSummary = dealModal.items
            .map((item) => {
              const chosen = item.selections.filter(Boolean);
              if (chosen.length === 0) return null;
              return `${item.label}: ${chosen.join(', ')}`;
            })
            .filter(Boolean)
            .join(' | ');

          return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
              <motion.div
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl space-y-5 max-h-[90vh] flex flex-col text-left"
              >
                <div className="flex justify-between items-start border-b border-slate-800 pb-4 flex-shrink-0">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                      {dealModal.product.category?.name || 'Special Deal'}
                    </span>
                    <h3 className="font-extrabold text-lg text-slate-100 mt-0.5">
                      {dealModal.product.name}
                    </h3>
                    <p className="text-xs font-bold text-emerald-400 font-mono mt-0.5">
                      PKR {dealModal.product.wholesalePrice.toFixed(2)} — Click an item below to select flavours
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={closeDealModal}
                    className="text-slate-400 hover:text-slate-200 p-1 rounded-lg hover:bg-slate-800/60 transition cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="space-y-4 overflow-y-auto pr-1 min-h-0">
                  {/* Clickable Deal Items */}
                  <div className="space-y-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                      Items Included in This Deal
                    </span>
                    <div className="space-y-2">
                      {dealModal.items.map((dealItem, idx) => {
                        const isConfigurable = dealItem.kind !== 'fixed';
                        const isActive = idx === dealModal.activeItemIdx && isConfigurable;
                        const filledCount = dealItem.selections.filter(Boolean).length;
                        const isComplete = isConfigurable && filledCount === dealItem.count;

                        return (
                          <button
                            key={idx}
                            type="button"
                            disabled={!isConfigurable}
                            onClick={() => {
                              if (!isConfigurable) return;
                              const firstEmpty = dealItem.selections.findIndex((s) => !s);
                              setDealModal((prev) => ({
                                ...prev,
                                activeItemIdx: idx,
                                activeSlotIdx: firstEmpty !== -1 ? firstEmpty : 0,
                              }));
                            }}
                            className={`w-full flex items-center justify-between gap-3 p-3 rounded-2xl border transition text-left ${
                              isActive
                                ? 'border-indigo-500 bg-indigo-950/30 ring-2 ring-indigo-500/20 cursor-pointer'
                                : isConfigurable
                                  ? 'border-slate-800 bg-slate-950/60 hover:border-slate-700 cursor-pointer'
                                  : 'border-slate-800/60 bg-slate-950/30 opacity-80 cursor-default'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span
                                className={`w-6 h-6 rounded-full text-[11px] font-extrabold flex items-center justify-center flex-shrink-0 border ${
                                  isComplete
                                    ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-400'
                                    : isActive
                                      ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-300'
                                      : 'bg-amber-500/15 border-amber-500/30 text-amber-400'
                                }`}
                              >
                                {idx + 1}
                              </span>
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-slate-200">{dealItem.label}</div>
                              </div>
                            </div>

                            {isConfigurable ? (
                              <span
                                className={`text-[10px] font-extrabold px-2.5 py-1 rounded-lg border flex-shrink-0 ${
                                  isComplete
                                    ? 'bg-emerald-950/50 border-emerald-800/50 text-emerald-400'
                                    : isActive
                                      ? 'bg-indigo-950/60 border-indigo-700/60 text-indigo-300'
                                      : 'bg-slate-900 border-slate-800 text-slate-400'
                                }`}
                              >
                                {filledCount}/{dealItem.count} Selected
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-500 flex-shrink-0">
                                Included
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Active Deal Item Flavour Picker */}
                  {activeDealItem && activeDealItem.kind === 'pizza' && (
                    <div className="space-y-3 pt-3 border-t border-slate-800/60">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-400">
                          Select Flavour for {activeDealItem.label}
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {activeDealItem.selections.map((sel, sIdx) => {
                            const isCurrentSlot = sIdx === dealModal.activeSlotIdx;
                            return (
                              <button
                                key={sIdx}
                                type="button"
                                onClick={() =>
                                  setDealModal((prev) => ({ ...prev, activeSlotIdx: sIdx }))
                                }
                                className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold transition cursor-pointer ${
                                  isCurrentSlot
                                    ? 'bg-indigo-500/20 border-indigo-500 text-indigo-300'
                                    : sel
                                      ? 'bg-emerald-950/40 border-emerald-800/50 text-emerald-300'
                                      : 'bg-slate-950 border-slate-800 text-slate-400'
                                }`}
                              >
                                Pizza {sIdx + 1}: {sel || 'Choose...'}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {availableFlavours.map((flavour) => {
                          const isSelectedInSlot =
                            activeDealItem.selections[dealModal.activeSlotIdx] === flavour.name;
                          return (
                            <button
                              key={flavour.name}
                              type="button"
                              onClick={() => handleSelectDealSlotOption(flavour.name)}
                              className={`p-2.5 rounded-xl border text-left flex items-center justify-between gap-1.5 transition cursor-pointer ${
                                isSelectedInSlot
                                  ? 'bg-indigo-500/20 border-indigo-500 text-indigo-200'
                                  : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-indigo-500/50 hover:bg-indigo-950/30'
                              }`}
                            >
                              <span className="font-bold text-[11px] truncate">{flavour.name}</span>
                              {flavour.spice === 'spicy' && (
                                <span className="text-[9px] px-1.5 py-0.5 rounded bg-rose-950/60 text-rose-400 border border-rose-800/40 font-bold flex-shrink-0">
                                  Spicy
                                </span>
                              )}
                              {flavour.spice === 'mild' && (
                                <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-950/60 text-emerald-400 border border-emerald-800/40 font-bold flex-shrink-0">
                                  Mild
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {activeDealItem && activeDealItem.kind === 'drink' && (
                    <div className="space-y-3 pt-3 border-t border-slate-800/60">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-400">
                          Select Cold Drink Flavour for {activeDealItem.label}
                        </span>
                        {activeDealItem.count > 1 && (
                          <div className="flex flex-wrap gap-1.5">
                            {activeDealItem.selections.map((sel, sIdx) => (
                              <button
                                key={sIdx}
                                type="button"
                                onClick={() =>
                                  setDealModal((prev) => ({ ...prev, activeSlotIdx: sIdx }))
                                }
                                className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold transition cursor-pointer ${
                                  sIdx === dealModal.activeSlotIdx
                                    ? 'bg-cyan-500/20 border-cyan-500 text-cyan-300'
                                    : 'bg-slate-950 border-slate-800 text-slate-400'
                                }`}
                              >
                                Drink {sIdx + 1}: {sel || 'Choose...'}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        {COLD_DRINK_FLAVOURS.map((drink) => {
                          const isSelectedInSlot =
                            activeDealItem.selections[dealModal.activeSlotIdx] === drink;
                          return (
                            <button
                              key={drink}
                              type="button"
                              onClick={() => handleSelectDealSlotOption(drink)}
                              className={`p-3 rounded-xl border text-center font-extrabold text-xs transition cursor-pointer ${
                                isSelectedInSlot
                                  ? 'bg-cyan-500/20 border-cyan-500 text-cyan-200'
                                  : 'bg-slate-950/60 border-slate-800 text-slate-200 hover:border-cyan-500/50 hover:bg-cyan-950/30'
                              }`}
                            >
                              {drink}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex gap-3 pt-3 border-t border-slate-800 flex-shrink-0">
                  <button
                    type="button"
                    onClick={closeDealModal}
                    className="flex-1 px-5 py-2.5 rounded-xl border border-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-950 font-bold text-xs transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (dealModal.product) {
                        addProductToPOS(dealModal.product, dealSummary || undefined);
                      }
                      closeDealModal();
                    }}
                    className="flex-1 bg-gradient-to-r from-indigo-500 to-emerald-500 hover:from-indigo-600 hover:to-emerald-600 text-white rounded-xl py-2.5 font-bold text-xs transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Deal to Order</span>
                  </button>
                </div>
              </motion.div>
            </div>
          );
        })()}
      </AnimatePresence>
    </div>
  );
}
