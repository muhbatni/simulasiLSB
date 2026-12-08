import {
  Controller,
  Post,
  Get,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
  HttpException,
  HttpStatus,
  Req,
} from '@nestjs/common';
import { Request } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import { VerificationService } from './verification.service';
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
  ) {}

  /**
   * Endpoint Verifikasi Publik E-Sertifikat (Tanpa Login)
   */
  @Post('verify')
  @UseInterceptors(
    FileInterceptor('certificateImage', {
      limits: { fileSize: 50 * 1024 * 1024 }, // Mendukung hingga 50MB (A4 300 DPI)
    }),
  )
  async verifyCertificate(
    @UploadedFile() file: Express.Multer.File,
    @Req() req: Request,
  ) {
    if (!file) {
      throw new BadRequestException('Berkas citra e-sertifikat PNG harus diunggah');
    }

    const ipAddress = extractClientIp(req);
    this.checkRateLimit(ipAddress);

    return this.verificationService.verifyUploadedCertificate(file.buffer, ipAddress);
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
