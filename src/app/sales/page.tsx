'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search,
  PlusCircle,
  Eye,
  Printer,
  X,
  Coins,
  Receipt,
  Calendar,
  User,
  MapPin,
  CheckCircle,
  AlertTriangle
} from 'lucide-react';

interface SalesInvoice {
  id: string;
  invoiceDate: string;
  discount: number;
  taxAmount: number;
  grandTotal: number;
  paidAmount: number;
  dueAmount: number;
  paymentMethod: string;
  notes?: string;
  customer: {
    name: string;
    phone: string;
    address?: string;
  };
  warehouse: { name: string };
  items: Array<{
    id: string;
    productId: string;
    quantity: number;
    wholesalePrice: number;
    total: number;
    product: {
      name: string;
      sku: string;
      unit: { name: string };
    }
  }>;
}

export default function SalesHistoryPage() {
  const [invoices, setInvoices] = useState<SalesInvoice[]>([]);
  const [filteredInvoices, setFilteredInvoices] = useState<SalesInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeInvoice, setActiveInvoice] = useState<SalesInvoice | null>(null);
  const [printingThermal, setPrintingThermal] = useState(false);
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

  const loadInvoices = async () => {
    setLoading(true);
    try {
      if (typeof window !== 'undefined' && window.electron) {
        const [list, settings] = await Promise.all([
          window.electron.invoke('sales:list'),
          window.electron.invoke('settings:get').catch(() => ({})),
        ]);
        setInvoices(list || []);
        setFilteredInvoices(list || []);
        if (settings && Object.keys(settings).length > 0) {
          setCompanyInfo({
            name: settings['company:name'] || '1000 AXE PIZZA',
            address: settings['company:address'] || 'Qasimabad, Hyderabad',
            phone: settings['company:phone'] || '0313-3008008 | 0315-5599215 | 0302-2106994',
            email: settings['company:email'] || 'orders@1000axepizza.pk',
            terms: settings['invoice:terms'] || 'Thank you for ordering from 1000 AXE PIZZA! Please visit again.',
          });
        }
      }
    } catch (error) {
      console.error('Failed to load sales:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInvoices();
  }, []);

  useEffect(() => {
    let result = [...invoices];
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter(
        (inv) =>
          inv.id.toLowerCase().includes(q) ||
          inv.customer.name.toLowerCase().includes(q)
      );
    }
    setFilteredInvoices(result);
  }, [searchQuery, invoices]);

  const handlePrintThermalInvoice = async () => {
    const printContent = document.getElementById('printable-sales-receipt-area');
    if (!printContent) return;

    setPrintingThermal(true);
    try {
      if (typeof window !== 'undefined' && window.electron) {
        const savedPrinter =
          typeof window !== 'undefined'
            ? window.localStorage.getItem('pixenova:thermal_printer') || undefined
            : undefined;
        await window.electron.invoke('pos:print-thermal', {
          htmlContent: printContent.innerHTML,
          deviceName: savedPrinter,
        });
      }
    } catch (error) {
      console.error('Failed to print thermal receipt:', error);
    } finally {
      setPrintingThermal(false);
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
      {/* Title Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-indigo-100 to-slate-200">
            Sales History
          </h1>
          <p className="text-xs text-slate-500 font-medium mt-1">Audit previous client sales checkouts invoices</p>
        </div>
        <Link
          href="/sales/pos"
          className="bg-gradient-to-r from-indigo-500 to-emerald-500 hover:from-indigo-600 hover:to-emerald-600 text-white rounded-xl px-4 py-2.5 font-bold text-xs shadow-lg shadow-indigo-500/10 hover:shadow-indigo-500/20 transition flex items-center gap-2 cursor-pointer"
        >
          <PlusCircle className="w-4 h-4" />
          <span>Launch POS Station</span>
        </Link>
      </div>

      {/* Filters */}
      <div className="bg-slate-900/40 border border-slate-800/80 p-4 rounded-2xl shadow-xl flex items-center gap-4">
        <div className="flex-1 relative">
          <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
            <Search className="h-4.5 w-4.5 text-slate-500" />
          </span>
          <input
            type="text"
            placeholder="Search by Sales Invoice ID or customer name..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-slate-950/50 border border-slate-800 rounded-xl py-2.5 pl-10 pr-4 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition"
          />
        </div>
      </div>

      {/* Grid Table */}
      <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl shadow-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/40 text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                <th className="px-6 py-4">Invoice ID</th>
                <th className="px-6 py-4">Date</th>
                <th className="px-6 py-4">Customer</th>
                <th className="px-6 py-4">Warehouse</th>
                <th className="px-6 py-4 text-center">Payment</th>
                <th className="px-6 py-4 text-right">Grand Total</th>
                <th className="px-6 py-4 text-right">Paid</th>
                <th className="px-6 py-4 text-right">Due</th>
                <th className="px-6 py-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="text-xs divide-y divide-slate-800/60 text-slate-300">
              {filteredInvoices.length > 0 ? (
                filteredInvoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-900/20 transition">
                    <td className="px-6 py-4 font-bold text-indigo-400">{inv.id}</td>
                    <td className="px-6 py-4 font-mono text-slate-400">
                      {new Date(inv.invoiceDate).toLocaleDateString()}
                    </td>
                    <td className="px-6 py-4">
                      <div className="font-bold text-slate-200">{inv.customer.name}</div>
                      <div className="text-[10px] text-slate-500">{inv.customer.phone}</div>
                    </td>
                    <td className="px-6 py-4 text-slate-400">{inv.warehouse.name}</td>
                    <td className="px-6 py-4 text-center">
                      <span className="inline-block px-2.5 py-0.5 rounded-full bg-slate-950 border border-slate-900 text-[10px] font-semibold text-slate-400">
                        {inv.paymentMethod}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right font-bold text-slate-200">PKR {inv.grandTotal.toFixed(2)}</td>
                    <td className="px-6 py-4 text-right font-semibold text-emerald-400">PKR {inv.paidAmount.toFixed(2)}</td>
                    <td className="px-6 py-4 text-right font-semibold text-rose-400">
                      {inv.dueAmount > 0 ? `PKR ${inv.dueAmount.toFixed(2)}` : 'PKR 0.00'}
                    </td>
                    <td className="px-6 py-4 text-center">
                      <button
                        onClick={() => setActiveInvoice(inv)}
                        className="p-1.5 rounded-lg border border-slate-800 bg-slate-950 hover:bg-slate-900 text-slate-400 hover:text-slate-200 transition cursor-pointer"
                        title="View details & print"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={9} className="px-6 py-12 text-center text-slate-500">
                    No sales invoices recorded.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Invoice Details Overlay Modal (80mm Thermal Receipt Preview) */}
      <AnimatePresence>
        {activeInvoice && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl flex flex-col my-8 max-h-[90vh]"
            >
              {/* Modal controls */}
              <div className="flex justify-between items-center border-b border-slate-800 pb-3 flex-shrink-0">
                <h3 className="font-extrabold text-sm text-slate-200">80mm Thermal Receipt Preview</h3>
                <div className="flex items-center gap-3">
                  <button
                    onClick={handlePrintThermalInvoice}
                    disabled={printingThermal}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl px-3.5 py-1.5 font-bold text-xs transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Printer className="w-4 h-4" />
                    <span>{printingThermal ? 'Printing...' : 'Print 80mm Receipt'}</span>
                  </button>
                  <button
                    onClick={() => setActiveInvoice(null)}
                    className="text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* 80mm Thermal Sheet Body */}
              <div className="flex-1 overflow-y-auto py-6 px-2 bg-slate-950/40 rounded-2xl mt-4">
                <div
                  id="printable-sales-receipt-area"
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
                        <td>Bill Num:</td>
                        <td className="text-right font-bold">{activeInvoice.id}</td>
                      </tr>
                      <tr>
                        <td>Date:</td>
                        <td className="text-right">{new Date(activeInvoice.invoiceDate).toLocaleDateString()}</td>
                      </tr>
                      <tr>
                        <td>Order Type:</td>
                        <td className="text-right">{activeInvoice.customer.name}</td>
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
                      {activeInvoice.items.map((item) => (
                        <tr key={item.id}>
                          <td className="py-1">{item.product.name}</td>
                          <td className="py-1 text-center">{item.quantity}</td>
                          <td className="py-1 text-right">{item.wholesalePrice.toFixed(0)}</td>
                          <td className="py-1 text-right font-bold">{item.total.toFixed(0)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  {activeInvoice.notes && (
                    <>
                      <hr className="border-t border-dashed border-black my-2" />
                      <div style={{ fontSize: '8px', color: '#000000' }}>
                        <strong>Details:</strong> {activeInvoice.notes}
                      </div>
                    </>
                  )}

                  <hr className="border-t border-dashed border-black my-2" />

                  <table className="w-full text-[9px] border-none text-black">
                    <tbody>
                      <tr>
                        <td>Subtotal:</td>
                        <td className="text-right">Rs. {(activeInvoice.grandTotal - activeInvoice.taxAmount + activeInvoice.discount).toFixed(0)}</td>
                      </tr>
                      {activeInvoice.discount > 0 && (
                        <tr>
                          <td>Discount:</td>
                          <td className="text-right">-Rs. {activeInvoice.discount.toFixed(0)}</td>
                        </tr>
                      )}
                      {activeInvoice.taxAmount > 0 && (
                        <tr>
                          <td>Tax:</td>
                          <td className="text-right">+Rs. {activeInvoice.taxAmount.toFixed(0)}</td>
                        </tr>
                      )}
                      <tr className="font-black border-t border-dashed border-black text-[11px]">
                        <td className="pt-1">GRAND TOTAL:</td>
                        <td className="pt-1 text-right">Rs. {activeInvoice.grandTotal.toFixed(0)}</td>
                      </tr>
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
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
