import { PrismaClient } from '@prisma/client';
import * as crypto from 'crypto';

const prisma = new PrismaClient();

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 1000, 64, 'sha512').toString('hex');
  return `${salt}:${hash}`;
}

async function main() {
  console.log('Seeding database...');

  // 1. Seed Permissions
  const permissionsData = [
    // Product Permissions
    { name: 'products:view', description: 'View products list' },
    { name: 'products:create', description: 'Add new products' },
    { name: 'products:edit', description: 'Edit existing products' },
    { name: 'products:delete', description: 'Delete products' },
    { name: 'products:import-export', description: 'Import/Export products' },
    
    // Purchase Permissions
    { name: 'purchases:view', description: 'View purchase invoices' },
    { name: 'purchases:create', description: 'Create new purchase invoices' },
    
    // Sales Permissions
    { name: 'sales:view', description: 'View sales invoices' },
    { name: 'sales:create', description: 'Create new sales invoices (POS)' },
    
    // Contact Permissions
    { name: 'parties:view', description: 'View customers and suppliers' },
    { name: 'parties:create', description: 'Create new customers and suppliers' },
    { name: 'parties:edit', description: 'Edit customers and suppliers' },
    
    // Accounting Permissions
    { name: 'accounting:view', description: 'View accounting registers and general ledgers' },
    { name: 'accounting:journal', description: 'Post manual journal entries' },
    
    // Reporting Permissions
    { name: 'reports:view', description: 'View financial and stock reports' },
    
    // Settings Permissions
    { name: 'settings:manage', description: 'Manage company settings and backups' },
    
    // User Permissions
    { name: 'users:manage', description: 'Manage system users and roles' },
  ];

  const permissions: any[] = [];
  for (const p of permissionsData) {
    const perm = await prisma.permission.upsert({
      where: { name: p.name },
      update: {},
      create: p,
    });
    permissions.push(perm);
  }
  console.log(`Seeded ${permissions.length} permissions.`);

  // 2. Seed Roles and Associate Permissions
  const rolesData = [
    {
      name: 'ADMIN',
      description: 'System Administrator with full access',
      allowedPermissionNames: permissionsData.map((p) => p.name),
    },
    {
      name: 'MANAGER',
      description: 'Branch Manager with general operation permissions',
      allowedPermissionNames: [
        'products:view', 'products:create', 'products:edit', 'products:import-export',
        'purchases:view', 'purchases:create',
        'sales:view', 'sales:create',
        'parties:view', 'parties:create', 'parties:edit',
        'accounting:view',
        'reports:view',
      ],
    },
    {
      name: 'CASHIER',
      description: 'Cashier with sales invoicing permissions',
      allowedPermissionNames: [
        'products:view',
        'sales:create', 'sales:view',
        'parties:view', 'parties:create',
      ],
    },
    {
      name: 'SALESMAN',
      description: 'Sales Agent with sales invoicing and view permissions',
      allowedPermissionNames: [
        'products:view',
        'sales:create', 'sales:view',
        'parties:view', 'parties:create',
      ],
    },
    {
      name: 'WAREHOUSE_MANAGER',
      description: 'Warehouse Operator with inventory permissions',
      allowedPermissionNames: [
        'products:view', 'products:create', 'products:edit',
        'purchases:view', 'purchases:create',
        'reports:view',
      ],
    },
  ];

  const rolesMap: { [key: string]: string } = {};

  for (const r of rolesData) {
    const role = await prisma.role.upsert({
      where: { name: r.name },
      update: {
        description: r.description,
        permissions: {
          set: permissions.filter((p) => r.allowedPermissionNames.includes(p.name)).map((p) => ({ id: p.id })),
        },
      },
      create: {
        name: r.name,
        description: r.description,
        permissions: {
          connect: permissions.filter((p) => r.allowedPermissionNames.includes(p.name)).map((p) => ({ id: p.id })),
        },
      },
    });
    rolesMap[r.name] = role.id;
  }
  console.log('Seeded Roles and associated permissions.');

  // 3. Seed Default Admin User
  const adminPasswordHash = hashPassword('admin123');
  const adminUser = await prisma.user.upsert({
    where: { username: 'admin' },
    update: {},
    create: {
      username: 'admin',
      name: 'System Administrator',
      passwordHash: adminPasswordHash,
      roleId: rolesMap['ADMIN'],
      status: 'ACTIVE',
    },
  });
  console.log(`Seeded default admin user: username=admin, password=admin123`);

  // 4. Seed Chart of Accounts (COA)
  const coaData = [
    // Assets
    { code: '1000', name: 'Cash in Hand', type: 'ASSET' },
    { code: '1100', name: 'Bank Accounts', type: 'ASSET' },
    { code: '1200', name: 'Accounts Receivable (Customers)', type: 'ASSET' },
    { code: '1300', name: 'Inventory Asset', type: 'ASSET' },
    
    // Liabilities
    { code: '2000', name: 'Accounts Payable (Suppliers)', type: 'ASSET' }, // Standard accounting mapping
    { code: '2100', name: 'Tax Payable', type: 'LIABILITY' },
    
    // Equity
    { code: '3000', name: 'Owner Equity', type: 'EQUITY' },
    { code: '3100', name: 'Retained Earnings', type: 'EQUITY' },
    
    // Revenue
    { code: '4000', name: 'Sales Revenue', type: 'REVENUE' },
    { code: '4100', name: 'Purchase Discounts Received', type: 'REVENUE' },
    
    // Expenses
    { code: '5000', name: 'Cost of Goods Sold (COGS)', type: 'EXPENSE' },
    { code: '5100', name: 'Sales Discounts Allowed', type: 'EXPENSE' },
    { code: '5200', name: 'Shipping & Freight Expenses', type: 'EXPENSE' },
    { code: '6000', name: 'General Administrative Expenses', type: 'EXPENSE' },
  ];

  const accountsMap: { [key: string]: string } = {};
  for (const acc of coaData) {
    const createdAcc = await prisma.account.upsert({
      where: { code: acc.code },
      update: { name: acc.name, type: acc.type },
      create: acc,
    });
    accountsMap[acc.code] = createdAcc.id;
  }
  console.log('Seeded Chart of Accounts.');

  // 5. Seed Default Kitchen / Store Location
  const defaultWarehouse = await prisma.warehouse.upsert({
    where: { name: 'Main Kitchen' },
    update: { address: 'Qasimabad, Hyderabad' },
    create: {
      name: 'Main Kitchen',
      address: 'Qasimabad, Hyderabad',
    },
  });
  console.log(`Seeded default kitchen location: ${defaultWarehouse.name}`);

  // 6. Seed Default Cash Vault Account
  const defaultCashVault = await prisma.cashAccount.upsert({
    where: { name: 'Main Vault' },
    update: {},
    create: {
      name: 'Main Vault',
      accountId: accountsMap['1000'],
      balance: 0,
    },
  });
  console.log(`Seeded default cash account: ${defaultCashVault.name}`);

  // 7. Seed Default System Settings (1000 AXE PIZZA)
  const settings = [
    { key: 'company:name', value: '1000 AXE PIZZA' },
    { key: 'company:phone', value: '0313-3008008 | 0315-5599215 | 0302-2106994' },
    { key: 'company:email', value: 'orders@1000axepizza.pk' },
    { key: 'company:address', value: 'Qasimabad, Hyderabad' },
    { key: 'company:tax_id', value: 'NTN-8274619-3' },
    { key: 'currency:symbol', value: 'Rs.' },
    { key: 'currency:code', value: 'PKR' },
    { key: 'invoice:terms', value: 'Thank you for ordering from 1000 AXE PIZZA! Please visit again.' },
  ];

  for (const s of settings) {
    await prisma.systemSetting.upsert({
      where: { key: s.key },
      update: { value: s.value },
      create: s,
    });
  }
  console.log('Seeded 1000 AXE PIZZA system settings.');

  // 8. Seed Restaurant Categories
  const categoryNames = [
    'Special Deals',
    'Double Feast Meal',
    'Pizza Crust & Sizes',
    'Pizza Flavours',
    'Extra Toppings',
    'Appetizers',
    'Rolls',
    'Sandwiches & Calzones',
    'Burgers',
    'Broast Styles',
    'Fries',
  ];
  const categoriesMap: { [key: string]: string } = {};
  for (const name of categoryNames) {
    const cat = await prisma.category.upsert({
      where: { name },
      update: {},
      create: { name },
    });
    categoriesMap[name] = cat.id;
  }

  // 9. Seed Kitchen Stations (as Brands)
  const brandNames = [
    'Deals & Combos',
    'Pizza Kitchen',
    'Appetizer & Grill Station',
    'Roll & Sandwich Counter',
    'Burger & Broast Station',
    'Fries & Sides',
  ];
  const brandsMap: { [key: string]: string } = {};
  for (const name of brandNames) {
    const brand = await prisma.brand.upsert({
      where: { name },
      update: {},
      create: { name },
    });
    brandsMap[name] = brand.id;
  }

  // 10. Seed Serving Units
  const unitNames = [
    'Deal',
    'Meal',
    'Pizza',
    'Flavour',
    'Topping',
    'Half',
    'Full',
    '6 Pcs',
    '12 Pcs',
    'Roll',
    'Piece',
    '2 Pcs',
    'Half Broast',
    'Serving',
  ];
  const unitsMap: { [key: string]: string } = {};
  for (const name of unitNames) {
    const unit = await prisma.unit.upsert({
      where: { name },
      update: {},
      create: { name },
    });
    unitsMap[name] = unit.id;
  }

  // 11. Seed 1000 AXE PIZZA Menu Items (Products)
  const menuItems = [
    // 1. SPECIAL DEALS
    { name: 'Deal 1', sku: 'DEAL-01', cat: 'Special Deals', brand: 'Deals & Combos', unit: 'Deal', price: 2299, desc: '2 Small Pizza, 2 Regular Pizza, 1 Litre Cold Drink' },
    { name: 'Deal 2', sku: 'DEAL-02', cat: 'Special Deals', brand: 'Deals & Combos', unit: 'Deal', price: 3099, desc: '2 Regular Pizza, 2 Large Pizza' },
    { name: 'Deal 3', sku: 'DEAL-03', cat: 'Special Deals', brand: 'Deals & Combos', unit: 'Deal', price: 2399, desc: '1 Large Pizza, 1 Jumbo Pizza, 1 Litre Cold Drink' },
    { name: 'Deal 4', sku: 'DEAL-04', cat: 'Special Deals', brand: 'Deals & Combos', unit: 'Deal', price: 799, desc: '1 Small Pizza, 1 Pizza Axe Roll, 1 Buddy Drink' },
    { name: 'Deal 5', sku: 'DEAL-05', cat: 'Special Deals', brand: 'Deals & Combos', unit: 'Deal', price: 1199, desc: '2 Small Pizza, 1 Mexican Sandwich, 1 Buddy Drink' },
    { name: 'Deal 6', sku: 'DEAL-06', cat: 'Special Deals', brand: 'Deals & Combos', unit: 'Deal', price: 1199, desc: '1 Small Pizza, 1 Pizza Axe Roll, 1 Mexican Sandwich, 1 Buddy Drink' },
    { name: 'Deal 7', sku: 'DEAL-07', cat: 'Special Deals', brand: 'Deals & Combos', unit: 'Deal', price: 1299, desc: '2 Pizza Axe Roll, 1 Half Pasta, 1 Small Pizza' },
    { name: 'Deal 8', sku: 'DEAL-08', cat: 'Special Deals', brand: 'Deals & Combos', unit: 'Deal', price: 450, desc: '1 Small Pizza, 1 Buddy Drink' },
    { name: 'Deal 9', sku: 'DEAL-09', cat: 'Special Deals', brand: 'Deals & Combos', unit: 'Deal', price: 450, desc: '1 Pizza Axe Roll, 1 Buddy Drink' },
    { name: 'Deal 10', sku: 'DEAL-10', cat: 'Special Deals', brand: 'Deals & Combos', unit: 'Deal', price: 550, desc: '1 Mexican Sandwich, 1 Buddy Drink' },
    { name: 'Deal 11', sku: 'DEAL-11', cat: 'Special Deals', brand: 'Deals & Combos', unit: 'Deal', price: 799, desc: '1 Regular Pizza, 1 Buddy Drink' },
    { name: 'Deal 12', sku: 'DEAL-12', cat: 'Special Deals', brand: 'Deals & Combos', unit: 'Deal', price: 1099, desc: '1 Large Pizza, 1 Litre Cold Drink' },
    { name: 'Deal 13', sku: 'DEAL-13', cat: 'Special Deals', brand: 'Deals & Combos', unit: 'Deal', price: 799, desc: '1 Regular Pizza, 1 Buddy Cold Drink' },
    { name: 'Deal 14', sku: 'DEAL-14', cat: 'Special Deals', brand: 'Deals & Combos', unit: 'Deal', price: 999, desc: '1 Large Pizza, 1 Buddy Cold Drink' },
    { name: 'Deal 15', sku: 'DEAL-15', cat: 'Special Deals', brand: 'Deals & Combos', unit: 'Deal', price: 1499, desc: '1 Jumbo Pizza, 1 Cold Drink (1 Litre)' },
    { name: 'Deal 16', sku: 'DEAL-16', cat: 'Special Deals', brand: 'Deals & Combos', unit: 'Deal', price: 799, desc: '2 Small Pizza, 1 Buddy Cold Drink' },
    { name: 'Deal 17', sku: 'DEAL-17', cat: 'Special Deals', brand: 'Deals & Combos', unit: 'Deal', price: 1499, desc: '2 Regular Pizza, 1 Cold Drink (1 Litre)' },

    // 2. DOUBLE FEAST MEAL
    { name: 'Double Feast Meal - 2 Small Pizza', sku: 'DFM-01', cat: 'Double Feast Meal', brand: 'Deals & Combos', unit: 'Meal', price: 750, desc: 'In Prime Pan Pizza or Thin Crust Pizza' },
    { name: 'Double Feast Meal - 2 Medium Pizza', sku: 'DFM-02', cat: 'Double Feast Meal', brand: 'Deals & Combos', unit: 'Meal', price: 1400, desc: 'In Prime Pan Pizza or Thin Crust Pizza' },
    { name: 'Double Feast Meal - 2 Large Pizza', sku: 'DFM-03', cat: 'Double Feast Meal', brand: 'Deals & Combos', unit: 'Meal', price: 1800, desc: 'In Prime Pan Pizza or Thin Crust Pizza' },
    { name: 'Double Feast Meal - 2 Jumbo Pizza', sku: 'DFM-04', cat: 'Double Feast Meal', brand: 'Deals & Combos', unit: 'Meal', price: 2400, desc: 'In Prime Pan Pizza or Thin Crust Pizza' },

    // 3. PIZZA CRUST & PRICES
    { name: 'Prime Pan Pizza (Small)', sku: 'PZ-PP-S', cat: 'Pizza Crust & Sizes', brand: 'Pizza Kitchen', unit: 'Pizza', price: 450, desc: 'Prime Pan Crust - Small Pizza (Select flavour from Pizza Flavours)' },
    { name: 'Prime Pan Pizza (Medium)', sku: 'PZ-PP-M', cat: 'Pizza Crust & Sizes', brand: 'Pizza Kitchen', unit: 'Pizza', price: 800, desc: 'Prime Pan Crust - Medium Pizza (Select flavour from Pizza Flavours)' },
    { name: 'Prime Pan Pizza (Large)', sku: 'PZ-PP-L', cat: 'Pizza Crust & Sizes', brand: 'Pizza Kitchen', unit: 'Pizza', price: 999, desc: 'Prime Pan Crust - Large Pizza (Select flavour from Pizza Flavours)' },
    { name: 'Prime Pan Pizza (Jumbo)', sku: 'PZ-PP-J', cat: 'Pizza Crust & Sizes', brand: 'Pizza Kitchen', unit: 'Pizza', price: 1299, desc: 'Prime Pan Crust - Jumbo Pizza (Select flavour from Pizza Flavours)' },

    { name: 'Thin Crust Pizza (Medium)', sku: 'PZ-TC-M', cat: 'Pizza Crust & Sizes', brand: 'Pizza Kitchen', unit: 'Pizza', price: 800, desc: 'Thin Crust - Medium Pizza (Select flavour from Pizza Flavours)' },
    { name: 'Thin Crust Pizza (Large)', sku: 'PZ-TC-L', cat: 'Pizza Crust & Sizes', brand: 'Pizza Kitchen', unit: 'Pizza', price: 999, desc: 'Thin Crust - Large Pizza (Select flavour from Pizza Flavours)' },
    { name: 'Thin Crust Pizza (Jumbo)', sku: 'PZ-TC-J', cat: 'Pizza Crust & Sizes', brand: 'Pizza Kitchen', unit: 'Pizza', price: 1299, desc: 'Thin Crust - Jumbo Pizza (Select flavour from Pizza Flavours)' },

    { name: 'Hand Tossed Pizza (Medium)', sku: 'PZ-HT-M', cat: 'Pizza Crust & Sizes', brand: 'Pizza Kitchen', unit: 'Pizza', price: 800, desc: 'Hand Tossed Crust - Medium Pizza (Select flavour from Pizza Flavours)' },
    { name: 'Hand Tossed Pizza (Large)', sku: 'PZ-HT-L', cat: 'Pizza Crust & Sizes', brand: 'Pizza Kitchen', unit: 'Pizza', price: 999, desc: 'Hand Tossed Crust - Large Pizza (Select flavour from Pizza Flavours)' },
    { name: 'Hand Tossed Pizza (Jumbo)', sku: 'PZ-HT-J', cat: 'Pizza Crust & Sizes', brand: 'Pizza Kitchen', unit: 'Pizza', price: 1299, desc: 'Hand Tossed Crust - Jumbo Pizza (Select flavour from Pizza Flavours)' },

    { name: 'Kabab Crust Pizza (Large)', sku: 'PZ-KC-L', cat: 'Pizza Crust & Sizes', brand: 'Pizza Kitchen', unit: 'Pizza', price: 1250, desc: 'Kabab Crust - Large Pizza (Select flavour from Pizza Flavours)' },
    { name: 'Kabab Crust Pizza (Jumbo)', sku: 'PZ-KC-J', cat: 'Pizza Crust & Sizes', brand: 'Pizza Kitchen', unit: 'Pizza', price: 1550, desc: 'Kabab Crust - Jumbo Pizza (Select flavour from Pizza Flavours)' },

    { name: 'Crown Crust Pizza (Large)', sku: 'PZ-CC-L', cat: 'Pizza Crust & Sizes', brand: 'Pizza Kitchen', unit: 'Pizza', price: 1250, desc: 'Crown Crust - Large Pizza (Select flavour from Pizza Flavours)' },
    { name: 'Crown Crust Pizza (Jumbo)', sku: 'PZ-CC-J', cat: 'Pizza Crust & Sizes', brand: 'Pizza Kitchen', unit: 'Pizza', price: 1550, desc: 'Crown Crust - Jumbo Pizza (Select flavour from Pizza Flavours)' },

    { name: 'Lava Dish (Small)', sku: 'PZ-LD-S', cat: 'Pizza Crust & Sizes', brand: 'Pizza Kitchen', unit: 'Pizza', price: 600, desc: 'Lava Dish Pizza - Small (Select flavour from Pizza Flavours)' },
    { name: 'Lava Dish (Medium)', sku: 'PZ-LD-M', cat: 'Pizza Crust & Sizes', brand: 'Pizza Kitchen', unit: 'Pizza', price: 1050, desc: 'Lava Dish Pizza - Medium (Select flavour from Pizza Flavours)' },

    // 4. PIZZA FLAVOURS (Add-on flavour selector for kitchen/receipt)
    { name: 'Pizza Flavour: Tikka', sku: 'FLV-01', cat: 'Pizza Flavours', brand: 'Pizza Kitchen', unit: 'Flavour', price: 0, desc: 'Pizza flavour option (price included in Pizza Crust & Size)' },
    { name: 'Pizza Flavour: Fajita', sku: 'FLV-02', cat: 'Pizza Flavours', brand: 'Pizza Kitchen', unit: 'Flavour', price: 0, desc: 'Pizza flavour option (price included in Pizza Crust & Size)' },
    { name: 'Pizza Flavour: Sicilian', sku: 'FLV-03', cat: 'Pizza Flavours', brand: 'Pizza Kitchen', unit: 'Flavour', price: 0, desc: 'Pizza flavour option (price included in Pizza Crust & Size)' },
    { name: 'Pizza Flavour: Mughlai Peri Kick', sku: 'FLV-04', cat: 'Pizza Flavours', brand: 'Pizza Kitchen', unit: 'Flavour', price: 0, desc: 'Pizza flavour option (price included in Pizza Crust & Size)' },
    { name: 'Pizza Flavour: Nawabi 1000 AXE', sku: 'FLV-05', cat: 'Pizza Flavours', brand: 'Pizza Kitchen', unit: 'Flavour', price: 0, desc: 'Pizza flavour option (price included in Pizza Crust & Size)' },
    { name: 'Pizza Flavour: Chicken Supreme', sku: 'FLV-06', cat: 'Pizza Flavours', brand: 'Pizza Kitchen', unit: 'Flavour', price: 0, desc: 'Pizza flavour option (price included in Pizza Crust & Size)' },
    { name: 'Pizza Flavour: Arabian Ranch', sku: 'FLV-07', cat: 'Pizza Flavours', brand: 'Pizza Kitchen', unit: 'Flavour', price: 0, desc: 'Pizza flavour option (price included in Pizza Crust & Size)' },
    { name: 'Pizza Flavour: Cheese Lover', sku: 'FLV-08', cat: 'Pizza Flavours', brand: 'Pizza Kitchen', unit: 'Flavour', price: 0, desc: 'Pizza flavour option (price included in Pizza Crust & Size)' },
    { name: 'Pizza Flavour: Italian Bite', sku: 'FLV-09', cat: 'Pizza Flavours', brand: 'Pizza Kitchen', unit: 'Flavour', price: 0, desc: 'Pizza flavour option (price included in Pizza Crust & Size)' },
    { name: 'Pizza Flavour: Creamy Pro Max', sku: 'FLV-10', cat: 'Pizza Flavours', brand: 'Pizza Kitchen', unit: 'Flavour', price: 0, desc: 'Pizza flavour option (price included in Pizza Crust & Size)' },
    { name: 'Pizza Flavour: Afgani Tikka', sku: 'FLV-11', cat: 'Pizza Flavours', brand: 'Pizza Kitchen', unit: 'Flavour', price: 0, desc: 'Pizza flavour option (price included in Pizza Crust & Size)' },
    { name: 'Pizza Flavour: Malai Boti', sku: 'FLV-12', cat: 'Pizza Flavours', brand: 'Pizza Kitchen', unit: 'Flavour', price: 0, desc: 'Pizza flavour option (price included in Pizza Crust & Size)' },
    { name: 'Pizza Flavour: Mamamia Classic', sku: 'FLV-13', cat: 'Pizza Flavours', brand: 'Pizza Kitchen', unit: 'Flavour', price: 0, desc: 'Pizza flavour option (price included in Pizza Crust & Size)' },
    { name: "Pizza Flavour: Veggie's Blaster", sku: 'FLV-14', cat: 'Pizza Flavours', brand: 'Pizza Kitchen', unit: 'Flavour', price: 0, desc: 'Pizza flavour option (price included in Pizza Crust & Size)' },
    { name: "Pizza Flavour: Creamy & Veggie's", sku: 'FLV-15', cat: 'Pizza Flavours', brand: 'Pizza Kitchen', unit: 'Flavour', price: 0, desc: 'Pizza flavour option (price included in Pizza Crust & Size)' },
    { name: 'Pizza Flavour: Creamy Tikka', sku: 'FLV-16', cat: 'Pizza Flavours', brand: 'Pizza Kitchen', unit: 'Flavour', price: 0, desc: 'Pizza flavour option (price included in Pizza Crust & Size)' },
    { name: 'Pizza Flavour: Beef Pepperoni', sku: 'FLV-17', cat: 'Pizza Flavours', brand: 'Pizza Kitchen', unit: 'Flavour', price: 0, desc: 'Pizza flavour option (price included in Pizza Crust & Size)' },
    { name: 'Pizza Flavour: Kababish AXE', sku: 'FLV-18', cat: 'Pizza Flavours', brand: 'Pizza Kitchen', unit: 'Flavour', price: 0, desc: 'Pizza flavour option (price included in Pizza Crust & Size)' },

    // 5. EXTRA TOPPINGS
    { name: 'Extra Cheese (Small)', sku: 'TOP-S-CHS', cat: 'Extra Toppings', brand: 'Pizza Kitchen', unit: 'Topping', price: 80, desc: 'Extra cheese topping for Small pizza' },
    { name: 'Extra Meat (Small)', sku: 'TOP-S-MT', cat: 'Extra Toppings', brand: 'Pizza Kitchen', unit: 'Topping', price: 80, desc: 'Extra meat topping for Small pizza' },
    { name: 'Extra Cheese (Medium)', sku: 'TOP-M-CHS', cat: 'Extra Toppings', brand: 'Pizza Kitchen', unit: 'Topping', price: 100, desc: 'Extra cheese topping for Medium pizza' },
    { name: 'Extra Meat (Medium)', sku: 'TOP-M-MT', cat: 'Extra Toppings', brand: 'Pizza Kitchen', unit: 'Topping', price: 100, desc: 'Extra meat topping for Medium pizza' },
    { name: 'Extra Cheese (Large)', sku: 'TOP-L-CHS', cat: 'Extra Toppings', brand: 'Pizza Kitchen', unit: 'Topping', price: 150, desc: 'Extra cheese topping for Large pizza' },
    { name: 'Extra Meat (Large)', sku: 'TOP-L-MT', cat: 'Extra Toppings', brand: 'Pizza Kitchen', unit: 'Topping', price: 150, desc: 'Extra meat topping for Large pizza' },
    { name: 'Extra Cheese (Jumbo)', sku: 'TOP-J-CHS', cat: 'Extra Toppings', brand: 'Pizza Kitchen', unit: 'Topping', price: 200, desc: 'Extra cheese topping for Jumbo pizza' },
    { name: 'Extra Meat (Jumbo)', sku: 'TOP-J-MT', cat: 'Extra Toppings', brand: 'Pizza Kitchen', unit: 'Topping', price: 200, desc: 'Extra meat topping for Jumbo pizza' },

    // 6. APPETIZERS
    { name: 'Creamy Pasta (Half)', sku: 'APP-CP-H', cat: 'Appetizers', brand: 'Appetizer & Grill Station', unit: 'Half', price: 400, desc: 'Creamy Pasta - Half serving' },
    { name: 'Creamy Pasta (Full)', sku: 'APP-CP-F', cat: 'Appetizers', brand: 'Appetizer & Grill Station', unit: 'Full', price: 700, desc: 'Creamy Pasta - Full serving' },
    { name: 'Chicken Lasagne (Half)', sku: 'APP-CL-H', cat: 'Appetizers', brand: 'Appetizer & Grill Station', unit: 'Half', price: 400, desc: 'Chicken Lasagne - Half serving' },
    { name: 'Chicken Lasagne (Full)', sku: 'APP-CL-F', cat: 'Appetizers', brand: 'Appetizer & Grill Station', unit: 'Full', price: 700, desc: 'Chicken Lasagne - Full serving' },
    { name: 'Veggi Pasta (Half)', sku: 'APP-VP-H', cat: 'Appetizers', brand: 'Appetizer & Grill Station', unit: 'Half', price: 350, desc: 'Veggi Pasta - Half serving' },
    { name: 'Veggi Pasta (Full)', sku: 'APP-VP-F', cat: 'Appetizers', brand: 'Appetizer & Grill Station', unit: 'Full', price: 700, desc: 'Veggi Pasta - Full serving' },
    { name: 'Veggi Lasagne (Half)', sku: 'APP-VL-H', cat: 'Appetizers', brand: 'Appetizer & Grill Station', unit: 'Half', price: 400, desc: 'Veggi Lasagne - Half serving' },
    { name: 'Veggi Lasagne (Full)', sku: 'APP-VL-F', cat: 'Appetizers', brand: 'Appetizer & Grill Station', unit: 'Full', price: 700, desc: 'Veggi Lasagne - Full serving' },
    { name: 'Chicken Nuggets (6 Pcs)', sku: 'APP-CN-6', cat: 'Appetizers', brand: 'Appetizer & Grill Station', unit: '6 Pcs', price: 400, desc: 'Crispy Chicken Nuggets - 6 Pieces' },
    { name: 'Chicken Nuggets (12 Pcs)', sku: 'APP-CN-12', cat: 'Appetizers', brand: 'Appetizer & Grill Station', unit: '12 Pcs', price: 750, desc: 'Crispy Chicken Nuggets - 12 Pieces' },
    { name: 'Hot & Spicy Wings (6 Pcs)', sku: 'APP-HSW-6', cat: 'Appetizers', brand: 'Appetizer & Grill Station', unit: '6 Pcs', price: 450, desc: 'Hot & Spicy Wings - 6 Pieces' },
    { name: 'Hot & Spicy Wings (12 Pcs)', sku: 'APP-HSW-12', cat: 'Appetizers', brand: 'Appetizer & Grill Station', unit: '12 Pcs', price: 800, desc: 'Hot & Spicy Wings - 12 Pieces' },
    { name: 'Oven Baked Wings (6 Pcs)', sku: 'APP-OBW-6', cat: 'Appetizers', brand: 'Appetizer & Grill Station', unit: '6 Pcs', price: 380, desc: 'Oven Baked Wings - 6 Pieces' },
    { name: 'Oven Baked Wings (12 Pcs)', sku: 'APP-OBW-12', cat: 'Appetizers', brand: 'Appetizer & Grill Station', unit: '12 Pcs', price: 700, desc: 'Oven Baked Wings - 12 Pieces' },
    { name: 'Chicken Strips (6 Pcs)', sku: 'APP-CS-6', cat: 'Appetizers', brand: 'Appetizer & Grill Station', unit: '6 Pcs', price: 500, desc: 'Crispy Chicken Strips - 6 Pieces' },

    // 7. ROLLS
    { name: 'Chicken Mayo Roll', sku: 'ROL-01', cat: 'Rolls', brand: 'Roll & Sandwich Counter', unit: 'Roll', price: 230, desc: 'Chicken Mayo Roll' },
    { name: 'Crispy Chicken Roll', sku: 'ROL-02', cat: 'Rolls', brand: 'Roll & Sandwich Counter', unit: 'Roll', price: 250, desc: 'Crispy Chicken Roll' },
    { name: 'Malai Boti Roll', sku: 'ROL-03', cat: 'Rolls', brand: 'Roll & Sandwich Counter', unit: 'Roll', price: 250, desc: 'Malai Boti Roll' },
    { name: 'Pizza Roll', sku: 'ROL-04', cat: 'Rolls', brand: 'Roll & Sandwich Counter', unit: 'Roll', price: 350, desc: 'Pizza Roll' },
    { name: 'Spicy Pizza Roll', sku: 'ROL-05', cat: 'Rolls', brand: 'Roll & Sandwich Counter', unit: 'Roll', price: 350, desc: 'Spicy Pizza Roll' },
    { name: 'Special 1000 Axe Roll', sku: 'ROL-06', cat: 'Rolls', brand: 'Roll & Sandwich Counter', unit: 'Roll', price: 300, desc: 'Special 1000 Axe Roll' },

    // 8. SANDWICHES & CALZONES
    { name: 'Mexican Sandwich', sku: 'SC-01', cat: 'Sandwiches & Calzones', brand: 'Roll & Sandwich Counter', unit: 'Serving', price: 450, desc: 'Mexican Sandwich' },
    { name: 'Cheese Steak Sandwich', sku: 'SC-02', cat: 'Sandwiches & Calzones', brand: 'Roll & Sandwich Counter', unit: 'Serving', price: 650, desc: 'Cheese Steak Sandwich' },
    { name: 'Creamy Calzon', sku: 'SC-03', cat: 'Sandwiches & Calzones', brand: 'Roll & Sandwich Counter', unit: 'Serving', price: 499, desc: 'Creamy Calzon' },
    { name: 'Spicy Creamy Calzon', sku: 'SC-04', cat: 'Sandwiches & Calzones', brand: 'Roll & Sandwich Counter', unit: 'Serving', price: 499, desc: 'Spicy Creamy Calzon' },
    { name: 'Malai Calzon', sku: 'SC-05', cat: 'Sandwiches & Calzones', brand: 'Roll & Sandwich Counter', unit: 'Serving', price: 499, desc: 'Malai Calzon (PDF: Rs. 499 / Menu image: Rs. 350)' },
    { name: 'Veggi Calzon', sku: 'SC-06', cat: 'Sandwiches & Calzones', brand: 'Roll & Sandwich Counter', unit: 'Serving', price: 350, desc: 'Veggi Calzon (PDF: Rs. 350 / Menu image: Rs. 450)' },
    { name: 'Veggi Sandwich', sku: 'SC-07', cat: 'Sandwiches & Calzones', brand: 'Roll & Sandwich Counter', unit: 'Serving', price: 450, desc: 'Veggi Sandwich' },

    // 9. BURGERS (Prices not listed on menu)
    { name: 'Chicken Burger', sku: 'BRG-01', cat: 'Burgers', brand: 'Burger & Broast Station', unit: 'Piece', price: 0, desc: 'Chicken Burger (Set price in Products)' },
    { name: 'Chicken Cheese Burger', sku: 'BRG-02', cat: 'Burgers', brand: 'Burger & Broast Station', unit: 'Piece', price: 0, desc: 'Chicken Cheese Burger (Set price in Products)' },
    { name: 'Zingar Burger', sku: 'BRG-03', cat: 'Burgers', brand: 'Burger & Broast Station', unit: 'Piece', price: 0, desc: 'Zingar Burger (Set price in Products)' },
    { name: 'Mighty Burger', sku: 'BRG-04', cat: 'Burgers', brand: 'Burger & Broast Station', unit: 'Piece', price: 0, desc: 'Mighty Burger (Set price in Products)' },
    { name: 'Krunch Burger', sku: 'BRG-05', cat: 'Burgers', brand: 'Burger & Broast Station', unit: 'Piece', price: 0, desc: 'Krunch Burger (Set price in Products)' },
    { name: 'Roasted 1000 Axe Beef Burger', sku: 'BRG-06', cat: 'Burgers', brand: 'Burger & Broast Station', unit: 'Piece', price: 0, desc: 'Roasted 1000 Axe Beef Burger (Set price in Products)' },
    { name: 'Special 1000 Axe Crispy Burger', sku: 'BRG-07', cat: 'Burgers', brand: 'Burger & Broast Station', unit: 'Piece', price: 0, desc: 'Special 1000 Axe Crispy Burger (Set price in Products)' },
    { name: 'Beef Smash Burger', sku: 'BRG-08', cat: 'Burgers', brand: 'Burger & Broast Station', unit: 'Piece', price: 0, desc: 'Beef Smash Burger (Set price in Products)' },
    { name: 'Beef Double Dacker', sku: 'BRG-09', cat: 'Burgers', brand: 'Burger & Broast Station', unit: 'Piece', price: 0, desc: 'Beef Double Dacker (Set price in Products)' },
    { name: 'Chicken Steak Burger', sku: 'BRG-10', cat: 'Burgers', brand: 'Burger & Broast Station', unit: 'Piece', price: 0, desc: 'Chicken Steak Burger (Set price in Products)' },

    // 10. BROAST STYLES
    { name: 'American Broast (2 Pcs)', sku: 'BRS-01', cat: 'Broast Styles', brand: 'Burger & Broast Station', unit: '2 Pcs', price: 450, desc: 'American Broast - 2 Pieces' },
    { name: 'American Broast (2 Pcs) With Fries', sku: 'BRS-02', cat: 'Broast Styles', brand: 'Burger & Broast Station', unit: '2 Pcs', price: 500, desc: 'American Broast - 2 Pieces with Fries' },
    { name: 'American Half Broast With Fries', sku: 'BRS-03', cat: 'Broast Styles', brand: 'Burger & Broast Station', unit: 'Half Broast', price: 650, desc: 'American Half Broast with Fries' },
    { name: 'Injected Broast (2 Pcs)', sku: 'BRS-04', cat: 'Broast Styles', brand: 'Burger & Broast Station', unit: '2 Pcs', price: 500, desc: 'Injected Broast - 2 Pieces' },
    { name: 'Injected Broast (2 Pcs) With Fries', sku: 'BRS-05', cat: 'Broast Styles', brand: 'Burger & Broast Station', unit: '2 Pcs', price: 599, desc: 'Injected Broast - 2 Pieces with Fries' },
    { name: 'Injected Half Broast With Fries', sku: 'BRS-06', cat: 'Broast Styles', brand: 'Burger & Broast Station', unit: 'Half Broast', price: 750, desc: 'Injected Half Broast with Fries' },

    // 11. FRIES
    { name: 'Plain Fries', sku: 'FRS-01', cat: 'Fries', brand: 'Fries & Sides', unit: 'Serving', price: 250, desc: 'Plain Fries' },
    { name: 'Masala Fries', sku: 'FRS-02', cat: 'Fries', brand: 'Fries & Sides', unit: 'Serving', price: 250, desc: 'Masala Fries' },
    { name: 'Mayo Fries', sku: 'FRS-03', cat: 'Fries', brand: 'Fries & Sides', unit: 'Serving', price: 300, desc: 'Mayo Fries' },
    { name: 'Spicy Sauce Fries', sku: 'FRS-04', cat: 'Fries', brand: 'Fries & Sides', unit: 'Serving', price: 350, desc: 'Spicy Sauce Fries' },
    { name: 'Pizza Fries (Half)', sku: 'FRS-05', cat: 'Fries', brand: 'Fries & Sides', unit: 'Half', price: 400, desc: 'Pizza Fries - Half serving' },
    { name: 'Pizza Fries (Full)', sku: 'FRS-06', cat: 'Fries', brand: 'Fries & Sides', unit: 'Full', price: 700, desc: 'Pizza Fries - Full serving' },
    { name: 'Loaded Fries', sku: 'FRS-07', cat: 'Fries', brand: 'Fries & Sides', unit: 'Serving', price: 650, desc: 'Loaded Fries' },
  ];

  for (let i = 0; i < menuItems.length; i++) {
    const item = menuItems[i];
    const barcode = `1000${String(i + 1).padStart(8, '0')}`;
    const minPrice = item.price > 0 ? Math.round(item.price * 0.9) : 0;

    const product = await prisma.product.upsert({
      where: { sku: item.sku },
      update: {
        name: item.name,
        description: item.desc,
        categoryId: categoriesMap[item.cat],
        brandId: brandsMap[item.brand],
        unitId: unitsMap[item.unit],
        purchasePrice: 0,
        wholesalePrice: item.price,
        retailPrice: item.price,
        minimumPrice: minPrice,
        status: 'ACTIVE',
      },
      create: {
        name: item.name,
        sku: item.sku,
        barcode,
        description: item.desc,
        categoryId: categoriesMap[item.cat],
        brandId: brandsMap[item.brand],
        unitId: unitsMap[item.unit],
        purchasePrice: 0,
        wholesalePrice: item.price,
        retailPrice: item.price,
        minimumPrice: minPrice,
        minimumStock: 0,
        openingStock: 9999,
        currentStock: 9999,
        taxPercentage: 0,
        status: 'ACTIVE',
      },
    });

    await prisma.warehouseStock.upsert({
      where: {
        productId_warehouseId: {
          productId: product.id,
          warehouseId: defaultWarehouse.id,
        },
      },
      update: {},
      create: {
        productId: product.id,
        warehouseId: defaultWarehouse.id,
        stock: 9999,
      },
    });
  }
  console.log(`Seeded ${menuItems.length} 1000 AXE PIZZA menu items.`);

  // 12. Seed Restaurant Suppliers
  const supplierData = [
    { name: 'Fresh Poultry & Meat Suppliers', phone: '0300-1112233', email: 'orders@freshpoultry.pk', address: 'Saddar Food Market' },
    { name: 'Metro Cash & Carry', phone: '0300-2223344', email: 'wholesale@metro.pk', address: 'Ring Road Commercial' },
    { name: 'Beverage Distributors', phone: '0300-3334455', email: 'supply@beverages.pk', address: 'Industrial Area, Block B' },
  ];
  for (let i = 0; i < supplierData.length; i++) {
    const s = supplierData[i];
    const existing = await prisma.supplier.findUnique({ where: { phone: s.phone } });
    if (!existing) {
      const ledgerAcc = await prisma.account.create({
        data: {
          code: `2001-${i + 1}`,
          name: `AP - ${s.name}`,
          type: 'LIABILITY',
          balance: 0,
        },
      });
      await prisma.supplier.create({
        data: {
          name: s.name,
          companyName: s.name,
          phone: s.phone,
          email: s.email,
          address: s.address,
          ledgerAccountId: ledgerAcc.id,
        },
      });
    }
  }
  console.log(`Seeded ${supplierData.length} restaurant suppliers.`);

  // 13. Seed Default Restaurant Customers
  const customerData = [
    { name: 'Dining Customer', phone: '0300-0000001', address: 'Dine-In' },
    { name: 'Takeaway Customer', phone: '0300-0000002', address: 'Takeaway Counter' },
    { name: 'Delivery Customer', phone: '0300-0000003', address: 'Home Delivery' },
  ];
  for (let i = 0; i < customerData.length; i++) {
    const c = customerData[i];
    const existing = await prisma.customer.findUnique({ where: { phone: c.phone } });
    if (!existing) {
      const ledgerAcc = await prisma.account.create({
        data: {
          code: `1201-${i + 1}`,
          name: `AR - ${c.name}`,
          type: 'ASSET',
          balance: 0,
        },
      });
      await prisma.customer.create({
        data: {
          name: c.name,
          phone: c.phone,
          address: c.address,
          ledgerAccountId: ledgerAcc.id,
        },
      });
    }
  }
  console.log(`Seeded ${customerData.length} restaurant customers.`);

  // 14. Seed Restaurant Expense Categories
  const expenseCatNames = [
    'Kitchen Ingredients',
    'Gas & Electricity',
    'Staff Salaries',
    'Packaging & Disposables',
    'Maintenance',
  ];
  for (const name of expenseCatNames) {
    await prisma.expenseCategory.upsert({
      where: { name },
      update: {},
      create: { name },
    });
  }
  console.log(`Seeded ${expenseCatNames.length} expense categories.`);

  console.log('Database seeding completed successfully.');
}

main()
  .catch((e) => {
    console.error('Error during database seed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
