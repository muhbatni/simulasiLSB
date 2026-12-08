import { PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('[Seed] Memulai seeding data awal PostgreSQL...');

  const defaultPassword = process.env.SEED_DEFAULT_PASSWORD || '123';
  const salt = await bcrypt.genSalt(10);
  const passwordHash = await bcrypt.hash(defaultPassword, salt);

  // 1. Seed Users
  const admin = await prisma.user.upsert({
    where: { username: 'admin' },
    update: {
      name: 'Administrator Prodi Sistem Informasi',
    },
    create: {
      id: 'usr-admin-1',
      username: 'admin',
      passwordHash,
      name: 'Administrator Prodi Sistem Informasi',
      role: Role.admin,
    },
  });

  const mahasiswa = await prisma.user.upsert({
    where: { username: '09020623041' },
    update: {},
    create: {
      id: 'usr-mhs-1',
      username: '09020623041',
      passwordHash,
      name: 'Muh. Batni Mukharroro',
      role: Role.mahasiswa,
    },
  });

  const himasi = await prisma.user.upsert({
    where: { username: 'himasi' },
    update: {},
    create: {
      id: 'usr-hima-1',
      username: 'himasi',
      passwordHash,
      name: 'Himpunan Mahasiswa Sistem Informasi (HIMAPROSIF) UINSA',
      role: Role.admin,
    },
  });

  console.log(`[Seed] Berhasil memastikan 3 akun pengguna: admin, himasi, 09020623041`);
  console.log('[Seed] Data Event/Sertifikat/Log dibiarkan kosong (clean slate).');
}

main()
  .catch((e) => {
    console.error('[Seed] Error saat seeding:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
