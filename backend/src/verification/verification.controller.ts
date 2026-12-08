import {
  Controller,
  Post,
  Get,
  Query,
  Res,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
  HttpException,
  HttpStatus,
  Req,
} from '@nestjs/common';
import * as path from 'path';
import { Response, Request } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import { VerificationService } from './verification.service';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { LsbSteganoService } from '../security/lsb-stego.service';
import { extractClientIp } from '../auth/auth.controller';

interface VerifRateLimit {
  count: number;
  firstRequestAt: number;
}

@Controller('api/verification')
export class VerificationController {
  // Rate limiting: 20 permintaan per menit per IP
  private rateLimits = new Map<string, VerifRateLimit>();

  constructor(
    private readonly verificationService: VerificationService,
    private readonly lsbService: LsbSteganoService,
  ) {}

  /**
   * Endpoint Verifikasi Publik E-Sertifikat (Tanpa Login)
   */
  @Post('verify')
  @UseInterceptors(
    FileInterceptor('certificateImage', {
      limits: { fileSize: 50 * 1024 * 1024 }, // Mendukung hingga 50MB (A4 300 DPI)
      fileFilter: (req, file, cb) => {
        const ext = path.extname(file?.originalname || '').toLowerCase();
        const mime = (file?.mimetype || '').toLowerCase();
        if (ext !== '.png' || (mime && mime !== 'image/png')) {
          return cb(
            new BadRequestException('Format berkas ditolak: hanya file PNG (.png) yang diizinkan.'),
            false,
          );
        }
        cb(null, true);
      },
    }),
  )
  async verifyCertificate(
    @UploadedFile() file: Express.Multer.File,
    @Req() req: Request,
  ) {
    if (!file) {
      throw new BadRequestException('Berkas citra e-sertifikat PNG harus diunggah');
    }

    if (file.originalname && !this.lsbService.isPng(file.buffer)) {
      throw new BadRequestException('Format berkas ditolak: isi berkas bukan PNG lossless yang valid.');
    }

    const ipAddress = extractClientIp(req);
    this.checkRateLimit(ipAddress);

    const result = await this.verificationService.verifyUploadedCertificate(file.buffer, ipAddress);
    const { storedHash: _sh, recomputedHash: _rh, canvasHash: _ch, ...publicResult } = result as any;
    return {
      ...publicResult,
      hasCanvasIntegrity: Boolean(_ch),
    };
  }

  // Log Verifikasi hanya boleh diakses oleh Admin
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @Get('logs')
  getLogs(
    @Query('status') status?: string,
    @Query('q') q?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('limit') limit?: number,
  ) {
    return this.verificationService.getLogs({ status, q, startDate, endDate, limit });
  }

  // Ekspor CSV Log Verifikasi
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @Get('logs/export-csv')
  async exportLogsCsv(@Res() res: Response) {
    const csv = await this.verificationService.exportLogsToCsv();
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="VerificationLogs-${Date.now()}.csv"`,
    );
    res.send(csv);
  }

  // Log Verifikasi hanya boleh diakses oleh Admin
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @Get('logs')
  getLogs(
    @Query('status') status?: string,
    @Query('q') q?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('limit') limit?: number,
  ) {
    return this.verificationService.getLogs({ status, q, startDate, endDate, limit });
  }

  // Ekspor CSV Log Verifikasi
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @Get('logs/export-csv')
  async exportLogsCsv(@Res() res: Response) {
    const csv = await this.verificationService.exportLogsToCsv();
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="VerificationLogs-${Date.now()}.csv"`,
    );
    res.send(csv);
  }

  @Get('stats')
  getStats() {
    return this.verificationService.getStats();
  }

  private checkRateLimit(ip: string) {
    const now = Date.now();
    const windowMs = 60 * 1000;
    const maxRequests = 20;

    const record = this.rateLimits.get(ip);
    if (!record) {
      this.rateLimits.set(ip, { count: 1, firstRequestAt: now });
      return;
    }

    if (now - record.firstRequestAt > windowMs) {
      this.rateLimits.set(ip, { count: 1, firstRequestAt: now });
      return;
    }

    if (record.count >= maxRequests) {
      const waitSeconds = Math.ceil((windowMs - (now - record.firstRequestAt)) / 1000);
      throw new HttpException(
        `Terlalu banyak permintaan verifikasi. Tunggu ${waitSeconds} detik sebelum mencoba lagi.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    record.count++;
  }
}
