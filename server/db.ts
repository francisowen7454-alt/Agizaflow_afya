import os from 'os';
import Database from 'better-sqlite3';
import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
import { TANZANIA_REGIONS } from './tanzaniaLocations.ts';

function ensureWritableDir(preferred: string, fallbackSubdir: string): string {
  try {
    fs.mkdirSync(preferred, { recursive: true });
    fs.accessSync(preferred, fs.constants.W_OK);
    return preferred;
  } catch {
    const fallback = path.join(os.tmpdir(), 'agizaflow', fallbackSubdir);
    fs.mkdirSync(fallback, { recursive: true });
    return fallback;
  }
}

const DATA_DIR = ensureWritableDir(
  process.env.DATA_DIR
    ? path.resolve(process.env.DATA_DIR)
    : path.resolve(process.cwd(), 'data'),
  'data'
);
const STORAGE_BASE = process.env.STORAGE_DIR
  ? path.resolve(process.env.STORAGE_DIR)
  : path.resolve(process.cwd(), 'storage');
export const EVIDENCE_DIR = ensureWritableDir(path.join(STORAGE_BASE, 'evidence'), 'evidence');
export const MEDIA_DIR = ensureWritableDir(path.join(STORAGE_BASE, 'media'), 'media');

const DB_PATH = path.join(DATA_DIR, 'agizaflow.db');
export const db = new Database(DB_PATH);

try {
  db.pragma('wal_checkpoint(TRUNCATE)');
} catch {
  // Ignore if not currently in WAL mode
}
db.pragma('journal_mode = DELETE');
db.pragma('synchronous = NORMAL');
db.pragma('foreign_keys = ON');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admin_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'owner',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_login_at TEXT
    );

    CREATE TABLE IF NOT EXISTS admin_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT NOT NULL UNIQUE,
      admin_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (admin_id) REFERENCES admin_users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS website_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      business_name TEXT NOT NULL,
      tagline TEXT NOT NULL,
      logo_url TEXT NOT NULL DEFAULT '',
      hero_image_url TEXT NOT NULL,
      hero_headline TEXT NOT NULL,
      hero_subheadline TEXT NOT NULL,
      cta_label TEXT NOT NULL DEFAULT 'NUNUA SASA',
      primary_color TEXT NOT NULL DEFAULT '#14532D',
      accent_color TEXT NOT NULL DEFAULT '#B45309',
      surface_color TEXT NOT NULL DEFAULT '#FAF8F5',
      contact_phone TEXT NOT NULL DEFAULT '',
      contact_email TEXT NOT NULL DEFAULT '',
      support_hours TEXT NOT NULL DEFAULT '',
      meta_pixel_id TEXT NOT NULL DEFAULT '',
      ga_measurement_id TEXT NOT NULL DEFAULT '',
      privacy_notice TEXT NOT NULL,
      compliance_disclaimer TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS delivery_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      domestic_delivery_enabled INTEGER NOT NULL DEFAULT 1,
      international_delivery_enabled INTEGER NOT NULL DEFAULT 1,
      pickup_enabled INTEGER NOT NULL DEFAULT 1,
      pickup_hub_label TEXT NOT NULL,
      pickup_instructions TEXT NOT NULL,
      private_pickup_address TEXT NOT NULL DEFAULT '',
      default_fee_note TEXT NOT NULL DEFAULT 'Delivery charges will be confirmed by the seller.',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      ingredients TEXT NOT NULL,
      manufacturer_details TEXT NOT NULL,
      intended_use TEXT NOT NULL,
      instructions TEXT NOT NULL,
      warnings TEXT NOT NULL,
      regulatory_info TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS packages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      code TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      price_tzs INTEGER NOT NULL,
      image_url TEXT NOT NULL,
      details TEXT NOT NULL,
      dosage_duration TEXT NOT NULL,
      emergency_phone TEXT NOT NULL DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (product_id) REFERENCES products(id)
    );

    CREATE TABLE IF NOT EXISTS countries (
      iso_code TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone_code TEXT NOT NULL DEFAULT '',
      enabled INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS regions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL UNIQUE,
      zone TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS districts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      region_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      UNIQUE(region_id, name),
      FOREIGN KEY (region_id) REFERENCES regions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS transport_companies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      provider_type TEXT NOT NULL,
      scope TEXT NOT NULL CHECK (scope IN ('domestic', 'international')),
      coverage_json TEXT NOT NULL DEFAULT '["ALL"]',
      contact_phone TEXT NOT NULL DEFAULT '',
      contact_info TEXT NOT NULL DEFAULT '',
      fee_type TEXT NOT NULL CHECK (fee_type IN ('fixed', 'quote')) DEFAULT 'quote',
      fixed_fee_tzs INTEGER,
      fee_notes TEXT NOT NULL DEFAULT '',
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS payment_methods (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      provider_name TEXT NOT NULL,
      method_type TEXT NOT NULL CHECK (method_type IN ('mobile_money', 'bank', 'other')),
      account_number TEXT NOT NULL DEFAULT '',
      account_holder_name TEXT NOT NULL DEFAULT '',
      bank_name TEXT NOT NULL DEFAULT '',
      bank_branch TEXT NOT NULL DEFAULT '',
      instructions TEXT NOT NULL DEFAULT '',
      reference_required INTEGER NOT NULL DEFAULT 1,
      active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS whatsapp_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      admin_whatsapp_number TEXT NOT NULL DEFAULT '',
      api_mode TEXT NOT NULL CHECK (api_mode IN ('cloud_api', 'click_to_chat')) DEFAULT 'click_to_chat',
      phone_number_id TEXT NOT NULL DEFAULT '',
      business_account_id TEXT NOT NULL DEFAULT '',
      template_name TEXT NOT NULL DEFAULT '',
      notify_on_new_order INTEGER NOT NULL DEFAULT 1,
      notify_on_payment_evidence INTEGER NOT NULL DEFAULT 1,
      notify_customer_updates INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      whatsapp_phone TEXT NOT NULL DEFAULT '',
      alt_phone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT NOT NULL UNIQUE,
      tracking_token TEXT NOT NULL UNIQUE,
      idempotency_key TEXT NOT NULL UNIQUE,
      customer_id INTEGER NOT NULL,
      location_scope TEXT NOT NULL CHECK (location_scope IN ('tanzania', 'international')),
      country_code TEXT NOT NULL,
      country_name TEXT NOT NULL,
      region_name TEXT NOT NULL DEFAULT '',
      district_name TEXT NOT NULL DEFAULT '',
      state_province TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      postal_code TEXT NOT NULL DEFAULT '',
      specific_location TEXT NOT NULL,
      fulfillment_method TEXT NOT NULL CHECK (fulfillment_method IN ('delivery', 'pickup')),
      transport_company_id INTEGER,
      transport_company_name TEXT NOT NULL DEFAULT '',
      pickup_collector_type TEXT CHECK (pickup_collector_type IN ('self', 'other')),
      collector_name TEXT NOT NULL DEFAULT '',
      collector_phone TEXT NOT NULL DEFAULT '',
      pickup_location_choice TEXT NOT NULL DEFAULT '',
      package_id INTEGER NOT NULL,
      package_name TEXT NOT NULL,
      package_price_tzs INTEGER NOT NULL,
      delivery_fee_tzs INTEGER,
      delivery_fee_pending INTEGER NOT NULL DEFAULT 1,
      total_payable_tzs INTEGER NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'AWAITING_PAYMENT',
      order_status TEXT NOT NULL DEFAULT 'NEW',
      payment_method_id INTEGER,
      payment_method_name TEXT NOT NULL DEFAULT '',
      rejection_reason TEXT NOT NULL DEFAULT '',
      more_info_request TEXT NOT NULL DEFAULT '',
      utm_source TEXT NOT NULL DEFAULT '',
      utm_medium TEXT NOT NULL DEFAULT '',
      utm_campaign TEXT NOT NULL DEFAULT '',
      utm_content TEXT NOT NULL DEFAULT '',
      utm_term TEXT NOT NULL DEFAULT '',
      landing_package_slug TEXT NOT NULL DEFAULT '',
      consent_analytics INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (customer_id) REFERENCES customers(id),
      FOREIGN KEY (package_id) REFERENCES packages(id)
    );

    CREATE INDEX IF NOT EXISTS idx_orders_order_number ON orders(order_number);
    CREATE INDEX IF NOT EXISTS idx_orders_payment_status ON orders(payment_status);
    CREATE INDEX IF NOT EXISTS idx_orders_order_status ON orders(order_status);
    CREATE INDEX IF NOT EXISTS idx_orders_customer_id ON orders(customer_id);
    CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at);

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      package_id INTEGER NOT NULL,
      package_name TEXT NOT NULL,
      unit_price_tzs INTEGER NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      line_total_tzs INTEGER NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
      FOREIGN KEY (package_id) REFERENCES packages(id)
    );

    CREATE TABLE IF NOT EXISTS payment_evidence (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      payer_name TEXT NOT NULL,
      payer_phone TEXT NOT NULL,
      transaction_reference TEXT NOT NULL DEFAULT '',
      file_name TEXT NOT NULL,
      original_filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      submitted_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_payment_evidence_order_id ON payment_evidence(order_id);

    CREATE TABLE IF NOT EXISTS payment_verification_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      action TEXT NOT NULL,
      previous_payment_status TEXT NOT NULL,
      new_payment_status TEXT NOT NULL,
      previous_order_status TEXT NOT NULL,
      new_order_status TEXT NOT NULL,
      admin_id INTEGER,
      admin_name TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notification_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER,
      recipient_type TEXT NOT NULL CHECK (recipient_type IN ('admin', 'customer')),
      channel TEXT NOT NULL,
      recipient_contact TEXT NOT NULL DEFAULT '',
      event_type TEXT NOT NULL,
      message_body TEXT NOT NULL,
      delivery_status TEXT NOT NULL,
      provider_response TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE SET NULL
    );
    CREATE TABLE IF NOT EXISTS testimonials (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      author_name TEXT NOT NULL,
      author_location TEXT NOT NULL DEFAULT '',
      package_name TEXT NOT NULL DEFAULT '',
      media_type TEXT NOT NULL CHECK (media_type IN ('image', 'video', 'audio')),
      media_url TEXT NOT NULL,
      caption TEXT NOT NULL DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL DEFAULT '',
      whatsapp_phone TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL DEFAULT '',
      google_sub TEXT NOT NULL DEFAULT '',
      auth_provider TEXT NOT NULL CHECK (auth_provider IN ('email', 'google')) DEFAULT 'email',
      email_verified INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES user_accounts(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS email_verification_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      email TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      consumed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES user_accounts(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_otp_user_email ON email_verification_codes(user_id, email);

    CREATE TABLE IF NOT EXISTS campaign_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      title TEXT NOT NULL,
      slug_code TEXT NOT NULL UNIQUE,
      target_path TEXT NOT NULL DEFAULT '/',
      utm_source TEXT NOT NULL DEFAULT '',
      utm_medium TEXT NOT NULL DEFAULT '',
      utm_campaign TEXT NOT NULL DEFAULT '',
      clicks_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES user_accounts(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_campaign_slug ON campaign_links(slug_code);

    CREATE TABLE IF NOT EXISTS admin_invite_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code_hash TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL DEFAULT 'supervisor',
      created_by_admin_id INTEGER,
      used_by_admin_id INTEGER,
      expires_at TEXT NOT NULL,
      consumed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (created_by_admin_id) REFERENCES admin_users(id) ON DELETE SET NULL,
      FOREIGN KEY (used_by_admin_id) REFERENCES admin_users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS app_secrets (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS push_vapid_keys (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      public_key TEXT NOT NULL,
      private_key TEXT NOT NULL,
      subject TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_push_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_id INTEGER NOT NULL,
      endpoint TEXT NOT NULL UNIQUE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      user_agent TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_used_at TEXT,
      FOREIGN KEY (admin_id) REFERENCES admin_users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS admin_notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER,
      order_number TEXT NOT NULL DEFAULT '',
      event_type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      url TEXT NOT NULL DEFAULT '/admin',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE SET NULL
    );
  `);

  const customerCols = db.prepare('PRAGMA table_info(customers)').all() as Array<{ name: string }>;
  if (!customerCols.some((c) => c.name === 'whatsapp_phone')) {
    db.exec("ALTER TABLE customers ADD COLUMN whatsapp_phone TEXT NOT NULL DEFAULT ''");
  }

  const productCols = db.prepare('PRAGMA table_info(products)').all() as Array<{ name: string }>;
  if (!productCols.some((c) => c.name === 'archived')) {
    db.exec('ALTER TABLE products ADD COLUMN archived INTEGER NOT NULL DEFAULT 0');
  }

  const packageCols = db.prepare('PRAGMA table_info(packages)').all() as Array<{ name: string }>;
  if (!packageCols.some((c) => c.name === 'archived')) {
    db.exec('ALTER TABLE packages ADD COLUMN archived INTEGER NOT NULL DEFAULT 0');
  }
  if (!packageCols.some((c) => c.name === 'emergency_phone')) {
    db.exec("ALTER TABLE packages ADD COLUMN emergency_phone TEXT NOT NULL DEFAULT ''");
  }

  const websiteCols = db.prepare('PRAGMA table_info(website_settings)').all() as Array<{ name: string }>;
  if (!websiteCols.some((c) => c.name === 'business_location')) {
    db.exec("ALTER TABLE website_settings ADD COLUMN business_location TEXT NOT NULL DEFAULT ''");
  }

  seedInitialData();
  runKisukariPressureMigration();
  runKisukariFirstPressureSecondMigration();
  runKisukariFirstPressureSecondV2Migration();
}

function runKisukariFirstPressureSecondV2Migration(): void {
  const done = db
    .prepare("SELECT value FROM app_secrets WHERE key = 'migration_kisukari_first_pressure_second_v2'")
    .get() as { value: string } | undefined;
  if (done?.value === 'done') return;

  const tx = db.transaction(() => {
    const pressureProd = db
      .prepare('SELECT id FROM products WHERE name = ? LIMIT 1')
      .get('Virutubisho vya Asili kwa Shinikizo la Damu (Pressure)') as { id: number } | undefined;

    if (pressureProd) {
      const insertPkg = db.prepare(`
        INSERT OR IGNORE INTO packages (
          product_id, code, slug, name, subtitle, price_tzs, image_url, details, dosage_duration, active, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
      `);

      insertPkg.run(
        pressureProd.id,
        'PRESSURE_FULL',
        'pressure-full-package',
        'FULL PACKAGE — PRESSURE',
        'Dozi Kamili ya Shinikizo la Damu (Pressure)',
        360000,
        '/src/assets/images/pressure_kamili_set_1796205048877.jpg',
        'Kifurushi kamili cha virutubisho vya mimea asilia kusaidia kutuliza shinikizo la damu (pressure), kuboresha mzunguko wa damu na kuimarisha afya ya moyo.',
        'Mzunguko kamili (Complete Program)',
        4
      );

      insertPkg.run(
        pressureProd.id,
        'PRESSURE_NUSU',
        'pressure-nusu-package',
        'NUSU PACKAGE — PRESSURE',
        'Kifurushi cha Kati — Shinikizo la Damu (Pressure)',
        220000,
        '/src/assets/images/pressure_msingi_set_1796205050282.jpg',
        'Chaguo la kati linalofaa kwa kuanza au kuendeleza matumizi ya virutubisho vya asili kusaidia uwiano mzuri wa shinikizo la damu (pressure).',
        'Mzunguko wa kati (Half Program)',
        5
      );

      insertPkg.run(
        pressureProd.id,
        'PRESSURE_ROBO',
        'pressure-robo-package',
        'ROBO PACKAGE — PRESSURE',
        'Kifurushi cha Kuanzia — Shinikizo la Damu (Pressure)',
        125000,
        '/src/assets/images/pressure_robo_set_1796205252529.jpg',
        'Kifurushi cha kuanzia kwa wenye changamoto ya pressure ili kusaidia utulivu wa mishipa ya damu, usingizi tulivu na ustawi wa moyo kila siku.',
        'Mzunguko wa awali (Starter Program)',
        6
      );
    }

    // Archive untouched old placeholder product #1 if no packages point to it anymore
    db.prepare(
      `UPDATE products SET archived = 1, updated_at = datetime('now')
       WHERE (name LIKE '%Uzazi%' OR name = 'Mchanganyiko Maalum wa Kisukari na Pressure')
         AND id NOT IN (SELECT DISTINCT product_id FROM packages WHERE archived = 0)`
    ).run();

    db.prepare(
      "INSERT OR REPLACE INTO app_secrets (key, value) VALUES ('migration_kisukari_first_pressure_second_v2', 'done')"
    ).run();
  });

  tx();
}

function runKisukariFirstPressureSecondMigration(): void {
  const done = db
    .prepare("SELECT value FROM app_secrets WHERE key = 'migration_kisukari_first_pressure_second_v1'")
    .get() as { value: string } | undefined;
  if (done?.value === 'done') return;

  const tx = db.transaction(() => {
    const kisukariProd = db
      .prepare('SELECT id FROM products WHERE name = ? LIMIT 1')
      .get('Virutubisho vya Asili kwa Changamoto ya Kisukari') as { id: number } | undefined;
    const pressureProd = db
      .prepare('SELECT id FROM products WHERE name = ? LIMIT 1')
      .get('Virutubisho vya Asili kwa Shinikizo la Damu (Pressure)') as { id: number } | undefined;

    if (kisukariProd) {
      // First 3 packages (FULL, NUSU, ROBO) -> KISUKARI
      db.prepare(
        `UPDATE packages
         SET product_id = ?,
             name = 'FULL PACKAGE — KISUKARI',
             subtitle = 'Dozi Kamili ya Changamoto ya Kisukari',
             details = 'Kifurushi kamili cha virutubisho vya asili kilichokusudiwa kusawazisha kiwango cha sukari kwenye damu, kuongeza nguvu za mwili na kupunguza uchovu wa kisukari.',
             sort_order = 1,
             updated_at = datetime('now')
         WHERE code = 'FULL'`
      ).run(kisukariProd.id);

      db.prepare(
        `UPDATE packages
         SET product_id = ?,
             name = 'NUSU PACKAGE — KISUKARI',
             subtitle = 'Kifurushi cha Kati — Kisukari',
             details = 'Chaguo la kati linalofaa kwa kuanza au kuendeleza matumizi ya virutubisho vya asili kusaidia udhibiti wa sukari mwilini.',
             sort_order = 2,
             updated_at = datetime('now')
         WHERE code = 'NUSU'`
      ).run(kisukariProd.id);

      db.prepare(
        `UPDATE packages
         SET product_id = ?,
             name = 'ROBO PACKAGE — KISUKARI',
             subtitle = 'Kifurushi cha Kuanzia — Kisukari',
             details = 'Kifurushi cha awali kwa wateja wenye changamoto ya kisukari wanaopenda kuanza na dozi fupi ya majaribio.',
             sort_order = 3,
             updated_at = datetime('now')
         WHERE code = 'ROBO'`
      ).run(kisukariProd.id);

      // Archive the old combined placeholder product #1 if no active packages remain on it
      const remainingOnOld = (
        db
          .prepare(
            "SELECT COUNT(*) as c FROM packages p JOIN products pr ON p.product_id = pr.id WHERE pr.name = 'Mchanganyiko Maalum wa Kisukari na Pressure'"
          )
          .get() as { c: number }
      ).c;
      if (remainingOnOld === 0) {
        db.prepare(
          "UPDATE products SET archived = 1, updated_at = datetime('now') WHERE name = 'Mchanganyiko Maalum wa Kisukari na Pressure'"
        ).run();
      }
    }

    if (pressureProd) {
      // Second 3 packages (4, 5, 6) -> PRESSURE
      const oldKisukariPkg = db
        .prepare("SELECT id FROM packages WHERE code = 'KISUKARI' LIMIT 1")
        .get() as { id: number } | undefined;

      if (oldKisukariPkg) {
        db.prepare(
          `UPDATE packages
           SET product_id = ?,
               code = 'PRESSURE_FULL',
               slug = 'pressure-full-package',
               name = 'FULL PACKAGE — PRESSURE',
               subtitle = 'Dozi Kamili ya Shinikizo la Damu (Pressure)',
               price_tzs = 360000,
               image_url = '/src/assets/images/pressure_kamili_set_1796205048877.jpg',
               details = 'Kifurushi kamili cha virutubisho vya mimea asilia kusaidia kutuliza shinikizo la damu (pressure), kuboresha mzunguko wa damu na kuimarisha afya ya moyo.',
               dosage_duration = 'Mzunguko kamili (Complete Program)',
               sort_order = 4,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(pressureProd.id, oldKisukariPkg.id);
      }

      const oldPressure1 = db
        .prepare("SELECT id FROM packages WHERE code = 'PRESSURE_KAMILI' LIMIT 1")
        .get() as { id: number } | undefined;

      if (oldPressure1) {
        db.prepare(
          `UPDATE packages
           SET product_id = ?,
               code = 'PRESSURE_NUSU',
               slug = 'pressure-nusu-package',
               name = 'NUSU PACKAGE — PRESSURE',
               subtitle = 'Kifurushi cha Kati — Shinikizo la Damu (Pressure)',
               price_tzs = 220000,
               image_url = '/src/assets/images/pressure_msingi_set_1796205050282.jpg',
               details = 'Chaguo la kati linalofaa kwa kuanza au kuendeleza matumizi ya virutubisho vya asili kusaidia uwiano mzuri wa shinikizo la damu (pressure).',
               dosage_duration = 'Mzunguko wa kati (Half Program)',
               sort_order = 5,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(pressureProd.id, oldPressure1.id);
      }

      const oldPressure2 = db
        .prepare("SELECT id FROM packages WHERE code = 'PRESSURE_MSINGI' LIMIT 1")
        .get() as { id: number } | undefined;

      if (oldPressure2) {
        db.prepare(
          `UPDATE packages
           SET product_id = ?,
               code = 'PRESSURE_ROBO',
               slug = 'pressure-robo-package',
               name = 'ROBO PACKAGE — PRESSURE',
               subtitle = 'Kifurushi cha Kuanzia — Shinikizo la Damu (Pressure)',
               price_tzs = 125000,
               image_url = '/src/assets/images/pressure_robo_set_1796205252529.jpg',
               details = 'Kifurushi cha kuanzia kwa wenye changamoto ya pressure ili kusaidia utulivu wa mishipa ya damu, usingizi tulivu na ustawi wa moyo kila siku.',
               dosage_duration = 'Mzunguko wa awali (Starter Program)',
               sort_order = 6,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(pressureProd.id, oldPressure2.id);
      }
    }

    db.prepare(
      "INSERT OR REPLACE INTO app_secrets (key, value) VALUES ('migration_kisukari_first_pressure_second_v1', 'done')"
    ).run();
  });

  tx();
}

function runKisukariPressureMigration(): void {
  const alreadyMigrated = db
    .prepare("SELECT value FROM app_secrets WHERE key = 'migration_kisukari_pressure_v1'")
    .get() as { value: string } | undefined;
  if (alreadyMigrated?.value === 'done') return;

  const tx = db.transaction(() => {
    const ws = db
      .prepare('SELECT tagline, hero_headline, hero_subheadline, compliance_disclaimer FROM website_settings WHERE id = 1')
      .get() as
      | {
          tagline: string;
          hero_headline: string;
          hero_subheadline: string;
          compliance_disclaimer: string;
        }
      | undefined;

    if (ws) {
      if (ws.tagline.includes('Uzazi wa Wanaume')) {
        db.prepare("UPDATE website_settings SET tagline = ?, updated_at = datetime('now') WHERE id = 1").run(
          'Suluhisho la Asili kwa Changamoto za Kisukari na Pressure'
        );
      }
      if (ws.hero_headline.includes('Uzazi wa Wanaume')) {
        db.prepare("UPDATE website_settings SET hero_headline = ?, updated_at = datetime('now') WHERE id = 1").run(
          'Ustawi Bora kwa Changamoto za Kisukari na Pressure'
        );
      }
      if (ws.hero_subheadline.includes('FULL, NUSU au ROBO')) {
        db.prepare("UPDATE website_settings SET hero_subheadline = ?, updated_at = datetime('now') WHERE id = 1").run(
          'Chagua kifurushi kinachokufaa kwa ajili ya changamoto za kisukari na shinikizo la damu (pressure). Tunatuma Tanzania nzima na nje ya nchi kwa usiri na uangalifu wa hali ya juu.'
        );
      }
      if (ws.compliance_disclaimer.includes('uzazi wa wanaume')) {
        db.prepare("UPDATE website_settings SET compliance_disclaimer = ?, updated_at = datetime('now') WHERE id = 1").run(
          'Bidhaa hizi ni virutubisho vya asili kusaidia ustawi wa mwili kwa wenye changamoto za kisukari na shinikizo la damu (pressure). Hazikusudiwi kuchukua nafasi ya ushauri, uchunguzi au matibabu ya daktari.'
        );
      }
    }

    const ensureProduct = (
      name: string,
      description: string,
      ingredients: string,
      intendedUse: string,
      instructions: string,
      warnings: string
    ): number => {
      const existing = db.prepare('SELECT id FROM products WHERE name = ? LIMIT 1').get(name) as
        | { id: number }
        | undefined;
      if (existing) return existing.id;
      const res = db
        .prepare(
          `INSERT INTO products (
            name, description, ingredients, manufacturer_details, intended_use, instructions, warnings, regulatory_info
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          name,
          description,
          ingredients,
          'Jina la mtengenezaji na anwani halisi huwekwa na msimamizi wa biashara kupitia Admin Dashboard.',
          intendedUse,
          instructions,
          warnings,
          'Namba ya usajili na taarifa za udhibiti zinaweza kuongezwa na msimamizi baada ya uhakiki.'
        );
      return Number(res.lastInsertRowid);
    };

    ensureProduct(
      'Virutubisho vya Asili kwa Changamoto ya Kisukari',
      'Mchanganyiko wa mimea asilia na virutubisho vilivyoandaliwa kusaidia mwili kudhibiti kiwango cha sukari kwenye damu, kuongeza nguvu na kupunguza uchovu wa kila siku.',
      'Viambato asilia vya kusaidia uwiano wa sukari (ingiza orodha kamili iliyothibitishwa kupitia Admin Dashboard -> Products & Packages).',
      'Kwa watu wenye changamoto ya sukari kupanda au kushuka wanaohitaji msaada wa lishe na virutubisho vya asili.',
      'Tumia kulingana na kipimo kilichoainishwa kwenye kifurushi chako. Pima sukari mara kwa mara na endelea kufuata ushauri wa daktari.',
      'Usizidishe kipimo kilichopendekezwa. Wasiliana na daktari wako kabla ya kubadilisha dawa unazotumia. Weka mbali na watoto.'
    );

    ensureProduct(
      'Virutubisho vya Asili kwa Shinikizo la Damu (Pressure)',
      'Mchanganyiko wa virutubisho vya mimea asilia kusaidia mzunguko mzuri wa damu, kulainisha mishipa ya damu na kutuliza shinikizo la damu (pressure).',
      'Viambato asilia vya kusaidia afya ya moyo na mishipa ya damu (ingiza orodha kamili kupitia Admin Dashboard -> Products & Packages).',
      'Kwa watu wenye changamoto ya shinikizo la damu (pressure ya kupanda au kutokaa sawa) wanaotaka kuimarisha afya ya moyo na mzunguko wa damu.',
      'Fuata maelekezo ya kipimo kwenye kifurushi chako kila siku. Punguza chumvi nyingi na fanya mazoezi mepesi.',
      'Usizidishe kipimo kilichopendekezwa. Endelea na ufuatiliaji wa vipimo vya pressure na ushauri wa mtaalamu wa afya. Weka mbali na watoto.'
    );

    db.prepare(
      "INSERT OR REPLACE INTO app_secrets (key, value) VALUES ('migration_kisukari_pressure_v1', 'done')"
    ).run();
  });

  tx();
}

function seedInitialData(): void {
  const settingsCount = (db.prepare('SELECT COUNT(*) as c FROM website_settings').get() as { c: number }).c;
  if (settingsCount === 0) {
    db.prepare(`
      INSERT INTO website_settings (
        id, business_name, tagline, logo_url, hero_image_url, hero_headline, hero_subheadline,
        cta_label, primary_color, accent_color, surface_color, contact_phone, contact_email,
        support_hours, privacy_notice, compliance_disclaimer
      ) VALUES (
        1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      )
    `).run(
      'AgizaFlow Botanicals',
      'Suluhisho la Asili kwa Changamoto za Kisukari na Pressure',
      '',
      '/src/assets/images/hero_botanical_wellness_1795548957654.jpg',
      'Ustawi Bora kwa Changamoto za Kisukari na Pressure',
      'Chagua kifurushi kinachokufaa kwa ajili ya changamoto za kisukari na shinikizo la damu (pressure). Tunatuma Tanzania nzima na nje ya nchi kwa usiri na uangalifu wa hali ya juu.',
      'NUNUA SASA',
      '#14532D',
      '#B45309',
      '#FAF8F5',
      '',
      '',
      'Jumatatu – Jumamosi, 08:00 – 18:00 EAT',
      'Taarifa zako zote za binafsi, mawasiliano, anwani ya utumaji na ushahidi wa malipo huhifadhiwa kwa siri na hazionyeshwi hadharani.',
      'Bidhaa hizi ni virutubisho vya asili kusaidia ustawi wa mwili kwa wenye changamoto za kisukari na shinikizo la damu (pressure). Hazikusudiwi kuchukua nafasi ya ushauri, uchunguzi au matibabu ya daktari.'
    );
  }

  const deliveryCount = (db.prepare('SELECT COUNT(*) as c FROM delivery_settings').get() as { c: number }).c;
  if (deliveryCount === 0) {
    db.prepare(`
      INSERT INTO delivery_settings (
        id, domestic_delivery_enabled, international_delivery_enabled, pickup_enabled,
        pickup_hub_label, pickup_instructions, private_pickup_address, default_fee_note
      ) VALUES (1, 1, 1, 1, ?, ?, ?, ?)
    `).run(
      'Kituo Kikuu cha Kuchukulia Mizigo (Maelekezo Kamili Hutumwa Baada ya Oda)',
      'Baada ya oda yako kuthibitishwa na malipo kuhakikiwa, utapokea ujumbe wenye maelekezo kamili ya eneo la kuchukulia na muda wa kufika. Tafadhali fika na namba yako ya oda.',
      '',
      'Delivery charges will be confirmed by the seller.'
    );
  }

  const productCount = (db.prepare('SELECT COUNT(*) as c FROM products').get() as { c: number }).c;
  let kisukariProductId = 1;
  let pressureProductId = 2;
  if (productCount === 0) {
    const insertProd = db.prepare(`
      INSERT INTO products (
        name, description, ingredients, manufacturer_details, intended_use, instructions, warnings, regulatory_info
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const res1 = insertProd.run(
      'Virutubisho vya Asili kwa Changamoto ya Kisukari',
      'Mchanganyiko wa mimea asilia na virutubisho vilivyoandaliwa kusaidia mwili kudhibiti kiwango cha sukari kwenye damu, kuongeza nguvu na kupunguza uchovu wa kila siku.',
      'Viambato asilia vya kusaidia uwiano wa sukari (ingiza orodha kamili iliyothibitishwa kupitia Admin Dashboard -> Products & Packages).',
      'Jina la mtengenezaji na anwani halisi huwekwa na msimamizi wa biashara kupitia Admin Dashboard.',
      'Kwa watu wenye changamoto ya sukari kupanda au kushuka wanaohitaji msaada wa lishe na virutubisho vya asili.',
      'Tumia kulingana na kipimo kilichoainishwa kwenye kifurushi chako. Pima sukari mara kwa mara na endelea kufuata ushauri wa daktari.',
      'Usizidishe kipimo kilichopendekezwa. Wasiliana na daktari wako kabla ya kubadilisha dawa unazotumia. Weka mbali na watoto.',
      'Namba ya usajili na taarifa za udhibiti zinaweza kuongezwa na msimamizi baada ya uhakiki.'
    );
    kisukariProductId = Number(res1.lastInsertRowid);

    const res2 = insertProd.run(
      'Virutubisho vya Asili kwa Shinikizo la Damu (Pressure)',
      'Mchanganyiko wa virutubisho vya mimea asilia kusaidia mzunguko mzuri wa damu, kulainisha mishipa ya damu na kutuliza shinikizo la damu (pressure).',
      'Viambato asilia vya kusaidia afya ya moyo na mishipa ya damu (ingiza orodha kamili kupitia Admin Dashboard -> Products & Packages).',
      'Jina la mtengenezaji na anwani halisi huwekwa na msimamizi wa biashara kupitia Admin Dashboard.',
      'Kwa watu wenye changamoto ya shinikizo la damu (pressure ya kupanda au kutokaa sawa) wanaotaka kuimarisha afya ya moyo na mzunguko wa damu.',
      'Fuata maelekezo ya kipimo kwenye kifurushi chako kila siku. Punguza chumvi nyingi na fanya mazoezi mepesi.',
      'Usizidishe kipimo kilichopendekezwa. Endelea na ufuatiliaji wa vipimo vya pressure na ushauri wa mtaalamu wa afya. Weka mbali na watoto.',
      'Namba ya usajili na taarifa za udhibiti zinaweza kuongezwa na msimamizi baada ya uhakiki.'
    );
    pressureProductId = Number(res2.lastInsertRowid);
  } else {
    const existing = db.prepare('SELECT id FROM products ORDER BY id ASC LIMIT 1').get() as { id: number };
    kisukariProductId = existing.id;
    pressureProductId = existing.id;
  }

  const packageCount = (db.prepare('SELECT COUNT(*) as c FROM packages').get() as { c: number }).c;
  if (packageCount === 0) {
    const insertPkg = db.prepare(`
      INSERT INTO packages (
        product_id, code, slug, name, subtitle, price_tzs, image_url, details, dosage_duration, active, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);

    insertPkg.run(
      kisukariProductId,
      'FULL',
      'full-package',
      'FULL PACKAGE — KISUKARI',
      'Dozi Kamili ya Changamoto ya Kisukari',
      489000,
      '/src/assets/images/package_full_set_1795548956814.jpg',
      'Kifurushi kamili cha virutubisho vya asili kilichokusudiwa kusawazisha kiwango cha sukari kwenye damu, kuongeza nguvu za mwili na kupunguza uchovu wa kisukari.',
      'Mzunguko kamili (Complete Program)',
      1
    );

    insertPkg.run(
      kisukariProductId,
      'NUSU',
      'nusu-package',
      'NUSU PACKAGE — KISUKARI',
      'Kifurushi cha Kati — Kisukari',
      244500,
      '/src/assets/images/package_nusu_set_1795548957352.jpg',
      'Chaguo la kati linalofaa kwa kuanza au kuendeleza matumizi ya virutubisho vya asili kusaidia udhibiti wa sukari mwilini.',
      'Mzunguko wa kati (Half Program)',
      2
    );

    insertPkg.run(
      kisukariProductId,
      'ROBO',
      'robo-package',
      'ROBO PACKAGE — KISUKARI',
      'Kifurushi cha Kuanzia — Kisukari',
      122500,
      '/src/assets/images/package_robo_set_1795548959121.jpg',
      'Kifurushi cha awali kwa wateja wenye changamoto ya kisukari wanaopenda kuanza na dozi fupi ya majaribio.',
      'Mzunguko wa awali (Starter Program)',
      3
    );

    insertPkg.run(
      pressureProductId,
      'PRESSURE_FULL',
      'pressure-full-package',
      'FULL PACKAGE — PRESSURE',
      'Dozi Kamili ya Shinikizo la Damu (Pressure)',
      360000,
      '/src/assets/images/pressure_kamili_set_1796205048877.jpg',
      'Kifurushi kamili cha virutubisho vya mimea asilia kusaidia kutuliza shinikizo la damu (pressure), kuboresha mzunguko wa damu na kuimarisha afya ya moyo.',
      'Mzunguko kamili (Complete Program)',
      4
    );

    insertPkg.run(
      pressureProductId,
      'PRESSURE_NUSU',
      'pressure-nusu-package',
      'NUSU PACKAGE — PRESSURE',
      'Kifurushi cha Kati — Shinikizo la Damu (Pressure)',
      220000,
      '/src/assets/images/pressure_msingi_set_1796205050282.jpg',
      'Chaguo la kati linalofaa kwa kuanza au kuendeleza matumizi ya virutubisho vya asili kusaidia uwiano mzuri wa shinikizo la damu (pressure).',
      'Mzunguko wa kati (Half Program)',
      5
    );

    insertPkg.run(
      pressureProductId,
      'PRESSURE_ROBO',
      'pressure-robo-package',
      'ROBO PACKAGE — PRESSURE',
      'Kifurushi cha Kuanzia — Shinikizo la Damu (Pressure)',
      125000,
      '/src/assets/images/pressure_robo_set_1796205252529.jpg',
      'Kifurushi cha kuanzia kwa wenye changamoto ya pressure ili kusaidia utulivu wa mishipa ya damu, usingizi tulivu na ustawi wa moyo kila siku.',
      'Mzunguko wa awali (Starter Program)',
      6
    );
  }

  const paymentCount = (db.prepare('SELECT COUNT(*) as c FROM payment_methods').get() as { c: number }).c;
  if (paymentCount === 0) {
    const insertPay = db.prepare(`
      INSERT INTO payment_methods (
        provider_name, method_type, account_number, account_holder_name, bank_name, bank_branch, instructions, reference_required, active, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertPay.run('M-Pesa', 'mobile_money', '', '', '', '', 'Piga *150*00# au tumia M-Pesa App, chagua Lipa / Tuma Pesa kisha ingiza namba iliyoonyeshwa hapo juu.', 1, 1, 1);
    insertPay.run('Airtel Money', 'mobile_money', '', '', '', '', 'Piga *150*60# au tumia MyAirtel App, tuma kiasi kamili na uhifadhi namba ya muamala (Transaction ID).', 1, 1, 2);
    insertPay.run('Mixx by Yas', 'mobile_money', '', '', '', '', 'Piga *150*01# au tumia Mixx by Yas App, kamilisha malipo na upige picha ya ujumbe wa uthibitisho.', 1, 1, 3);
    insertPay.run('HaloPesa', 'mobile_money', '', '', '', '', 'Piga *150*88# kukamilisha malipo yako na upakie picha ya muamala.', 1, 1, 4);
    insertPay.run('Bank Transfer', 'bank', '', '', '', '', 'Fanya uhamisho wa benki kwa akaunti iliyoonyeshwa, andika Namba ya Oda kwenye maelezo (Reference) na upakie risiti.', 1, 1, 5);
  }

  const waCount = (db.prepare('SELECT COUNT(*) as c FROM whatsapp_config').get() as { c: number }).c;
  if (waCount === 0) {
    db.prepare(`
      INSERT INTO whatsapp_config (
        id, admin_whatsapp_number, api_mode, phone_number_id, business_account_id, template_name,
        notify_on_new_order, notify_on_payment_evidence, notify_customer_updates
      ) VALUES (1, '', 'click_to_chat', '', '', '', 1, 1, 1)
    `).run();
  }

  // Sync Tanzania 31 regions & districts
  const regionCount = (db.prepare('SELECT COUNT(*) as c FROM regions').get() as { c: number }).c;
  if (regionCount === 0) {
    const insertRegion = db.prepare('INSERT INTO regions (code, name, zone) VALUES (?, ?, ?)');
    const insertDistrict = db.prepare('INSERT OR IGNORE INTO districts (region_id, name) VALUES (?, ?)');
    const tx = db.transaction(() => {
      for (const reg of TANZANIA_REGIONS) {
        const res = insertRegion.run(reg.code, reg.name, reg.zone);
        const regionId = Number(res.lastInsertRowid);
        for (const dist of reg.districts) {
          insertDistrict.run(regionId, dist);
        }
      }
    });
    tx();
  }

  // Sync verified international countries from country-state-city (loaded lazily only on fresh seed)
  const countryCount = (db.prepare('SELECT COUNT(*) as c FROM countries').get() as { c: number }).c;
  if (countryCount === 0) {
    const require = createRequire(import.meta.url);
    const { Country } = require('country-state-city') as {
      Country: { getAllCountries: () => Array<{ isoCode: string; name: string; phonecode?: string }> };
    };
    const allCountries = Country.getAllCountries();
    const insertCountry = db.prepare('INSERT OR IGNORE INTO countries (iso_code, name, phone_code, enabled) VALUES (?, ?, ?, 1)');
    const tx = db.transaction(() => {
      for (const c of allCountries) {
        insertCountry.run(c.isoCode, c.name, c.phonecode || '');
      }
    });
    tx();
  }

  // Seed admin-editable Tanzania bus companies & parcel/cargo logistics providers
  const transportCount = (db.prepare('SELECT COUNT(*) as c FROM transport_companies').get() as { c: number }).c;
  if (transportCount === 0) {
    const insertTransport = db.prepare(`
      INSERT INTO transport_companies (
        name, provider_type, scope, coverage_json, contact_phone, contact_info,
        fee_type, fixed_fee_tzs, fee_notes, enabled
      ) VALUES (?, ?, ?, ?, '', ?, 'quote', NULL, ?, 1)
    `);

    const seedTransportProviders: Array<{
      name: string;
      type: string;
      scope: 'domestic' | 'international';
      coverage: string[];
      info: string;
      notes: string;
    }> = [
      // Registered Intercity Bus Companies in Tanzania (Parcel / Cargo Booths)
      {
        name: 'Abood Bus Services',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Morogoro', 'Dodoma', 'Iringa', 'Mbeya', 'Songwe', 'Arusha', 'Kilimanjaro', 'Mwanza', 'Tanga'],
        info: 'Ofisi za Mabasi & Vifurushi (Bara)',
        notes: 'Usafirishaji wa vifurushi kupitia mabasi ya Abood (Gharama huthibitishwa kulingana na mkoa).',
      },
      {
        name: 'Shabiby Line',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Morogoro', 'Dodoma', 'Singida', 'Shinyanga', 'Mwanza', 'Tabora', 'Arusha', 'Kilimanjaro', 'Mbeya'],
        info: 'Shabiby Parcel & Cargo',
        notes: 'Usafirishaji wa haraka wa vifurushi kupitia mabasi ya Shabiby.',
      },
      {
        name: "Ally's Star Bus Services",
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Morogoro', 'Dodoma', 'Singida', 'Shinyanga', 'Mwanza', 'Tabora', 'Arusha', 'Geita', 'Simiyu', 'Mara'],
        info: "Ally's Star Cargo",
        notes: 'Njia za Kati, Kaskazini na Kanda ya Ziwa.',
      },
      {
        name: 'Isamilo Express',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Morogoro', 'Dodoma', 'Singida', 'Shinyanga', 'Mwanza', 'Geita', 'Mara', 'Kagera'],
        info: 'Isamilo Express Parcel',
        notes: 'Mabasi ya Kanda ya Ziwa (Mwanza, Geita, Mara, Kagera).',
      },
      {
        name: 'New Force Enterprises',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Morogoro', 'Iringa', 'Njombe', 'Mbeya', 'Songwe', 'Ruvuma', 'Rukwa', 'Katavi', 'Arusha'],
        info: 'New Force Parcel Service',
        notes: 'Mabasi ya Nyanda za Juu Kusini na Kaskazini.',
      },
      {
        name: 'Super Feo Express',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Morogoro', 'Iringa', 'Njombe', 'Mbeya', 'Ruvuma', 'Dodoma'],
        info: 'Super Feo Parcel',
        notes: 'Mabasi ya Iringa, Njombe, Mbeya na Songea (Ruvuma).',
      },
      {
        name: 'Al-Saedy High Class',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Morogoro', 'Iringa', 'Mbeya', 'Dodoma', 'Singida', 'Tabora', 'Kigoma', 'Mwanza'],
        info: 'Al-Saedy Parcel & Cargo',
        notes: 'Usafirishaji wa vifurushi Nyanda za Juu na Kanda ya Kati/Ziwa.',
      },
      {
        name: 'Dar Express',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Tanga', 'Kilimanjaro', 'Arusha', 'Manyara'],
        info: 'Dar Express Parcel',
        notes: 'Njia za Kaskazini (Tanga, Moshi, Arusha, Babati).',
      },
      {
        name: 'Kilimanjaro Express',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Tanga', 'Kilimanjaro', 'Arusha'],
        info: 'Kilimanjaro Express Courier',
        notes: 'Mabasi ya Dar es Salaam - Tanga - Moshi - Arusha.',
      },
      {
        name: 'Kimotco Group',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Tanga', 'Kilimanjaro', 'Arusha', 'Manyara', 'Dodoma', 'Singida'],
        info: 'Kimotco Parcel',
        notes: 'Mabasi ya Kaskazini na Kati (Arusha, Moshi, Manyara, Dodoma, Singida).',
      },
      {
        name: 'Tahmeed Coach',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Tanga', 'Kilimanjaro', 'Arusha', 'Mwanza', 'Dodoma'],
        info: 'Tahmeed Courier & Parcel',
        notes: 'Usafirishaji wa vifurushi kupitia mabasi ya Tahmeed.',
      },
      {
        name: 'Hood Bus Services',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Morogoro', 'Tanga', 'Kilimanjaro', 'Arusha', 'Lindi', 'Mtwara'],
        info: 'Hood Parcel Office',
        notes: 'Mabasi ya Kaskazini na Kusini (Lindi & Mtwara).',
      },
      {
        name: 'Mtei Express',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Tanga', 'Kilimanjaro', 'Arusha', 'Manyara'],
        info: 'Mtei Express Parcel',
        notes: 'Mabasi ya Dar - Tanga - Moshi - Arusha - Babati.',
      },
      {
        name: 'Marangu Coach',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Tanga', 'Kilimanjaro', 'Arusha'],
        info: 'Marangu Coach Parcel',
        notes: 'Mabasi ya Kilimanjaro na Arusha.',
      },
      {
        name: 'Machame Investment',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Tanga', 'Kilimanjaro', 'Arusha'],
        info: 'Machame Express Parcel',
        notes: 'Mabasi ya Kanda ya Kaskazini.',
      },
      {
        name: 'Tilisho Safaris',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Tanga', 'Kilimanjaro', 'Arusha'],
        info: 'Tilisho Parcel',
        notes: 'Mabasi ya Kilimanjaro (Rombo/Moshi) na Arusha.',
      },
      {
        name: 'BM Coach',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Morogoro', 'Dodoma', 'Tanga', 'Kilimanjaro', 'Arusha'],
        info: 'BM Coach Parcel',
        notes: 'Mabasi ya Morogoro, Dodoma na Kaskazini.',
      },
      {
        name: 'Tashriff Express',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Tanga', 'Morogoro', 'Dodoma', 'Tabora', 'Kigoma', 'Lindi', 'Mtwara'],
        info: 'Tashriff Parcel Office',
        notes: 'Mabasi ya Tanga, Kusini (Lindi/Mtwara) na Magharibi.',
      },
      {
        name: 'Buti la Zungu Express',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Lindi', 'Mtwara'],
        info: 'Buti la Zungu Parcel',
        notes: 'Mabasi ya Pwani, Lindi na Mtwara.',
      },
      {
        name: 'Maning Nice',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Lindi', 'Mtwara'],
        info: 'Maning Nice Cargo',
        notes: 'Mabasi ya Dar es Salaam - Lindi - Mtwara.',
      },
      {
        name: 'Machinga Express',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Lindi', 'Mtwara'],
        info: 'Machinga Parcel',
        notes: 'Mabasi ya Kusini (Lindi & Mtwara).',
      },
      {
        name: 'Selous Express',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Morogoro', 'Ruvuma', 'Lindi'],
        info: 'Selous Express Parcel',
        notes: 'Mabasi ya Songea, Tunduru na Lindi.',
      },
      {
        name: 'Kimbinyiko International Coach',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Morogoro', 'Dodoma', 'Singida', 'Tabora', 'Mwanza'],
        info: 'Kimbinyiko Parcel',
        notes: 'Mabasi ya Dodoma, Singida, Tabora na Mwanza.',
      },
      {
        name: 'ABC Upper Class',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Morogoro', 'Dodoma', 'Singida', 'Iringa', 'Mbeya'],
        info: 'ABC Upper Class Parcel',
        notes: 'Mabasi ya Dodoma, Singida, Iringa na Mbeya.',
      },
      {
        name: 'Ngasere High Class',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Morogoro', 'Dodoma', 'Iringa', 'Mbeya', 'Songwe'],
        info: 'Ngasere Parcel',
        notes: 'Mabasi ya Dodoma, Iringa, Mbeya na Tunduma.',
      },
      {
        name: 'Sauli Luxury Coach',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Morogoro', 'Iringa', 'Njombe', 'Mbeya', 'Songwe'],
        info: 'Sauli Parcel',
        notes: 'Mabasi ya Iringa, Njombe, Mbeya na Songwe.',
      },
      {
        name: 'Rungwe Express',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Morogoro', 'Iringa', 'Mbeya', 'Njombe'],
        info: 'Rungwe Parcel',
        notes: 'Mabasi ya Mbeya, Tukuyu, Njombe na Iringa.',
      },
      {
        name: 'Sumry High Class',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Iringa', 'Mbeya', 'Songwe', 'Rukwa', 'Katavi'],
        info: 'Sumry Parcel',
        notes: 'Mabasi ya Mbeya, Sumbawanga (Rukwa) na Mpanda (Katavi).',
      },
      {
        name: 'Kisesa Express',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Morogoro', 'Dodoma', 'Singida', 'Shinyanga', 'Mwanza', 'Simiyu'],
        info: 'Kisesa Express Parcel',
        notes: 'Mabasi ya Mwanza, Simiyu na Kanda ya Ziwa.',
      },
      {
        name: 'J4 Express',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Morogoro', 'Dodoma', 'Singida', 'Shinyanga', 'Mwanza', 'Mara'],
        info: 'J4 Express Parcel',
        notes: 'Mabasi ya Mwanza, Musoma (Mara) na Kanda ya Ziwa.',
      },
      {
        name: 'Katarama Express',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Dodoma', 'Singida', 'Shinyanga', 'Mwanza', 'Geita', 'Kagera'],
        info: 'Katarama Parcel',
        notes: 'Mabasi ya Bukoba (Kagera), Geita na Mwanza.',
      },
      {
        name: 'Frester Express',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Dodoma', 'Singida', 'Shinyanga', 'Mwanza', 'Kagera'],
        info: 'Frester Parcel',
        notes: 'Mabasi ya Kanda ya Ziwa na Kagera.',
      },
      {
        name: 'Mohammed Trans',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Dodoma', 'Singida', 'Shinyanga', 'Tabora', 'Mwanza', 'Geita'],
        info: 'Mohammed Trans Parcel',
        notes: 'Mabasi ya Kati, Tabora, Shinyanga na Mwanza.',
      },
      {
        name: 'Kapricon Royal Class',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Morogoro', 'Dodoma', 'Tabora', 'Kigoma', 'Katavi'],
        info: 'Kapricon Parcel',
        notes: 'Mabasi ya Tabora, Kigoma na Katavi.',
      },
      {
        name: 'Saratoga Express',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Morogoro', 'Dodoma', 'Tabora', 'Kigoma'],
        info: 'Saratoga Parcel',
        notes: 'Mabasi ya Tabora na Kigoma.',
      },
      {
        name: 'Adventure Connection',
        type: 'Registered Bus Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani', 'Morogoro', 'Dodoma', 'Tabora', 'Kigoma'],
        info: 'Adventure Parcel',
        notes: 'Mabasi ya Tabora, Kasulu na Kigoma.',
      },
      {
        name: 'Azam Marine & Kilimanjaro Fast Ferries (Vifurushi)',
        type: 'Parcel Delivery',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Mjini Magharibi', 'Kaskazini Unguja', 'Kusini Unguja', 'Kaskazini Pemba', 'Kusini Pemba', 'Tanga'],
        info: 'Ofisi ya Vifurushi Bandari (Dar / Zanzibar)',
        notes: 'Usafirishaji wa vifurushi kwenda Unguja na Pemba (Zanzibar).',
      },

      // Nationwide Courier & Parcel Delivery Companies in Tanzania
      {
        name: 'Posta Tanzania / EMS (Express Mail Service)',
        type: 'Parcel Delivery',
        scope: 'domestic',
        coverage: ['ALL'],
        info: 'Mtandao wa Posta Mikoa na Wilaya Zote (Bara & Zanzibar)',
        notes: 'Hufika mikoa yote 31 ya Tanzania pamoja na wilaya zake.',
      },
      {
        name: 'DHL Express Tanzania',
        type: 'Courier Company',
        scope: 'domestic',
        coverage: ['ALL'],
        info: 'Usafirishaji wa Haraka (Domestic Courier)',
        notes: 'Huduma ya haraka ya courier kwenye miji mikuu ya Tanzania.',
      },
      {
        name: 'FedEx Tanzania',
        type: 'Courier Company',
        scope: 'domestic',
        coverage: ['ALL'],
        info: 'FedEx Domestic Parcel',
        notes: 'Usafirishaji salama wa vifurushi mikoani.',
      },
      {
        name: 'G4S Courier Tanzania',
        type: 'Courier Company',
        scope: 'domestic',
        coverage: ['ALL'],
        info: 'G4S Secure Parcel Delivery',
        notes: 'Usafirishaji wa vifurushi kwa ulinzi maalum mikoa mikuu.',
      },
      {
        name: 'Skynet Worldwide Express Tanzania',
        type: 'Courier Company',
        scope: 'domestic',
        coverage: ['ALL'],
        info: 'Skynet Domestic Courier',
        notes: 'Huduma ya vifurushi mikoani Tanzania.',
      },
      {
        name: 'Silent Ocean Cargo & Logistics',
        type: 'Parcel Delivery',
        scope: 'domestic',
        coverage: ['ALL'],
        info: 'Usafirishaji wa Mizigo Mikoani',
        notes: 'Huduma ya usafirishaji wa mizigo ndani ya Tanzania.',
      },
      {
        name: 'Usafiri wa Haraka Mlangoni (Bodaboda / Bajaji Delivery)',
        type: 'Courier Company',
        scope: 'domestic',
        coverage: ['Dar es Salaam', 'Pwani'],
        info: 'Delivery ya Moja kwa Moja Dar es Salaam & Pwani',
        notes: 'Kuletewa mzigo siku hiyo hiyo ndani ya Dar es Salaam na maeneo ya jirani.',
      },

      // International Courier & Freight Providers
      {
        name: 'DHL Express International',
        type: 'International Courier',
        scope: 'international',
        coverage: ['ALL'],
        info: 'Global Door-to-Door Air Express',
        notes: 'Usafirishaji wa kimataifa kwenda nchi zote.',
      },
      {
        name: 'FedEx International Express',
        type: 'International Courier',
        scope: 'international',
        coverage: ['ALL'],
        info: 'Global Air Parcel & Freight',
        notes: 'Usafirishaji wa kimataifa wa haraka.',
      },
      {
        name: 'Posta EMS International',
        type: 'International Courier',
        scope: 'international',
        coverage: ['ALL'],
        info: 'International Postal Express',
        notes: 'Usafirishaji wa vifurushi nje ya nchi kupitia EMS.',
      },
      {
        name: 'Aramex International',
        type: 'International Courier',
        scope: 'international',
        coverage: ['ALL'],
        info: 'International Courier & Logistics',
        notes: 'Huduma ya kimataifa ya vifurushi.',
      },
      {
        name: 'Tahmeed / East Africa Parcel Bus',
        type: 'Freight Provider',
        scope: 'international',
        coverage: ['KE', 'UG', 'RW', 'BI', 'CD', 'ZM', 'MW'],
        info: 'East & Central Africa Bus Parcel',
        notes: 'Usafirishaji wa vifurushi Afrika Mashariki na Kati (Kenya, Uganda, Rwanda, Burundi, DRC, Zambia, Malawi).',
      },
    ];

    const tx = db.transaction(() => {
      for (const tp of seedTransportProviders) {
        insertTransport.run(
          tp.name,
          tp.type,
          tp.scope,
          JSON.stringify(tp.coverage),
          tp.info,
          tp.notes
        );
      }
    });
    tx();
  }
}
