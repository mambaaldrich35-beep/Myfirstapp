import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import path from 'node:path';

const dbPath = path.resolve(process.cwd(), 'ecohub_mindoro.db');
const db = new Database(dbPath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS municipalities (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      type TEXT NOT NULL DEFAULT 'Municipality',
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      zip_code TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS barangays (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      municipality_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      FOREIGN KEY (municipality_id) REFERENCES municipalities(id) ON DELETE CASCADE,
      UNIQUE(municipality_id, name)
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone_number TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role_id INTEGER NOT NULL,
      municipality_id INTEGER,
      barangay_id INTEGER,
      address TEXT DEFAULT '',
      avatar_url TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (role_id) REFERENCES roles(id),
      FOREIGN KEY (municipality_id) REFERENCES municipalities(id),
      FOREIGN KEY (barangay_id) REFERENCES barangays(id)
    );

    CREATE TABLE IF NOT EXISTS garbage_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tracking_code TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL,
      municipality_id INTEGER NOT NULL,
      barangay_id INTEGER NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      location_label TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Pending',
      assigned_collector_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (municipality_id) REFERENCES municipalities(id),
      FOREIGN KEY (barangay_id) REFERENCES barangays(id),
      FOREIGN KEY (assigned_collector_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS report_images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      report_id INTEGER NOT NULL,
      image_url TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (report_id) REFERENCES garbage_reports(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS collection_schedules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      municipality_id INTEGER NOT NULL,
      barangay_id INTEGER NOT NULL,
      waste_type TEXT NOT NULL,
      schedule_period TEXT NOT NULL DEFAULT 'This Week',
      collection_day TEXT NOT NULL,
      collection_date TEXT NOT NULL,
      collection_time TEXT NOT NULL,
      truck_unit TEXT NOT NULL DEFAULT 'EcoTruck-01',
      status TEXT NOT NULL DEFAULT 'Scheduled',
      notes TEXT DEFAULT '',
      FOREIGN KEY (municipality_id) REFERENCES municipalities(id) ON DELETE CASCADE,
      FOREIGN KEY (barangay_id) REFERENCES barangays(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS pickup_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      municipality_id INTEGER NOT NULL,
      barangay_id INTEGER NOT NULL,
      address TEXT NOT NULL,
      waste_type TEXT NOT NULL,
      preferred_date TEXT NOT NULL,
      notes TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (municipality_id) REFERENCES municipalities(id),
      FOREIGN KEY (barangay_id) REFERENCES barangays(id)
    );

    CREATE TABLE IF NOT EXISTS cleanup_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      event_date TEXT NOT NULL,
      event_time TEXT NOT NULL,
      location TEXT NOT NULL,
      municipality_id INTEGER NOT NULL,
      organizer TEXT NOT NULL,
      banner_url TEXT DEFAULT '',
      max_participants INTEGER NOT NULL DEFAULT 100,
      status TEXT NOT NULL DEFAULT 'Upcoming',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (municipality_id) REFERENCES municipalities(id)
    );

    CREATE TABLE IF NOT EXISTS event_participants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      joined_at TEXT NOT NULL DEFAULT (datetime('now')),
      status TEXT NOT NULL DEFAULT 'Joined',
      FOREIGN KEY (event_id) REFERENCES cleanup_events(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE(event_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS user_badges (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      badge_name TEXT NOT NULL,
      description TEXT NOT NULL,
      earned_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS environmental_activities (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      type TEXT NOT NULL,
      summary TEXT NOT NULL,
      municipality_id INTEGER,
      published_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (municipality_id) REFERENCES municipalities(id)
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id INTEGER,
      details TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS ai_conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL DEFAULT 'EcoBot Session',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ai_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      has_attachment INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (conversation_id) REFERENCES ai_conversations(id) ON DELETE CASCADE
    );
  `);

  const userCols = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  const colNames = new Set(userCols.map((c) => c.name));
  if (!colNames.has('auth_provider')) {
    db.exec("ALTER TABLE users ADD COLUMN auth_provider TEXT NOT NULL DEFAULT 'local'");
  }
  if (!colNames.has('provider_id')) {
    db.exec("ALTER TABLE users ADD COLUMN provider_id TEXT DEFAULT ''");
  }

  seedInitialData();
}

function seedInitialData() {
  const roleCount = (db.prepare('SELECT COUNT(*) as c FROM roles').get() as { c: number }).c;
  if (roleCount > 0) return;

  const insertRole = db.prepare('INSERT INTO roles (name, slug, description) VALUES (?, ?, ?)');
  insertRole.run('Administrator', 'admin', 'Provincial and municipal system administrator with full oversight.');
  insertRole.run('Barangay Staff', 'barangay_staff', 'Barangay environmental focal person managing local reports and schedules.');
  insertRole.run('Garbage Collector', 'garbage_collector', 'Field collection team member assigned to pickups and cleanup verification.');
  insertRole.run('Community Member', 'community_member', 'Oriental Mindoro resident reporting waste issues and joining clean-up drives.');

  // All 14 Municipalities + Calapan City of Oriental Mindoro
  const municipalities: Array<[string, string, number, number, string, string[]]> = [
    ['Calapan City', 'Component City', 13.4117, 121.1803, '5200', ['San Vicente Central', 'Ibaba East', 'Lalud', 'Lumangbayan', 'Pachoca', 'Masipit']],
    ['Puerto Galera', 'Municipality', 13.5015, 120.9541, '5203', ['Poblacion', 'Sabang', 'San Isidro (White Beach)', 'Balatero', 'Aninuan']],
    ['San Teodoro', 'Municipality', 13.4331, 121.0222, '5202', ['Poblacion', 'Bigaan', 'Calangatan', 'Ilag', 'Tacligan']],
    ['Baco', 'Municipality', 13.3578, 121.0972, '5201', ['Poblacion', 'Alag', 'Lumangbayan', 'Pulang Tubig', 'San Ignacio']],
    ['Naujan', 'Municipality', 13.3247, 121.3025, '5204', ['Poblacion I', 'Barcenaga', 'Estrella', 'Aurora', 'San Agustin']],
    ['Victoria', 'Municipality', 13.1772, 121.2775, '5205', ['Poblacion I', 'Alcate', 'Macatoc', 'San Narciso', 'Villa Cerveza']],
    ['Socorro', 'Municipality', 13.0581, 121.4083, '5207', ['Zone I (Poblacion)', 'Catiningan', 'Subaan', 'Mabuhay I', 'Pasi I']],
    ['Pola', 'Municipality', 13.1442, 121.4411, '5206', ['Bayanan', 'Biga', 'Calima', 'Matulatula', 'Zone I']],
    ['Pinamalayan', 'Municipality', 13.0358, 121.4847, '5208', ['Zone I (Poblacion)', 'Zone II', 'Marfrancisco', 'Wawa', 'Papandayan']],
    ['Gloria', 'Municipality', 12.9711, 121.4733, '5209', ['Maligaya', 'Kawit', 'Balete', 'Malamig', 'Tambong']],
    ['Bansud', 'Municipality', 12.8603, 121.4547, '5210', ['Poblacion', 'Alcadesma', 'Conrazon', 'Proper Bansud', 'Rosacara']],
    ['Bongabong', 'Municipality', 12.7469, 121.4861, '5211', ['Poblacion', 'Anilao', 'Aplaya', 'Labasan', 'Morente']],
    ['Roxas', 'Municipality', 12.5858, 121.5178, '5212', ['Bagumbayan (Poblacion)', 'Dangay', 'Odiong', 'Paclasan', 'San Mariano']],
    ['Mansalay', 'Municipality', 12.5200, 121.4383, '5213', ['Poblacion', 'B. Del Mundo', 'Cabaluay', 'Manaul', 'Waygan']],
    ['Bulalacao', 'Municipality', 12.3256, 121.3442, '5214', ['Poblacion', 'Balatasan', 'Campaasan', 'Maujao', 'San Roque']],
  ];

  const insertMuni = db.prepare('INSERT INTO municipalities (name, type, lat, lng, zip_code) VALUES (?, ?, ?, ?, ?)');
  const insertBrgy = db.prepare('INSERT INTO barangays (municipality_id, name) VALUES (?, ?)');

  const muniIds: Record<string, number> = {};
  const brgyIds: Record<string, number> = {};

  for (const [mName, mType, lat, lng, zip, brgys] of municipalities) {
    const res = insertMuni.run(mName, mType, lat, lng, zip);
    const mId = Number(res.lastInsertRowid);
    muniIds[mName] = mId;
    for (const bName of brgys) {
      const bRes = insertBrgy.run(mId, bName);
      brgyIds[`${mName}:${bName}`] = Number(bRes.lastInsertRowid);
    }
  }

  // Seed initial users (Admin account starts unclaimed with empty password_hash so first-run Admin setup/claim works securely)
  const insertUser = db.prepare(`
    INSERT INTO users (full_name, email, phone_number, password_hash, role_id, municipality_id, barangay_id, address, avatar_url, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const memberRoleId = 4;
  const collectorRoleId = 3;
  const staffRoleId = 2;
  const adminRoleId = 1;

  // Maria Santos - Community Member (demo citizen)
  const mariaRes = insertUser.run(
    'Maria Santos',
    'maria@ecohubmindoro.ph',
    '+63 917 555 0142',
    hashPassword('MindoroGreen2026!'),
    memberRoleId,
    muniIds['Calapan City'],
    brgyIds['Calapan City:Ibaba East'],
    '142 Roxas Drive, Brgy. Ibaba East, Calapan City',
    '/src/assets/images/avatar_maria_1796635567373.jpg',
    'Active'
  );
  const mariaId = Number(mariaRes.lastInsertRowid);

  const collectorRes = insertUser.run(
    'Ramon Mendoza',
    'ramon.collector@ecohubmindoro.ph',
    '+63 918 555 0199',
    hashPassword('MindoroCollector2026!'),
    collectorRoleId,
    muniIds['Calapan City'],
    brgyIds['Calapan City:San Vicente Central'],
    'CENRO Depot, San Vicente Central, Calapan City',
    '',
    'Active'
  );
  const collectorId = Number(collectorRes.lastInsertRowid);

  const staffRes = insertUser.run(
    'Elena Villanueva',
    'elena.staff@ecohubmindoro.ph',
    '+63 920 555 0175',
    hashPassword('MindoroStaff2026!'),
    staffRoleId,
    muniIds['Puerto Galera'],
    brgyIds['Puerto Galera:Sabang'],
    'Barangay Hall, Sabang, Puerto Galera',
    '',
    'Active'
  );
  const staffId = Number(staffRes.lastInsertRowid);

  // Additional community members for realistic stats
  insertUser.run(
    'Carlo Bautista',
    'carlo.bautista@ecohubmindoro.ph',
    '+63 919 555 0118',
    hashPassword('MindoroGreen2026!'),
    memberRoleId,
    muniIds['Pinamalayan'],
    brgyIds['Pinamalayan:Zone I (Poblacion)'],
    'Quezon St., Zone I, Pinamalayan',
    '',
    'Active'
  );

  insertUser.run(
    'Liza Reyes',
    'liza.reyes@ecohubmindoro.ph',
    '+63 917 555 0234',
    hashPassword('MindoroGreen2026!'),
    memberRoleId,
    muniIds['Naujan'],
    brgyIds['Naujan:Barcenaga'],
    'Nautical Highway, Barcenaga, Naujan',
    '',
    'Active'
  );

  // Seed Administrator record with empty password_hash (claimed via first-run Admin Claim flow or ADMIN_PASSCODE env)
  insertUser.run(
    'Provincial Admin',
    'admin@ecohubmindoro.ph',
    '+63 43 288 1000',
    '',
    adminRoleId,
    muniIds['Calapan City'],
    brgyIds['Calapan City:San Vicente Central'],
    'Provincial Capitol Complex, Calapan City',
    '',
    'Active'
  );

  // Seed Garbage Reports
  const insertReport = db.prepare(`
    INSERT INTO garbage_reports (tracking_code, user_id, municipality_id, barangay_id, category, description, lat, lng, location_label, status, assigned_collector_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertReportImage = db.prepare('INSERT INTO report_images (report_id, image_url) VALUES (?, ?)');

  const reportsSeed: Array<[string, number, string, string, string, string, number, number, string, string, number | null, string, string | null]> = [
    ['ECO-2026-0101', mariaId, 'Calapan City', 'Ibaba East', 'Uncollected Garbage', 'Three sacks of household plastic and dry waste missed during morning pass along corner Mabini Street.', 13.4135, 121.1842, 'Corner Mabini St., Ibaba East', 'In Progress', collectorId, '2026-12-06 08:15:00', '/src/assets/images/report_sample_dumping_1796635566722.jpg'],
    ['ECO-2026-0102', mariaId, 'Calapan City', 'Lalud', 'Overflowing Trash Bins', 'Public market perimeter bins overflowing after weekend market day; needs immediate haul.', 13.4018, 121.1755, 'Lalud Public Market Side', 'Resolved', collectorId, '2026-12-04 14:20:00', '/src/assets/images/report_sample_dumping_1796635566722.jpg'],
    ['ECO-2026-0103', staffId, 'Puerto Galera', 'Sabang', 'Illegal Dumping', 'Unsegregated construction scraps and plastic bottles dumped near drainage canal behind coastal trail.', 13.5180, 120.9765, 'Sabang Back Trail Canal', 'Pending', null, '2026-12-07 06:45:00', '/src/assets/images/report_sample_dumping_1796635566722.jpg'],
    ['ECO-2026-0104', mariaId, 'Naujan', 'Barcenaga', 'Street Littering', 'Scattered food packaging along highway waiting shed near Barcenaga junction.', 13.2852, 121.2810, 'Barcenaga Highway Shed', 'Under Review', null, '2026-12-06 16:30:00', null],
    ['ECO-2026-0105', 4, 'Pinamalayan', 'Wawa', 'Illegal Dumping', 'Discarded fishing nets and single-use plastics piling up beside Wawa coastal access road.', 13.0332, 121.4945, 'Wawa Coastal Road', 'Approved', collectorId, '2026-12-05 11:10:00', '/src/assets/images/report_sample_dumping_1796635566722.jpg'],
    ['ECO-2026-0106', 5, 'Victoria', 'Alcate', 'Hazardous Waste', 'Old busted fluorescent tubes and spent vehicle batteries left beside empty lot.', 13.1630, 121.2690, 'Alcate Creek Access', 'Pending', null, '2026-12-06 19:05:00', null],
    ['ECO-2026-0107', 4, 'Bongabong', 'Aplaya', 'Uncollected Garbage', 'Scheduled coastal barangay pickup delayed due to heavy rain; bags awaiting truck.', 12.7485, 121.4910, 'Aplaya Sea Wall', 'Resolved', collectorId, '2026-12-02 09:00:00', null],
    ['ECO-2026-0108', 5, 'Roxas', 'Dangay', 'Overflowing Trash Bins', 'Port terminal perimeter receptacles at capacity ahead of evening ferry arrivals.', 12.5781, 121.5240, 'Dangay Port Approach', 'Resolved', collectorId, '2026-12-03 15:40:00', null],
  ];

  for (const [code, uid, mName, bName, cat, desc, lat, lng, loc, status, colId, createdAt, imgUrl] of reportsSeed) {
    const bId = brgyIds[`${mName}:${bName}`];
    const rRes = insertReport.run(code, uid, muniIds[mName], bId, cat, desc, lat, lng, loc, status, colId, createdAt, createdAt);
    if (imgUrl) {
      insertReportImage.run(Number(rRes.lastInsertRowid), imgUrl);
    }
  }

  // Seed Collection Schedules across Oriental Mindoro LGUs
  const insertSchedule = db.prepare(`
    INSERT INTO collection_schedules (municipality_id, barangay_id, waste_type, schedule_period, collection_day, collection_date, collection_time, truck_unit, status, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const schedulesSeed: Array<[string, string, string, string, string, string, string, string, string, string]> = [
    ['Calapan City', 'Ibaba East', 'Biodegradable & Kitchen Waste', 'This Week', 'Monday', '2026-12-07', '06:00 AM - 08:30 AM', 'CENRO-01', 'In Progress', 'Place green bins at curb by 5:45 AM.'],
    ['Calapan City', 'Ibaba East', 'Recyclables & Plastics', 'This Week', 'Wednesday', '2026-12-09', '07:00 AM - 09:30 AM', 'CENRO-02', 'Scheduled', 'Clean and dry PET bottles and cardboard.'],
    ['Calapan City', 'San Vicente Central', 'Mixed Segregated Waste', 'Daily Collection', 'Daily', '2026-12-07', '05:30 AM - 07:30 AM', 'CENRO-03', 'Completed', 'Commercial core morning sweep.'],
    ['Calapan City', 'Lalud', 'Residual Waste', 'This Week', 'Thursday', '2026-12-10', '06:30 AM - 09:00 AM', 'CENRO-01', 'Scheduled', 'Market & residential loop.'],
    ['Puerto Galera', 'Sabang', 'Biodegradable & Coastal', 'Daily Collection', 'Daily', '2026-12-07', '06:00 AM - 08:00 AM', 'PG-ECO-01', 'Scheduled', 'Tourism zone early morning collection.'],
    ['Puerto Galera', 'San Isidro (White Beach)', 'Recyclables', 'This Week', 'Tuesday', '2026-12-08', '07:00 AM - 09:00 AM', 'PG-ECO-02', 'Scheduled', 'MRF sorting truck route.'],
    ['Naujan', 'Poblacion I', 'Biodegradable', 'This Week', 'Tuesday', '2026-12-08', '06:30 AM - 09:00 AM', 'NJN-01', 'Scheduled', 'Town proper main streets.'],
    ['Naujan', 'Barcenaga', 'Residual & Plastics', 'Next Week', 'Monday', '2026-12-14', '07:00 AM - 10:00 AM', 'NJN-02', 'Scheduled', 'Highway barangay collection.'],
    ['Victoria', 'Poblacion I', 'Biodegradable', 'This Week', 'Wednesday', '2026-12-09', '06:00 AM - 08:30 AM', 'VIC-01', 'Scheduled', 'Public market and school zone.'],
    ['Socorro', 'Zone I (Poblacion)', 'Recyclables', 'This Week', 'Friday', '2026-12-11', '07:30 AM - 10:00 AM', 'SOC-01', 'Scheduled', 'Segregated dry recyclables only.'],
    ['Pola', 'Bayanan', 'Mixed Segregated', 'Next Week', 'Tuesday', '2026-12-15', '07:00 AM - 09:30 AM', 'POL-01', 'Scheduled', 'Coastal barangay route.'],
    ['Pinamalayan', 'Zone I (Poblacion)', 'Biodegradable', 'Daily Collection', 'Daily', '2026-12-07', '05:30 AM - 08:00 AM', 'PIN-01', 'Scheduled', 'Central business district.'],
    ['Gloria', 'Maligaya', 'Residual Waste', 'This Week', 'Thursday', '2026-12-10', '06:30 AM - 09:00 AM', 'GLO-01', 'Scheduled', 'Residential blocks 1-4.'],
    ['Bansud', 'Poblacion', 'Biodegradable & Yard', 'Next Week', 'Wednesday', '2026-12-16', '07:00 AM - 09:30 AM', 'BAN-01', 'Scheduled', 'Include bundled garden trimmings.'],
    ['Bongabong', 'Poblacion', 'Recyclables', 'This Week', 'Saturday', '2026-12-12', '07:00 AM - 10:00 AM', 'BON-01', 'Scheduled', 'Barangay MRF drop-off pickup.'],
    ['Roxas', 'Dangay', 'Coastal & Port Waste', 'Daily Collection', 'Daily', '2026-12-07', '06:00 AM - 08:00 AM', 'ROX-01', 'Scheduled', 'Port area and public market.'],
    ['Mansalay', 'Poblacion', 'Biodegradable', 'This Week', 'Friday', '2026-12-11', '06:30 AM - 09:00 AM', 'MAN-01', 'Scheduled', 'Poblacion east & west streets.'],
    ['Bulalacao', 'Balatasan', 'Recyclables & Coastal', 'Next Week', 'Thursday', '2026-12-17', '07:30 AM - 10:00 AM', 'BUL-01', 'Scheduled', 'Coastal eco-tourism strip.'],
    ['Baco', 'Poblacion', 'Biodegradable', 'This Week', 'Wednesday', '2026-12-09', '06:30 AM - 09:00 AM', 'BAC-01', 'Scheduled', 'Town center and riverside.'],
    ['San Teodoro', 'Poblacion', 'Mixed Segregated', 'Next Week', 'Monday', '2026-12-14', '07:00 AM - 09:30 AM', 'STD-01', 'Scheduled', 'Properly tied bags required.'],
  ];

  for (const [mName, bName, wType, period, day, date, time, truck, status, notes] of schedulesSeed) {
    insertSchedule.run(muniIds[mName], brgyIds[`${mName}:${bName}`], wType, period, day, date, time, truck, status, notes);
  }

  // Seed Clean-Up Events
  const insertEvent = db.prepare(`
    INSERT INTO cleanup_events (title, category, description, event_date, event_time, location, municipality_id, organizer, banner_url, max_participants, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const ev1 = Number(insertEvent.run(
    'Puerto Galera Bay Coastal Clean-Up',
    'Coastal Clean-Up',
    'Join divers, fisherfolk, and community volunteers to clear shoreline plastics and sort recyclables along Sabang and White Beach coves.',
    '2026-12-12',
    '06:00 AM - 10:00 AM',
    'Sabang Shoreline & White Beach Cove, Puerto Galera',
    muniIds['Puerto Galera'],
    'MENRO Puerto Galera & Mindoro Reef Watch',
    '/src/assets/images/event_coastal_cleanup_1796635567326.jpg',
    120,
    'Upcoming'
  ).lastInsertRowid);

  const ev2 = Number(insertEvent.run(
    'Mt. Halcon Foothills Reforestation Drive',
    'Tree Planting',
    'Planting 600 native Narra and Molave saplings along the Baco-San Teodoro watershed buffer zone to prevent soil erosion.',
    '2026-12-14',
    '06:30 AM - 11:00 AM',
    'Brgy. Lantuyang Watershed Trail, Baco',
    muniIds['Baco'],
    'PG-ENRO Oriental Mindoro',
    '/src/assets/images/event_tree_planting_1796635566957.jpg',
    80,
    'Upcoming'
  ).lastInsertRowid);

  const ev3 = Number(insertEvent.run(
    'Calapan Riverbank Community Clean-Up',
    'Community Clean-Up Drive',
    'Barangay-wide cleanup and biodegradable composting workshop along Calapan River esplanade in Ibaba East and San Vicente.',
    '2026-12-18',
    '07:00 AM - 10:30 AM',
    'Calapan River Esplanade, Ibaba East, Calapan City',
    muniIds['Calapan City'],
    'CENRO Calapan & Sangguniang Kabataan',
    '/src/assets/images/hero_mindoro_clean_1796635565556.jpg',
    150,
    'Upcoming'
  ).lastInsertRowid);

  const ev4 = Number(insertEvent.run(
    'Zero-Waste Barangay Household Clinic',
    'Environmental Awareness',
    'Practical seminar on RA 9003 household waste segregation, Bokashi composting, and MRF plastic recovery incentives.',
    '2026-12-20',
    '01:30 PM - 04:30 PM',
    'Pinamalayan Municipal Gym, Zone I, Pinamalayan',
    muniIds['Pinamalayan'],
    'MENRO Pinamalayan',
    '/src/assets/images/event_tree_planting_1796635566957.jpg',
    100,
    'Upcoming'
  ).lastInsertRowid);

  // Seed Event Participants
  const insertPart = db.prepare('INSERT INTO event_participants (event_id, user_id, status) VALUES (?, ?, ?)');
  insertPart.run(ev1, mariaId, 'Joined');
  insertPart.run(ev1, 4, 'Joined');
  insertPart.run(ev1, 5, 'Joined');
  insertPart.run(ev3, mariaId, 'Joined');
  insertPart.run(ev2, 4, 'Joined');
  insertPart.run(ev4, 5, 'Joined');

  // Seed Pickup Requests
  db.prepare(`
    INSERT INTO pickup_requests (user_id, municipality_id, barangay_id, address, waste_type, preferred_date, notes, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(mariaId, muniIds['Calapan City'], brgyIds['Calapan City:Ibaba East'], '142 Roxas Drive, Ibaba East', 'Bulky Garden Trim & Pruned Branches', '2026-12-09', '2 tied bundles beside front gate', 'Approved');

  // Seed Environmental Announcements
  const insertActivity = db.prepare(`
    INSERT INTO environmental_activities (title, type, summary, municipality_id, published_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  insertActivity.run('Calapan City MRF Plastic Recovery Week', 'Announcement', 'Bring clean PET bottles and HDPE containers to your barangay MRF this Friday for eco-brick exchange credits.', muniIds['Calapan City'], '2026-12-06 10:00:00');
  insertActivity.run('Coastal Ordinance Reminder: No Single-Use Plastics', 'Policy Update', 'Puerto Galera and Naujan coastal barangays enforce strict zero single-use plastic bag rules in public markets.', muniIds['Puerto Galera'], '2026-12-05 09:00:00');
  insertActivity.run('Naujan Lake Wetland Protection Patrol', 'Community Activity', '32 volunteers cleared 180 kg of water hyacinth and shoreline debris near Brgy. Estrella.', muniIds['Naujan'], '2026-12-04 15:30:00');

  // Seed Notifications
  const insertNotif = db.prepare(`
    INSERT INTO notifications (user_id, type, title, message, is_read, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  insertNotif.run(mariaId, 'Garbage Report Update', 'Report ECO-2026-0101 In Progress', 'Collector Ramon Mendoza is en route to Corner Mabini St., Ibaba East to haul the uncollected bags.', 0, '2026-12-07 07:30:00');
  insertNotif.run(mariaId, 'Collection Reminder', 'Ibaba East Biodegradable Collection Today', 'CENRO-01 truck is scheduled for 06:00 AM - 08:30 AM in Brgy. Ibaba East, Calapan City.', 0, '2026-12-07 05:30:00');
  insertNotif.run(mariaId, 'Upcoming Event', 'Puerto Galera Coastal Clean-Up on Dec 12', 'You are registered! Bring reusable gloves and a refillable water tumbler.', 0, '2026-12-06 17:00:00');
  insertNotif.run(mariaId, 'Environmental Announcement', 'Calapan MRF Plastic Recovery Week', 'Clean PET and HDPE plastics are accepted at Ibaba East MRF this Friday.', 1, '2026-12-06 10:05:00');
  insertNotif.run(mariaId, 'AI Assistant Update', 'EcoBot Photo Segregation Active', 'Snap or upload a waste photo in EcoBot AI Chat for instant Mindoro segregation guidance.', 1, '2026-12-05 12:00:00');

  // Seed User Badges
  const insertBadge = db.prepare('INSERT INTO user_badges (user_id, badge_name, description, earned_at) VALUES (?, ?, ?, ?)');
  insertBadge.run(mariaId, 'Green Guardian', 'Submitted 3+ verified civic waste reports in Oriental Mindoro.', '2026-12-04 16:00:00');
  insertBadge.run(mariaId, 'Coastal Defender', 'Joined the Puerto Galera Bay Coastal Clean-Up initiative.', '2026-12-05 09:20:00');
  insertBadge.run(mariaId, 'Zero-Waste Pioneer', 'Active participant in Calapan City MRF segregation program.', '2026-12-06 11:00:00');

  // Seed Audit Logs
  const insertAudit = db.prepare('INSERT INTO audit_logs (user_id, action, target_type, target_id, details) VALUES (?, ?, ?, ?, ?)');
  insertAudit.run(collectorId, 'STATUS_UPDATE', 'garbage_report', 2, 'Marked report ECO-2026-0102 as Resolved after Lalud pickup.');
  insertAudit.run(staffId, 'REPORT_CREATED', 'garbage_report', 3, 'Logged Sabang Back Trail Canal illegal dumping report.');

  // Seed Initial AI Conversation & Welcome Message for Maria
  const convId = Number(db.prepare('INSERT INTO ai_conversations (user_id, title) VALUES (?, ?)').run(mariaId, 'EcoBot Assistant').lastInsertRowid);
  db.prepare('INSERT INTO ai_messages (conversation_id, role, content) VALUES (?, ?, ?)').run(
    convId,
    'assistant',
    "Hello! I'm EcoBot, your EcoHub AI Assistant. 🌿\n\nI'm here to help you keep Mindoro clean and green. Ask me anything about waste management, recycling, garbage collection, or environmental protection!"
  );
}

export default db;
