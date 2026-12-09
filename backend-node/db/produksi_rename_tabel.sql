-- Produksi (Supabase rpl-uts) memakai nama tabel tunggal, sedangkan kode dan schema.sql memakai jamak.
-- Skrip ini menyamakan nama tabel lalu menerapkan revisi_2026_12.sql di bawahnya.
-- Dijalankan sebagai satu batch (semua berhasil atau semua batal). Aman diulang.
ALTER TABLE IF EXISTS public.gedung RENAME TO gedungs;
ALTER TABLE IF EXISTS public.ruangan RENAME TO ruangans;
ALTER TABLE IF EXISTS public.perangkat RENAME TO perangkats;
ALTER TABLE IF EXISTS public.pengaduan RENAME TO pengaduans;
ALTER TABLE IF EXISTS public.maintenance RENAME TO maintenances;

-- Revisi setelah demo UAS (9 Des 2026). Non-destruktif, aman dijalankan ulang.
-- Belum dijalankan di Supabase: jalankan manual setelah backup.

-- 1. Kolom baru pada pengaduans
ALTER TABLE pengaduans ADD COLUMN IF NOT EXISTS kategori CHARACTER VARYING(100);
ALTER TABLE pengaduans ADD COLUMN IF NOT EXISTS prioritas CHARACTER VARYING(20);
ALTER TABLE pengaduans ADD COLUMN IF NOT EXISTS foto TEXT;

-- 2. Isi kolom dari awalan "[Kategori | Prioritas: X]" pada deskripsi (hanya baris yang masih kosong)
UPDATE pengaduans
SET kategori = btrim((regexp_match(deskripsi, '^\[([^|\]]+)\|'))[1])
WHERE kategori IS NULL AND deskripsi ~ '^\[[^|\]]+\|';

UPDATE pengaduans
SET prioritas = btrim((regexp_match(deskripsi, '^\[[^\]]*\|\s*Prioritas:\s*([^\]]+)\]'))[1])
WHERE prioritas IS NULL AND deskripsi ~ '^\[[^\]]*\|\s*Prioritas:\s*[^\]]+\]';

-- 3. Status Ditolak dihapus: tiket lama ditutup sebagai Selesai dengan catatan
UPDATE pengaduans
SET status = 'Selesai',
    catatan_teknisi = CASE
      WHEN catatan_teknisi IS NULL OR catatan_teknisi = '' THEN '[Ditutup]: laporan tidak valid'
      ELSE catatan_teknisi || E'\n[Ditutup]: laporan tidak valid'
    END,
    updated_at = NOW()
WHERE status = 'Ditolak';
