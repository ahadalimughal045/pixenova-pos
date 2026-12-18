import { ipcMain, BrowserWindow, app } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { prisma } from '../db';

function getPublicImageDataUrl(filename: string): string | null {
  const candidates = [
    path.join(app.getAppPath(), 'public', filename),
    path.join(process.cwd(), 'public', filename),
    path.join(__dirname, '../../out', filename),
    path.join(process.resourcesPath || '', 'app', 'out', filename),
  ];

  for (const filePath of candidates) {
    try {
      if (filePath && fs.existsSync(filePath)) {
        const buffer = fs.readFileSync(filePath);
        const ext = path.extname(filename).toLowerCase() === '.png' ? 'png' : 'jpeg';
        return `data:image/${ext};base64,${buffer.toString('base64')}`;
      }
    } catch {
      // Ignore unreadable path and try next candidate
    }
  }
  return null;
}

const THERMAL_PRINTER_NAME_PATTERN = /black\s*copper|bc-?85|pos-?80|pos80|thermal|80mm|receipt/i;

export function registerSalesHandlers() {
  // 1. List Sales Invoices
  ipcMain.handle('sales:list', async () => {
    try {
      return await prisma.salesInvoice.findMany({
        include: {
          customer: true,
          warehouse: true,
          items: {
            include: {
              product: {
                include: { unit: true, category: true }
              }
            }
          }
        },
        orderBy: { createdAt: 'desc' }
      });
    } catch (error) {
      console.error('Error listing sales:', error);
      throw error;
    }
  });

  // 2. Fetch specific Invoice details
  ipcMain.handle('sales:get', async (_event, id) => {
    try {
      return await prisma.salesInvoice.findUnique({
        where: { id },
        include: {
          customer: true,
          warehouse: true,
          items: {
            include: {
              product: {
                include: { unit: true, category: true }
              }
            }
          }
        }
      });
    } catch (error) {
      console.error('Error fetching sales details:', error);
      throw error;
    }
  });

  // 3. Check Cash Register session status for current user
  ipcMain.handle('sales:register-status', async (_event, userId) => {
    try {
      const activeRegister = await prisma.cashRegister.findFirst({
        where: {
          userId,
          status: 'OPEN',
        },
      });
      if (activeRegister) {
        return { status: 'OPEN', register: activeRegister };
      }
      return { status: 'CLOSED', register: null };
    } catch (error) {
      console.error('Error checking register status:', error);
      throw error;
    }
  });

  // 4. Open Cash Register session
  ipcMain.handle('sales:open-register', async (_event, { userId, openingBalance }) => {
    try {
      const balance = parseFloat(openingBalance) || 0;
      
      const register = await prisma.cashRegister.create({
        data: {
          userId,
          openingBalance: balance,
          currentBalance: balance,
          status: 'OPEN',
        },
      });

      // Log action
      await prisma.activityLog.create({
        data: {
          userId,
          action: 'OPEN_REGISTER',
          details: `Cash register opened with balance: Rs. ${balance}`,
        }
      });

      return { success: true, register };
    } catch (error: any) {
      console.error('Error opening register:', error);
      return { success: false, error: error.message };
    }
  });

  // 5. Close Cash Register session
  ipcMain.handle('sales:close-register', async (_event, id, { cashOut, notes }) => {
    try {
      const register = await prisma.cashRegister.findUnique({ where: { id } });
      if (!register) return { success: false, error: 'Register session not found.' };

      const finalCashOut = parseFloat(cashOut) || 0;

      // Calculate cash sales under this register
      const cashSales = await prisma.salesInvoice.aggregate({
        where: {
          cashRegisterId: id,
          paymentMethod: 'CASH',
        },
        _sum: {
          paidAmount: true,
        },
      });
      const salesAmount = cashSales._sum.paidAmount || 0;

      // Calculate expenses under this register session
      // For simplicity, search expenses created by register user during the open session period
      const registerExpenses = await prisma.expense.aggregate({
        where: {
          userId: register.userId,
          paymentMethod: 'CASH',
          createdAt: {
            gte: register.openedAt,
          },
        },
        _sum: {
          amount: true,
        },
      });
      const expenseAmount = registerExpenses._sum.amount || 0;

      const currentBalance = register.openingBalance + salesAmount - expenseAmount - finalCashOut;

      const closedRegister = await prisma.cashRegister.update({
        where: { id },
        data: {
          status: 'CLOSED',
          closedAt: new Date(),
          salesAmount,
          expenseAmount,
          cashOut: finalCashOut,
          currentBalance,
        },
      });

      // Log action
      await prisma.activityLog.create({
        data: {
          userId: register.userId,
          action: 'CLOSE_REGISTER',
          details: `Cash register closed. Expected Balance: Rs. ${currentBalance}. Cash Out: Rs. ${finalCashOut}`,
        }
      });

      return { success: true, register: closedRegister };
    } catch (error: any) {
      console.error('Error closing register:', error);
      return { success: false, error: error.message };
    }
  });

  // 6. Create Sales Transaction (POS Checkout)
  ipcMain.handle('sales:create', async (_event, data) => {
    try {
      const result = await prisma.$transaction(async (tx) => {
        // A. Generate Unique Invoice Code
        const count = await tx.salesInvoice.count();
        const year = new Date(data.invoiceDate).getFullYear();
        const invoiceNumber = `SI-00${year}-${(count + 1).toString().padStart(5, '0')}`;

        const grandTotal = parseFloat(data.grandTotal) || 0;
        const paidAmount = parseFloat(data.paidAmount) || 0;
        const dueAmount = parseFloat(data.dueAmount) || 0;
        const discountTotal = parseFloat(data.discount) || 0;
        const taxTotal = parseFloat(data.taxAmount) || 0;

        // Attach active register if one exists, without blocking cash sales
        let activeRegisterId: string | null = null;
        if (data.paymentMethod === 'CASH' && data.userId) {
          const register = await tx.cashRegister.findFirst({
            where: { userId: data.userId, status: 'OPEN' }
          });
          activeRegisterId = register?.id || null;
        }

        // B. Resolve Accounts
        const arAcc = await tx.account.findUnique({ where: { code: '1200' } }); // Customer Accounts Receivable
        const salesRevenueAcc = await tx.account.findUnique({ where: { code: '4000' } }); // Sales Revenue
        const taxAcc = await tx.account.findUnique({ where: { code: '2100' } }); // Tax Payable
        const discountAcc = await tx.account.findUnique({ where: { code: '5100' } }); // Sales Discount
        const cogsAcc = await tx.account.findUnique({ where: { code: '5000' } }); // Cost of Goods Sold
        const inventoryAcc = await tx.account.findUnique({ where: { code: '1300' } }); // Inventory Asset
        
        const customer = await tx.customer.findUnique({ where: { id: data.customerId } });
        if (!arAcc || !salesRevenueAcc || !inventoryAcc || !cogsAcc || !customer) {
          throw new Error('Required configuration accounts (Inventory, COGS, AR, Revenue) or Customer record is missing.');
        }

        // C. Create Invoice Header
        const invoice = await tx.salesInvoice.create({
          data: {
            id: invoiceNumber,
            customerId: data.customerId,
            invoiceDate: new Date(data.invoiceDate),
            warehouseId: data.warehouseId,
            cashRegisterId: activeRegisterId,
            discount: discountTotal,
            taxAmount: taxTotal,
            grandTotal: grandTotal,
            paidAmount: paidAmount,
            dueAmount: dueAmount,
            paymentMethod: data.paymentMethod,
            notes: data.notes,
          },
        });

        // D. Create Items, Verify Stock & Calculate COGS
        let itemsBaseRevenue = 0;
        let totalCOGS = 0;

        for (const item of data.items) {
          const qty = parseFloat(item.quantity) || 0;
          const wholesalePrice = parseFloat(item.wholesalePrice) || 0;
          const itemDiscount = parseFloat(item.discount) || 0;
          const itemTax = parseFloat(item.taxAmount) || 0;
          const itemTotal = parseFloat(item.total) || 0;

          itemsBaseRevenue += qty * wholesalePrice;

          // 1. Check stock in specific warehouse
          const wStock = await tx.warehouseStock.findUnique({
            where: {
              productId_warehouseId: {
                productId: item.productId,
                warehouseId: data.warehouseId,
              }
            }
          });

          if (!wStock || wStock.stock < qty) {
            const product = await tx.product.findUnique({ where: { id: item.productId } });
            throw new Error(`Insufficient stock for product: ${product?.name || item.productId}. Available: ${wStock?.stock || 0}. Requested: ${qty}`);
          }

          // 2. Resolve cost of product to calculate COGS
          const product = await tx.product.findUnique({
            where: { id: item.productId },
            select: { purchasePrice: true }
          });
          const itemCOGS = qty * (product?.purchasePrice || 0);
          totalCOGS += itemCOGS;

          // 3. Create Invoice item record
          await tx.salesItem.create({
            data: {
              salesInvoiceId: invoice.id,
              productId: item.productId,
              quantity: qty,
              wholesalePrice: wholesalePrice,
              discount: itemDiscount,
              taxAmount: itemTax,
              total: itemTotal,
            },
          });

          // 4. Decrement warehouse stock
          await tx.warehouseStock.update({
            where: {
              productId_warehouseId: {
                productId: item.productId,
                warehouseId: data.warehouseId,
              }
            },
            data: { stock: { decrement: qty } },
          });

          // 5. Decrement global Product cached stock
          await tx.product.update({
            where: { id: item.productId },
            data: { currentStock: { decrement: qty } },
          });

          // 6. Record stock movement audit log
          await tx.stockMovement.create({
            data: {
              productId: item.productId,
              warehouseId: data.warehouseId,
              quantity: -qty,
              type: 'SALE',
              referenceId: invoice.id,
              notes: `Wholesale Sale Outflow: ${invoiceNumber}`,
            },
          });
        }

        // E. Post Double-Entry Accounting
        const journal = await tx.journalEntry.create({
          data: {
            date: new Date(data.invoiceDate),
            reference: invoiceNumber,
            description: `Sales Invoice to Customer: ${customer.name}`,
          },
        });

        // 1. Debit Accounts Receivable (Customer balance) - Grand Total
        await tx.journalItem.create({
          data: {
            journalEntryId: journal.id,
            accountId: arAcc.id,
            debit: grandTotal,
            credit: 0,
            description: 'Debited Accounts Receivable control',
          },
        });
        await tx.account.update({
          where: { id: arAcc.id },
          data: { balance: { increment: grandTotal } },
        });

        await tx.journalItem.create({
          data: {
            journalEntryId: journal.id,
            accountId: customer.ledgerAccountId,
            debit: grandTotal,
            credit: 0,
            description: `Invoice debited to customer: ${customer.name}`,
          },
        });
        await tx.account.update({
          where: { id: customer.ledgerAccountId },
          data: { balance: { increment: grandTotal } },
        });

        // 2. Debit Sales Discount (if discount exists)
        if (discountTotal > 0 && discountAcc) {
          await tx.journalItem.create({
            data: {
              journalEntryId: journal.id,
              accountId: discountAcc.id,
              debit: discountTotal,
              credit: 0,
              description: 'Sales discount allowed expense',
            },
          });
          await tx.account.update({
            where: { id: discountAcc.id },
            data: { balance: { increment: discountTotal } },
          });
        }

        // 3. Credit Sales Revenue
        await tx.journalItem.create({
          data: {
            journalEntryId: journal.id,
            accountId: salesRevenueAcc.id,
            debit: 0,
            credit: itemsBaseRevenue,
            description: 'Sales revenue generated',
          },
        });
        await tx.account.update({
          where: { id: salesRevenueAcc.id },
          data: { balance: { increment: itemsBaseRevenue } },
        });

        // 4. Credit Tax Payable (if tax exists)
        if (taxTotal > 0 && taxAcc) {
          await tx.journalItem.create({
            data: {
              journalEntryId: journal.id,
              accountId: taxAcc.id,
              debit: 0,
              credit: taxTotal,
              description: 'Sales output tax liability collected',
            },
          });
          await tx.account.update({
            where: { id: taxAcc.id },
            data: { balance: { increment: taxTotal } },
          });
        }

        // 5. Debit COGS & Credit Inventory Asset
        await tx.journalItem.create({
          data: {
            journalEntryId: journal.id,
            accountId: cogsAcc.id,
            debit: totalCOGS,
            credit: 0,
            description: 'Cost of goods sold expense debit',
          },
        });
        await tx.account.update({
          where: { id: cogsAcc.id },
          data: { balance: { increment: totalCOGS } },
        });

        await tx.journalItem.create({
          data: {
            journalEntryId: journal.id,
            accountId: inventoryAcc.id,
            debit: 0,
            credit: totalCOGS,
            description: 'Inventory value asset decrease',
          },
        });
        await tx.account.update({
          where: { id: inventoryAcc.id },
          data: { balance: { decrement: totalCOGS } },
        });

        // F. Handle Payments collected
        if (paidAmount > 0) {
          const paymentCode = data.paymentMethod === 'BANK' ? '1100' : '1000';
          const sourceAccount = await tx.account.findUnique({ where: { code: paymentCode } });

          if (sourceAccount) {
            // Debit cash/bank assets
            await tx.journalItem.create({
              data: {
                journalEntryId: journal.id,
                accountId: sourceAccount.id,
                debit: paidAmount,
                credit: 0,
                description: `Payment received in cash/bank - method: ${data.paymentMethod}`,
              },
            });
            await tx.account.update({
              where: { id: sourceAccount.id },
              data: { balance: { increment: paidAmount } },
            });

            // Credit Accounts Receivable (reduce customer debt)
            await tx.journalItem.create({
              data: {
                journalEntryId: journal.id,
                accountId: arAcc.id,
                debit: 0,
                credit: paidAmount,
                description: 'Reduce accounts receivable asset control',
              },
            });
            await tx.account.update({
              where: { id: arAcc.id },
              data: { balance: { decrement: paidAmount } },
            });

            await tx.journalItem.create({
              data: {
                journalEntryId: journal.id,
                accountId: customer.ledgerAccountId,
                debit: 0,
                credit: paidAmount,
                description: `Payment posted by customer: ${customer.name}`,
              },
            });
            await tx.account.update({
              where: { id: customer.ledgerAccountId },
              data: { balance: { decrement: paidAmount } },
            });

            // Update Cash Register session balance if CASH payment
            if (data.paymentMethod === 'CASH' && activeRegisterId) {
              await tx.cashRegister.update({
                where: { id: activeRegisterId },
                data: {
                  salesAmount: { increment: paidAmount },
                  currentBalance: { increment: paidAmount },
                },
              });
            }
          }
        }

        // Link journal back to invoice
        await tx.salesInvoice.update({
          where: { id: invoiceNumber },
          data: { journalEntryId: journal.id },
        });

        return invoice;
      });

      return { success: true, invoiceNumber: result.id };
    } catch (error: any) {
      console.error('Error creating sales invoice:', error);
      return { success: false, error: error.message };
    }
  });

  // 7. List installed printers (for Black Copper BC-85AC / 80mm thermal printer)
  ipcMain.handle('pos:list-printers', async () => {
    try {
      const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
      if (!win) return [];
      const printers = await win.webContents.getPrintersAsync();
      return printers.map((p) => ({
        name: p.name,
        displayName: p.displayName || p.name,
        isDefault: Boolean((p as Electron.PrinterInfo & { isDefault?: boolean }).isDefault),
      }));
    } catch (error) {
      console.error('Error listing printers:', error);
      return [];
    }
  });

  // 8. Print 80mm Thermal Receipt (Black Copper BC-85AC compatible)
  ipcMain.handle('pos:print-thermal', async (_event, { htmlContent, deviceName }: { htmlContent: string; deviceName?: string }) => {
    let printWin: BrowserWindow | null = null;
    try {
      const logoDataUrl = getPublicImageDataUrl('logo.jpg');
      const qrDataUrl = getPublicImageDataUrl('qr.jpg');

      let processedHtml = htmlContent || '';
      if (logoDataUrl) {
        processedHtml = processedHtml.replace(/src=["']\/logo\.jpg["']/g, `src="${logoDataUrl}"`);
      }
      if (qrDataUrl) {
        processedHtml = processedHtml.replace(/src=["']\/qr\.jpg["']/g, `src="${qrDataUrl}"`);
      }

      const fullDocument = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>80mm Thermal Receipt</title>
<style>
  @page {
    margin: 0mm;
  }
  * {
    box-sizing: border-box;
  }
  html, body {
    width: 64mm;
    margin: 0;
    padding: 2mm 2mm 8mm 1mm;
    font-family: 'Consolas', 'Courier New', monospace;
    font-size: 11px;
    line-height: 1.35;
    color: #000000;
    background: #ffffff;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  h2 {
    margin: 2px 0;
    font-size: 14px;
    font-weight: 900;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    color: #000000;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 10px;
    color: #000000;
  }
  th, td {
    padding: 2px 1px;
    vertical-align: top;
    word-break: break-word;
  }
  hr {
    border: none;
    border-top: 1px dashed #000000;
    margin: 6px 0;
  }
  .text-center { text-align: center; }
  .text-right { text-align: right; }
  .text-left { text-align: left; }
  .font-bold, .font-black { font-weight: 700; }
  .uppercase { text-transform: uppercase; }
  .w-full { width: 100%; }
  .pb-1 { padding-bottom: 3px; }
  .pt-1 { padding-top: 3px; }
  .py-1 { padding-top: 2px; padding-bottom: 2px; }
  .mt-0\\.5 { margin-top: 2px; }
  .my-2 { margin-top: 6px; margin-bottom: 6px; }
  .border-b { border-bottom: 1px dashed #000000; }
  .border-t { border-top: 1px dashed #000000; }
</style>
</head>
<body>${processedHtml}</body>
</html>`;

      printWin = new BrowserWindow({
        show: true,
        x: -2000,
        y: -2000,
        width: 340,
        height: 800,
        skipTaskbar: true,
        webPreferences: {
          sandbox: true,
        },
      });

      await printWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(fullDocument)}`);
      // Allow BrowserWindow to finish painting and decoding base64 images
      await new Promise((r) => setTimeout(r, 300));

      const printers = await printWin.webContents.getPrintersAsync();
      const explicitPrinter = deviceName
        ? printers.find((p) => p.name === deviceName)?.name
        : undefined;
      const detectedThermalPrinter = printers.find((p) =>
        THERMAL_PRINTER_NAME_PATTERN.test(p.name)
      )?.name;
      const targetPrinter = explicitPrinter || detectedThermalPrinter;

      const printResult = await new Promise<{ success: boolean; error?: string }>((resolve) => {
        if (!printWin) {
          resolve({ success: false, error: 'Print window was closed.' });
          return;
        }
        printWin.webContents.print(
          {
            silent: false,
            printBackground: true,
            deviceName: targetPrinter,
            margins: { marginType: 'none' },
          },
          (success, failureReason) => {
            if (success) {
              resolve({ success: true });
            } else {
              resolve({ success: false, error: failureReason || 'Print cancelled or failed.' });
            }
          }
        );
      });

      return {
        ...printResult,
        printedTo: targetPrinter || 'System Print Dialog',
      };
    } catch (error: any) {
      console.error('Error printing 80mm thermal receipt:', error);
      return { success: false, error: error.message || 'Thermal print failed.' };
    } finally {
      if (printWin && !printWin.isDestroyed()) {
        printWin.close();
      }
    }
  });
}
export { prisma };
