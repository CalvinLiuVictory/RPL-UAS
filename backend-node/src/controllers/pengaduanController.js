import { z } from 'zod';
import db from '../db.js';
import { HttpError, validationError } from '../utils/errors.js';

const storePengaduanSchema = z.object({
  perangkat_id: z.union([z.number(), z.string()]).transform(val => Number(val)),
  deskripsi: z.string({ required_error: 'The deskripsi field is required.' })
    .min(1, 'The deskripsi field is required.'),
  kategori: z.string().max(100).nullish(),
  prioritas: z.enum(['Normal', 'High', 'Urgent'], {
    errorMap: () => ({ message: 'The selected prioritas is invalid.' }),
  }).nullish(),
  // Only raster images: SVG can carry scripts
  foto: z.string()
    .max(1_500_000, 'Foto terlalu besar (maksimal sekitar 1 MB).')
    .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/, 'Foto harus berupa gambar JPG, PNG, atau WEBP.')
    .nullish(),
});

const assignTeknisiSchema = z.object({
  teknisi_id: z.union([z.number(), z.string()]).transform(val => Number(val)),
});

const catatanSchema = z.object({
  catatan_teknisi: z.string({ required_error: 'The catatan teknisi field is required.' })
    .min(1, 'The catatan teknisi field is required.'),
});

const updateStatusSchema = z.object({
  status: z.enum(['Menunggu', 'Diproses', 'Selesai'], {
    errorMap: () => ({ message: 'The selected status is invalid.' }),
  }),
  catatan_teknisi: z.string().nullable().optional(),
});

// Derived device status: active complaint -> Rusak, else scheduled maintenance -> Maintenance, else Bagus
async function refreshDeviceStatus(client, perangkatId, excludeComplaintId = null) {
  const activeComplaints = await client.query(
    `SELECT id FROM pengaduans
     WHERE perangkat_id = $1 AND ($2::bigint IS NULL OR id <> $2) AND status IN ('Menunggu', 'Diproses')`,
    [perangkatId, excludeComplaintId]
  );
  const activeMaintenances = await client.query(
    `SELECT id FROM maintenances WHERE perangkat_id = $1 AND status = 'Terjadwal'`,
    [perangkatId]
  );
  let status = 'Bagus';
  if (activeComplaints.rows.length > 0) status = 'Rusak';
  else if (activeMaintenances.rows.length > 0) status = 'Maintenance';
  await client.query('UPDATE perangkats SET status = $1, updated_at = NOW() WHERE id = $2', [status, perangkatId]);
}

// The photo is a large base64 string, so only the detail view asks for it
function getFullPengaduanQuery(whereClause = '', orderBy = 'p.id DESC', withFoto = false) {
  return `
    SELECT p.id, p.user_id, p.perangkat_id, p.deskripsi, p.status, p.teknisi_id, p.catatan_teknisi,
           p.kategori, p.prioritas${withFoto ? ', p.foto' : ''},
           p.created_at, p.updated_at,
           CASE
             WHEN u.id IS NOT NULL THEN
               json_build_object(
                 'id', u.id,
                 'name', u.name,
                 'email', u.email,
                 'email_verified_at', u.email_verified_at,
                 'role', u.role,
                 'created_at', u.created_at,
                 'updated_at', u.updated_at
               )
             ELSE NULL
           END AS user,
           CASE
             WHEN dev.id IS NOT NULL THEN
               json_build_object(
                 'id', dev.id,
                 'ruangan_id', dev.ruangan_id,
                 'kode_aset', dev.kode_aset,
                 'nama_perangkat', dev.nama_perangkat,
                 'status', dev.status,
                 'created_at', dev.created_at,
                 'updated_at', dev.updated_at,
                 'ruangan', CASE
                              WHEN r.id IS NOT NULL THEN
                                json_build_object(
                                  'id', r.id,
                                  'gedung_id', r.gedung_id,
                                  'nama_ruangan', r.nama_ruangan,
                                  'created_at', r.created_at,
                                  'updated_at', r.updated_at,
                                  'gedung', CASE
                                              WHEN g.id IS NOT NULL THEN
                                                json_build_object(
                                                  'id', g.id,
                                                  'kode_gedung', g.kode_gedung,
                                                  'nama_gedung', g.nama_gedung,
                                                  'keterangan', g.keterangan,
                                                  'created_at', g.created_at,
                                                  'updated_at', g.updated_at
                                                )
                                              ELSE NULL
                                            END
                                )
                              ELSE NULL
                            END
               )
             ELSE NULL
           END AS perangkat,
           CASE
             WHEN tek.id IS NOT NULL THEN
               json_build_object(
                 'id', tek.id,
                 'name', tek.name,
                 'email', tek.email,
                 'email_verified_at', tek.email_verified_at,
                 'role', tek.role,
                 'created_at', tek.created_at,
                 'updated_at', tek.updated_at
               )
             ELSE NULL
           END AS teknisi
    FROM pengaduans p
    LEFT JOIN users u ON u.id = p.user_id
    LEFT JOIN perangkats dev ON dev.id = p.perangkat_id
    LEFT JOIN ruangans r ON r.id = dev.ruangan_id
    LEFT JOIN gedungs g ON g.id = r.gedung_id
    LEFT JOIN users tek ON tek.id = p.teknisi_id
    ${whereClause}
    ORDER BY ${orderBy}
  `;
}

export async function lihatPengaduan(req, res, next) {
  try {
    const user = req.user;
    let whereClause = '';
    const params = [];

    if (user.role === 'user') {
      whereClause = 'WHERE p.user_id = $1';
      params.push(user.id);
    } else if (user.role === 'teknisi') {
      whereClause = 'WHERE p.teknisi_id = $1';
      params.push(user.id);
    }

    const queryStr = getFullPengaduanQuery(whereClause, 'p.id DESC');
    const result = await db.query(queryStr, params);

    return res.status(200).json(result.rows);
  } catch (err) {
    next(err);
  }
}

export async function show(req, res, next) {
  try {
    const { id } = req.params;
    const user = req.user;
    let whereClause = 'WHERE p.id = $1';
    const params = [id];

    if (user.role === 'user') {
      whereClause += ' AND p.user_id = $2';
      params.push(user.id);
    } else if (user.role === 'teknisi') {
      whereClause += ' AND p.teknisi_id = $2';
      params.push(user.id);
    }

    const queryStr = getFullPengaduanQuery(whereClause, 'p.id DESC', true);
    const result = await db.query(queryStr, params);

    if (result.rows.length === 0) {
      throw new HttpError(404, 'Pengaduan tidak ditemukan');
    }

    return res.status(200).json(result.rows[0]);
  } catch (err) {
    next(err);
  }
}

export async function store(req, res, next) {
  const client = await db.getClient();
  try {
    const validated = storePengaduanSchema.parse(req.body);

    const devCheck = await client.query('SELECT id, status FROM perangkats WHERE id = $1', [validated.perangkat_id]);
    if (devCheck.rows.length === 0) {
      throw validationError({ perangkat_id: ['The selected perangkat id is invalid.'] });
    }

    // Application-level check
    const activeCheck = await client.query(
      `SELECT id FROM pengaduans
       WHERE user_id = $1 AND perangkat_id = $2 AND status IN ('Menunggu', 'Diproses')`,
      [req.user.id, validated.perangkat_id]
    );

    if (activeCheck.rows.length > 0) {
      throw new HttpError(
        422,
        'Anda sudah memiliki pengaduan aktif untuk perangkat ini yang sedang menunggu atau diproses.'
      );
    }

    await client.query('BEGIN');

    const insertResult = await client.query(
      `INSERT INTO pengaduans (user_id, perangkat_id, deskripsi, kategori, prioritas, foto, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'Menunggu', NOW(), NOW())
       RETURNING id, user_id, perangkat_id, deskripsi, kategori, prioritas, status, teknisi_id, catatan_teknisi, created_at, updated_at`,
      [
        req.user.id,
        validated.perangkat_id,
        validated.deskripsi,
        validated.kategori || null,
        validated.prioritas || null,
        validated.foto || null,
      ]
    );

    // Otomatis ubah status perangkat menjadi 'Rusak'
    await client.query('UPDATE perangkats SET status = $1, updated_at = NOW() WHERE id = $2', [
      'Rusak',
      validated.perangkat_id,
    ]);

    await client.query('COMMIT');

    const pengaduan = insertResult.rows[0];

    const devRes = await db.query('SELECT * FROM perangkats WHERE id = $1', [validated.perangkat_id]);
    pengaduan.perangkat = devRes.rows[0] || null;

    return res.status(201).json({
      message: 'Pengaduan berhasil dibuat',
      data: pengaduan,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    // Catch database unique constraint violation (code 23505) from partial unique index
    if (err.code === '23505') {
      return res.status(422).json({
        message: 'Anda sudah memiliki pengaduan aktif untuk perangkat ini yang sedang menunggu atau diproses.',
      });
    }
    next(err);
  } finally {
    client.release();
  }
}

export async function assignTeknisi(req, res, next) {
  try {
    const { id } = req.params;
    const validated = assignTeknisiSchema.parse(req.body);

    const checkTech = await db.query('SELECT id, role FROM users WHERE id = $1 AND role = $2', [
      validated.teknisi_id,
      'teknisi',
    ]);

    if (checkTech.rows.length === 0) {
      throw validationError({ teknisi_id: ['The selected teknisi id is invalid.'] });
    }

    const checkComplaint = await db.query('SELECT * FROM pengaduans WHERE id = $1', [id]);
    if (checkComplaint.rows.length === 0) {
      throw new HttpError(404, 'Pengaduan tidak ditemukan');
    }
    if (checkComplaint.rows[0].status === 'Selesai') {
      throw new HttpError(422, 'Pengaduan yang sudah Selesai tidak dapat ditugaskan ulang.');
    }

    await db.query(
      `UPDATE pengaduans
       SET teknisi_id = $1, status = 'Diproses', updated_at = NOW()
       WHERE id = $2`,
      [validated.teknisi_id, id]
    );

    const fullResult = await db.query(getFullPengaduanQuery('WHERE p.id = $1'), [id]);

    return res.status(200).json({
      message: 'Teknisi berhasil ditugaskan',
      data: fullResult.rows[0],
    });
  } catch (err) {
    next(err);
  }
}

export async function pemeriksaan(req, res, next) {
  try {
    const { id } = req.params;
    const validated = catatanSchema.parse(req.body);
    const user = req.user;

    let checkQuery = 'SELECT * FROM pengaduans WHERE id = $1';
    const params = [id];

    if (user.role !== 'admin') {
      checkQuery += ' AND teknisi_id = $2';
      params.push(user.id);
    }

    const checkRes = await db.query(checkQuery, params);
    if (checkRes.rows.length === 0) {
      throw new HttpError(404, 'Pengaduan tidak ditemukan');
    }
    if (checkRes.rows[0].status === 'Selesai') {
      throw new HttpError(422, 'Pengaduan yang sudah Selesai tidak dapat dibuka kembali melalui pemeriksaan.');
    }

    const currentNotes = checkRes.rows[0].catatan_teknisi || '';
    const newNotes = currentNotes.length > 0
      ? `${currentNotes}\n[Pemeriksaan]: ${validated.catatan_teknisi}`
      : `[Pemeriksaan]: ${validated.catatan_teknisi}`;

    const updateRes = await db.query(
      `UPDATE pengaduans
       SET catatan_teknisi = $1, status = 'Diproses', updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [newNotes, id]
    );

    return res.status(200).json({
      message: 'Catatan pemeriksaan berhasil disimpan',
      data: updateRes.rows[0],
    });
  } catch (err) {
    next(err);
  }
}

export async function catatPerbaikan(req, res, next) {
  try {
    const { id } = req.params;
    const validated = catatanSchema.parse(req.body);
    const user = req.user;

    let checkQuery = 'SELECT * FROM pengaduans WHERE id = $1';
    const params = [id];

    if (user.role !== 'admin') {
      checkQuery += ' AND teknisi_id = $2';
      params.push(user.id);
    }

    const checkRes = await db.query(checkQuery, params);
    if (checkRes.rows.length === 0) {
      throw new HttpError(404, 'Pengaduan tidak ditemukan');
    }
    if (checkRes.rows[0].status === 'Selesai') {
      throw new HttpError(422, 'Pengaduan yang Selesai tidak dapat ditambah catatan perbaikan.');
    }

    const currentNotes = checkRes.rows[0].catatan_teknisi || '';
    const newNotes = currentNotes.length > 0
      ? `${currentNotes}\n[Perbaikan]: ${validated.catatan_teknisi}`
      : `[Perbaikan]: ${validated.catatan_teknisi}`;

    const updateRes = await db.query(
      `UPDATE pengaduans
       SET catatan_teknisi = $1, updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [newNotes, id]
    );

    return res.status(200).json({
      message: 'Catatan perbaikan berhasil ditambahkan',
      data: updateRes.rows[0],
    });
  } catch (err) {
    next(err);
  }
}

export async function updateStatus(req, res, next) {
  const client = await db.getClient();
  try {
    const { id } = req.params;
    const validated = updateStatusSchema.parse(req.body);
    const user = req.user;

    let checkQuery = 'SELECT * FROM pengaduans WHERE id = $1';
    const params = [id];

    if (user.role !== 'admin') {
      checkQuery += ' AND teknisi_id = $2';
      params.push(user.id);
    }

    const checkRes = await client.query(checkQuery, params);
    if (checkRes.rows.length === 0) {
      throw new HttpError(404, 'Pengaduan tidak ditemukan');
    }

    const currentComplaint = checkRes.rows[0];
    const currentStatus = currentComplaint.status;
    const newStatus = validated.status;

    // Guardrail 1: Pengaduan Selesai hanya boleh diubah (status maupun catatan) oleh Admin
    if (currentStatus === 'Selesai' && user.role !== 'admin') {
      return res.status(422).json({
        message: 'Komplain yang sudah selesai tidak dapat diubah kembali kecuali oleh Admin.',
      });
    }

    // Guardrail 2: Larang loncat status dari Menunggu langsung ke Selesai.
    // Satu pengecualian: Admin boleh menutup laporan tidak valid, asal alasannya dicatat.
    if (currentStatus === 'Menunggu' && newStatus === 'Selesai') {
      if (user.role !== 'admin') {
        return res.status(422).json({
          message: 'Pengaduan tidak dapat langsung diselesaikan dari status Menunggu.',
        });
      }
      if (!validated.catatan_teknisi?.trim()) {
        throw validationError({
          catatan_teknisi: ['Catatan wajib diisi untuk menutup pengaduan yang belum diproses.'],
        });
      }
    }

    await client.query('BEGIN');

    let updateQuery = 'UPDATE pengaduans SET status = $1, updated_at = NOW()';
    const updateParams = [newStatus];

    if (validated.catatan_teknisi !== undefined && validated.catatan_teknisi !== null) {
      updateQuery = 'UPDATE pengaduans SET status = $1, catatan_teknisi = $2, updated_at = NOW()';
      updateParams.push(validated.catatan_teknisi);
      updateQuery += ` WHERE id = $3`;
      updateParams.push(id);
    } else {
      updateQuery += ` WHERE id = $2`;
      updateParams.push(id);
    }

    await client.query(updateQuery, updateParams);

    // Status perangkat: tiket aktif -> Rusak; tiket ditutup (Selesai) dan tidak ada
    // komplain aktif lain -> Maintenance bila ada jadwal 'Terjadwal', selain itu Bagus
    if (newStatus === 'Diproses' || newStatus === 'Menunggu') {
      await client.query('UPDATE perangkats SET status = $1, updated_at = NOW() WHERE id = $2', [
        'Rusak',
        currentComplaint.perangkat_id,
      ]);
    } else {
      await refreshDeviceStatus(client, currentComplaint.perangkat_id, id);
    }

    await client.query('COMMIT');

    const freshResult = await db.query(getFullPengaduanQuery('WHERE p.id = $1'), [id]);

    return res.status(200).json({
      message: 'Status pengaduan berhasil diperbarui',
      data: freshResult.rows[0],
    });
  } catch (err) {
    await client.query('ROLLBACK');
    // Reopening collides with the partial unique index on active complaints
    if (err.code === '23505') {
      return res.status(422).json({
        message: 'Pengaduan tidak dapat dibuka kembali: pelapor sudah memiliki pengaduan aktif untuk perangkat ini.',
      });
    }
    next(err);
  } finally {
    client.release();
  }
}

// Pelapor boleh membatalkan pengaduannya sendiri selama belum ditangani; barisnya dihapus
export async function batalkan(req, res, next) {
  const client = await db.getClient();
  try {
    const { id } = req.params;
    await client.query('BEGIN');

    const found = await client.query(
      'SELECT id, perangkat_id, status FROM pengaduans WHERE id = $1 AND user_id = $2 FOR UPDATE',
      [id, req.user.id]
    );
    if (found.rows.length === 0) {
      throw new HttpError(404, 'Pengaduan tidak ditemukan');
    }
    if (found.rows[0].status !== 'Menunggu') {
      throw new HttpError(422, 'Hanya pengaduan berstatus Menunggu yang dapat dibatalkan.');
    }

    await client.query('DELETE FROM pengaduans WHERE id = $1', [id]);
    await refreshDeviceStatus(client, found.rows[0].perangkat_id);

    await client.query('COMMIT');
    return res.status(200).json({ message: 'Pengaduan berhasil dibatalkan' });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
}
