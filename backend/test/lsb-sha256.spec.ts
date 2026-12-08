import { HashCryptoService } from '../src/security/hash-crypto.service';
import { LsbSteganoService, CertificateMetadata } from '../src/security/lsb-stego.service';
import { VerificationService } from '../src/verification/verification.service';
import { VerificationController } from '../src/verification/verification.controller';
import { AuthService } from '../src/auth/auth.service';
import { EventsService } from '../src/events/events.service';
import sharp from 'sharp';

describe('Unit Test Modul Kriptografi & Steganografi LSB', () => {
  let hashService: HashCryptoService;
  let lsbService: LsbSteganoService;

  beforeAll(() => {
    hashService = new HashCryptoService();
    lsbService = new LsbSteganoService(hashService);
  });

  describe('1. HashCryptoService (SHA-256 & Avalanche Effect)', () => {
    it('harus menghasilkan intisari SHA-256 deterministik 64 digit heksadesimal lowercase', () => {
      const input = 'FST/2026/001#Ahmad Fulan#Peserta#Seminar Nasional SI#2026-10-16#UIN Sunan Ampel Surabaya';
      const hash1 = hashService.computeSha256(input);
      const hash2 = hashService.computeSha256(input);

      expect(hash1).toBeDefined();
      expect(hash1.length).toBe(64);
      expect(hash1).toMatch(/^[0-9a-f]{64}$/);
      expect(hash1).toBe(hash2);
    });

    it('harus mendeteksi avalanche effect saat 1 karakter teks diubah', () => {
      const orig = 'UINSA/2026/001#Ahmad Fauzi#Peserta#Seminar AI#2026-10-20#FST UINSA';
      const mod = 'UINSA/2026/001#Ahmed Fauzi#Peserta#Seminar AI#2026-10-20#FST UINSA';

      const avalanche = hashService.calculateAvalancheEffect(orig, mod);

      expect(avalanche.bitDifferences).toBeGreaterThan(0);
      expect(avalanche.avalanchePercentage).toBeGreaterThan(35); // Standar kriptografis > 35-50%
      expect(avalanche.originalHash).not.toBe(avalanche.modifiedHash);
    });
  });

  describe('2. Sanitasi Delimiter (#, @, %) dan Pencegahan Double-Unescape', () => {
    it('harus me-replace karakter # menjadi %23 dan @ menjadi %40 serta % menjadi %25', () => {
      const rawText = 'Sertifikat #01 @Event_UINSA 100% Asli';
      const escaped = lsbService.escapeField(rawText);

      expect(escaped).toBe('Sertifikat %2301 %40Event_UINSA 100%25 Asli');
      expect(escaped).not.toContain('#');
      expect(escaped).not.toContain('@');

      const unescaped = lsbService.unescapeField(escaped);
      expect(unescaped).toBe(rawText);
    });

    it('harus mencegah terjadinya double-unescape pada input seperti %2523', () => {
      // Input %2523 jika di-unescape tidak boleh langsung meloncat menjadi '#'
      const input = '%2523';
      const unescaped = lsbService.unescapeField(input);
      expect(unescaped).toBe('%23');
    });
  });

  describe('3. LsbSteganoService (Operasi Bitwise, Embedding, Ekstraksi UTF-8, dan Canvas Hash)', () => {
    let dummyPngBuffer: Buffer;

    beforeAll(async () => {
      // Buat citra PNG sintetis 100x100 RGB
      dummyPngBuffer = await sharp({
        create: {
          width: 100,
          height: 100,
          channels: 3,
          background: { r: 240, g: 240, b: 240 },
        },
      })
        .png({ compressionLevel: 9 })
        .toBuffer();
    });

    it('harus memvalidasi magic bytes PNG (89 50 4E 47 0D 0A 1A 0A)', () => {
      expect(lsbService.isPng(dummyPngBuffer)).toBe(true);

      const fakeJpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
      expect(lsbService.isPng(fakeJpg)).toBe(false);
    });

    it('harus berhasil melakukan round-trip embedding dan ekstraksi dengan integritas hash 100% cocok (Zero Bit Error)', async () => {
      const metadata: CertificateMetadata = {
        nomor: 'UINSA/FST/2026/001',
        nama: 'Muh. Batni Mukharroro',
        peran: 'Peserta Utama',
        kegiatan: 'Seminar Nasional Riset LSB & SHA-256',
        tanggal: '2026-10-25',
        lembaga: 'UIN Sunan Ampel Surabaya',
      };

      const embedRes = await lsbService.embedPayload(dummyPngBuffer, metadata);

      expect(embedRes.stegoBuffer).toBeDefined();
      expect(embedRes.mse).toBeLessThan(0.05);
      expect(embedRes.psnr).toBeGreaterThanOrEqual(45.0);
      expect(embedRes.canvasHash).toBeDefined();
      expect(embedRes.canvasHash.length).toBe(64);

      // Verifikasi ekstraksi
      const verifRes = await lsbService.extractAndVerify(embedRes.stegoBuffer);

      expect(verifRes.isValid).toBe(true);
      expect(verifRes.status).toBe('ASLI_TERVERIFIKASI');
      expect(verifRes.hashMatch).toBe(true);
      expect(verifRes.canvasHash).toBe(embedRes.canvasHash);
      expect(verifRes.metadata?.nama).toBe(metadata.nama);
      expect(verifRes.metadata?.nomor).toBe(metadata.nomor);
    });

    it('harus mendukung karakter multi-byte UTF-8 (aksen, tanda kutip, dash, gelar M.Kom, nama Arab, emoji) tanpa korupsi', async () => {
      const utf8Metadata: CertificateMetadata = {
        nomor: 'UINSA/UTF8/2026/001',
        nama: 'José Núñez, M.Kom “Juara 1” – عبد الله 🎓',
        peran: 'Peserta & Pemateri',
        kegiatan: 'Simposium Internasional Kripto & AI',
        tanggal: '2026-10-25',
        lembaga: 'FST UIN Sunan Ampel Surabaya',
      };

      const embedRes = await lsbService.embedPayload(dummyPngBuffer, utf8Metadata);
      expect(embedRes.stegoBuffer).toBeDefined();

      const verifRes = await lsbService.extractAndVerify(embedRes.stegoBuffer);
      expect(verifRes.isValid).toBe(true);
      expect(verifRes.status).toBe('ASLI_TERVERIFIKASI');
      expect(verifRes.hashMatch).toBe(true);
      expect(verifRes.metadata?.nama).toBe(utf8Metadata.nama);
    });

    it('harus menghasilkan Canvas Hash yang konsisten sebelum dan sesudah embedding', async () => {
      // Ratakan cover ke latar putih terlebih dahulu
      const coverFlattened = await sharp(dummyPngBuffer)
        .flatten({ background: { r: 255, g: 255, b: 255 } })
        .png({ compressionLevel: 9, palette: false })
        .toBuffer();

      const coverCanvasHash = await lsbService.computeCanvasHash(coverFlattened);

      const metadata: CertificateMetadata = {
        nomor: 'UINSA/CANVAS/001',
        nama: 'Test Canvas Hash',
        peran: 'Peserta',
        kegiatan: 'Uji Integritas Kanvas',
        tanggal: '2026-10-25',
        lembaga: 'FST UINSA',
      };

      const embedRes = await lsbService.embedPayload(coverFlattened, metadata);

      // Canvas hash stego harus sama dengan canvas hash cover karena LSB dinolkan
      expect(embedRes.canvasHash).toBe(coverCanvasHash);

      const verifRes = await lsbService.extractAndVerify(embedRes.stegoBuffer);
      expect(verifRes.canvasHash).toBe(coverCanvasHash);
    });

    it('harus mendeteksi perubahan visual kanvas melalui Canvas Hash meskipun di luar area payload', async () => {
      const metadata: CertificateMetadata = {
        nomor: 'UINSA/CANVAS/TAMPER/001',
        nama: 'Ahmad Fauzi',
        peran: 'Peserta',
        kegiatan: 'Workshop Keamanan',
        tanggal: '2026-10-25',
        lembaga: 'FST UINSA',
      };

      const embedRes = await lsbService.embedPayload(dummyPngBuffer, metadata);

      // Modifikasi piksel di koordinat (80, 80) yang jauh dari awal payload
      const tamperedCanvas = await lsbService.tamperPixel(embedRes.stegoBuffer, 80, 80, 10, {
        r: 255,
        g: 0,
        b: 0,
      });

      const tamperedCanvasHash = await lsbService.computeCanvasHash(tamperedCanvas);
      expect(tamperedCanvasHash).not.toBe(embedRes.canvasHash);
    });

    it('harus mendeteksi manipulasi jika piksel stego diubah (Tamper Detection)', async () => {
      const metadata: CertificateMetadata = {
        nomor: 'UINSA/TAMPER/001',
        nama: 'Budi Santoso',
        peran: 'Peserta',
        kegiatan: 'Workshop Siber',
        tanggal: '2026-10-25',
        lembaga: 'FST UINSA',
      };

      const embedRes = await lsbService.embedPayload(dummyPngBuffer, metadata);

      // Manipulasi piksel pada buffer stego (di area payload awal)
      const tampered = await lsbService.tamperPixel(embedRes.stegoBuffer, 0, 0, 10);

      const verifRes = await lsbService.extractAndVerify(tampered);

      expect(verifRes.isValid).toBe(false);
      expect(verifRes.status).toBe('MANIPULASI_TERDETEKSI');
    });

    it('harus mengembalikan status MANIPULASI_TERDETEKSI pada berkas non-PNG atau korup (hanya 2 output)', async () => {
      const jpegBuffer = await sharp(dummyPngBuffer).jpeg({ quality: 90 }).toBuffer();
      const nonPngRes = await lsbService.extractAndVerify(jpegBuffer);
      expect(nonPngRes.isValid).toBe(false);
      expect(nonPngRes.status).toBe('MANIPULASI_TERDETEKSI');

      const corruptPngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);
      const corruptRes = await lsbService.extractAndVerify(corruptPngHeader);
      expect(corruptRes.isValid).toBe(false);
      expect(corruptRes.status).toBe('MANIPULASI_TERDETEKSI');
    });

    it('harus menolak bila ukuran payload melebihi kapasitas citra (Capacity Overflow)', async () => {
      const tinyPng = await sharp({
        create: { width: 5, height: 5, channels: 3, background: { r: 255, g: 255, b: 255 } },
      })
        .png()
        .toBuffer();

      const metadata: CertificateMetadata = {
        nomor: 'OVERFLOW/001',
        nama: 'Penerima Dengan Nama Sangat Panjang Melebihi Total Kapasitas Citra',
        peran: 'Peserta',
        kegiatan: 'Kegiatan Panjang Sekali',
        tanggal: '2026-10-25',
        lembaga: 'UINSA',
      };

      await expect(lsbService.embedPayload(tinyPng, metadata)).rejects.toThrow(
        /Kapasitas citra tidak mencukupi/,
      );
    });
  });

  describe('4. VerificationService & Controller (Hanya 2 Output: ASLI_TERVERIFIKASI | MANIPULASI_TERDETEKSI)', () => {
    let coverPng: Buffer;

    beforeAll(async () => {
      coverPng = await sharp({
        create: {
          width: 120,
          height: 120,
          channels: 3,
          background: { r: 245, g: 245, b: 245 },
        },
      })
        .png({ compressionLevel: 9 })
        .toBuffer();
    });

    const createMockPrisma = (dbRecord: any) => {
      const createdLogs: any[] = [];
      return {
        createdLogs,
        certificate: {
          findUnique: jest.fn().mockResolvedValue(dbRecord),
          count: jest.fn().mockResolvedValue(1),
        },
        verificationLog: {
          create: jest.fn().mockImplementation(async ({ data }) => {
            createdLogs.push(data);
            return data;
          }),
          count: jest.fn().mockResolvedValue(1),
        },
        event: {
          count: jest.fn().mockResolvedValue(1),
        },
      };
    };

    it('mengembalikan ASLI_TERVERIFIKASI jika hash dan canvas cocok serta terdaftar resmi di DB', async () => {
      const embedRes = await lsbService.embedPayload(coverPng, {
        nomor: '041/HIMAPROSIF/XI/2026/001',
        nama: 'Raihan Maulana',
        peran: 'Peserta',
        kegiatan: 'Seminar Nasional AI',
        tanggal: '2026-10-25',
        lembaga: 'Program Studi Sistem Informasi',
      });

      const mockPrisma = createMockPrisma({
        id: 'cert-1',
        certificateNumber: '041/HIMAPROSIF/XI/2026/001',
        status: 'TERBIT',
        sha256Hash: embedRes.sha256Hash,
        canvasHash: embedRes.canvasHash,
      });

      const verifService = new VerificationService(mockPrisma as any, lsbService);
      const res = await verifService.verifyUploadedCertificate(embedRes.stegoBuffer, '127.0.0.1');

      expect(res.isValid).toBe(true);
      expect(res.status).toBe('ASLI_TERVERIFIKASI');
      expect(res.isOfficialDbRegistered).toBe(true);
      expect(mockPrisma.createdLogs[0].verificationStatus).toBe('ASLI_TERVERIFIKASI');
    });

    it('mengembalikan MANIPULASI_TERDETEKSI jika sertifikat tidak terdaftar di DB atau dicabut atau non-PNG', async () => {
      const embedRes = await lsbService.embedPayload(coverPng, {
        nomor: '041/HIMAPROSIF/XI/2026/999',
        nama: 'Sertifikat Palsu',
        peran: 'Peserta',
        kegiatan: 'Seminar Palsu',
        tanggal: '2026-10-25',
        lembaga: 'Pihak Luar',
      });

      // 1. Tidak terdaftar di DB
      const unregPrisma = createMockPrisma(null);
      const unregService = new VerificationService(unregPrisma as any, lsbService);
      const unregRes = await unregService.verifyUploadedCertificate(embedRes.stegoBuffer);
      expect(unregRes.isValid).toBe(false);
      expect(unregRes.status).toBe('MANIPULASI_TERDETEKSI');
      expect(unregPrisma.createdLogs[0].verificationStatus).toBe('MANIPULASI_TERDETEKSI');

      // 2. Dicabut (DICABUT)
      const revokedPrisma = createMockPrisma({
        id: 'cert-revoked',
        certificateNumber: '041/HIMAPROSIF/XI/2026/999',
        status: 'DICABUT',
        sha256Hash: embedRes.sha256Hash,
        canvasHash: embedRes.canvasHash,
      });
      const revokedService = new VerificationService(revokedPrisma as any, lsbService);
      const revokedRes = await revokedService.verifyUploadedCertificate(embedRes.stegoBuffer);
      expect(revokedRes.isValid).toBe(false);
      expect(revokedRes.status).toBe('MANIPULASI_TERDETEKSI');

      // 3. Unggah Non-PNG (JPEG) lewat VerificationController
      const jpegBuf = await sharp(embedRes.stegoBuffer).jpeg({ quality: 85 }).toBuffer();
      const ctrlPrisma = createMockPrisma(null);
      const ctrlService = new VerificationService(ctrlPrisma as any, lsbService);
      const controller = new VerificationController(ctrlService, lsbService);
      const ctrlRes = await controller.verifyCertificate(
        { buffer: jpegBuf } as any,
        { headers: {}, socket: { remoteAddress: '127.0.0.1' } } as any,
      );
      expect(ctrlRes.isValid).toBe(false);
      expect(ctrlRes.status).toBe('MANIPULASI_TERDETEKSI');
      expect(ctrlRes.storedHash).toBeUndefined();
      expect(ctrlRes.recomputedHash).toBeUndefined();
      expect(ctrlRes.canvasHash).toBeUndefined();
      expect(ctrlPrisma.createdLogs[0].verificationStatus).toBe('MANIPULASI_TERDETEKSI');
    });
  });

  describe('5. Auto-Provisioning Akun User Mahasiswa Saat Input Nama & NIM Penerima', () => {
    const createUserMockPrisma = () => {
      const users: any[] = [
        { id: 'usr-admin-1', username: 'admin', passwordHash: 'existing-admin-hash', name: 'Admin Prodi', role: 'admin' },
      ];
      const certificates: any[] = [];
      return {
        users,
        certificates,
        user: {
          findMany: jest.fn().mockImplementation(async () => users.map((u) => ({ username: u.username }))),
          findFirst: jest.fn().mockImplementation(async ({ where }: any) => {
            const target = where?.username?.equals?.toLowerCase();
            return users.find((u) => u.username.toLowerCase() === target) || null;
          }),
          create: jest.fn().mockImplementation(async ({ data }: any) => {
            const row = { id: `usr-${users.length + 1}`, ...data };
            users.push(row);
            return row;
          }),
        },
        event: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'evt-1',
            eventName: 'Seminar Nasional',
            certificatePrefix: '041/HIMAPROSIF/XI/2026/',
            _count: { certificates: 0 },
          }),
        },
        certificate: {
          count: jest.fn().mockImplementation(async () => certificates.length),
          findUnique: jest.fn().mockImplementation(async ({ where }: any) => {
            return certificates.find((c) => c.certificateNumber === where?.certificateNumber) || null;
          }),
          findMany: jest.fn().mockImplementation(async () => certificates.map((c) => ({ certificateNumber: c.certificateNumber }))),
          create: jest.fn().mockImplementation(async ({ data }: any) => {
            const c = { id: `cert-${certificates.length + 1}`, ...data };
            certificates.push(c);
            return c;
          }),
        },
        $transaction: jest.fn().mockImplementation(async (ops: any[]) => Promise.all(ops)),
      };
    };

    it('membuat akun mahasiswa baru saat Admin menambahkan penerima & bisa login untuk unduh sertifikat', async () => {
      const mockPrisma = createUserMockPrisma();
      const authService = new AuthService(mockPrisma as any);
      const eventsService = new EventsService(mockPrisma as any, authService);

      const added = await eventsService.addRecipient('evt-1', {
        recipientName: 'Siti Aisyah Nur',
        recipientIdentifier: '09020623028',
        recipientRole: 'Peserta',
      });

      expect(added.studentAccountCreated).toBe(true);
      const createdUser = mockPrisma.users.find((u) => u.username === '09020623028');
      expect(createdUser).toBeDefined();
      expect(createdUser.role).toBe('mahasiswa');
      expect(createdUser.name).toBe('Siti Aisyah Nur');

      // Buktikan user mahasiswa baru tersebut bisa langsung login dengan NIM & password default 123
      const loginRes = await authService.login('09020623028', '123', '127.0.0.1');
      expect(loginRes.accessToken).toBeDefined();
      expect(loginRes.user.username).toBe('09020623028');
      expect(loginRes.user.role).toBe('mahasiswa');
    });

    it('tidak menimpa akun existing (termasuk admin) dan menghindari duplikasi saat impor CSV massal', async () => {
      const mockPrisma = createUserMockPrisma();
      const authService = new AuthService(mockPrisma as any);
      const eventsService = new EventsService(mockPrisma as any, authService);

      const csv = [
        'nama,nim,peran',
        'Admin Nyamar,ADMIN,Peserta',
        'Ahmad Fauzi,09020623015,Peserta',
        'Ahmad Fauzi Duplikat,09020623015,Pemateri',
      ].join('\n');

      const res = await eventsService.processCsvImport('evt-1', csv, true);
      expect(res.validCount).toBe(3);
      expect(res.createdStudentAccounts).toBe(1);
      // Akun admin tetap utuh dengan role admin dan passwordHash asli
      const adminRow = mockPrisma.users.find((u) => u.username === 'admin');
      expect(adminRow.role).toBe('admin');
      expect(adminRow.passwordHash).toBe('existing-admin-hash');
      expect(mockPrisma.users.filter((u) => u.username === '09020623015').length).toBe(1);
    });
  });
});
