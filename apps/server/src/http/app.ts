// SPDX-License-Identifier: GPL-3.0-or-later
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import fs from 'node:fs';
import path from 'node:path';
import { ZodError } from 'zod';
import { isLang, translate, translateMessage, type Lang } from '@sport/shared';
import type { Actor, AppContext } from '../core/context.ts';
import { AppError } from '../core/errors.ts';
import { resolveSession } from '../app/auth.ts';
import { registerRoutes } from './routes.ts';

declare module 'fastify' {
  interface FastifyRequest {
    actor: Actor | null;
    csrf: string | null;
  }
}

export const SESSION_COOKIE = 'spsid';

export interface BuildOptions {
  logger?: boolean | { file: string };
  trustProxy?: string | boolean;
}

export function reqLang(req: FastifyRequest): Lang {
  const qv = (req.query as Record<string, unknown> | undefined)?.lang;
  if (isLang(qv)) return qv;
  const h = req.headers['x-lang'];
  return isLang(h) ? h : 'vi';
}

const LOCAL_HOSTS = ['127.0.0.1', 'localhost', '[::1]'];
const LAUNCHER_PREFIX = '/api/v1/launcher/';
const PUBLIC = new Set(['/api/v1/health', '/api/v1/setup', '/api/v1/setup/status', '/api/v1/auth/login']);

export async function buildApp(ctx: AppContext, opts: BuildOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: opts.logger
      ? typeof opts.logger === 'object'
        ? { level: 'info', file: opts.logger.file, redact: ['req.headers.cookie', 'req.headers["x-csrf-token"]', 'req.headers["x-launcher-token"]'] }
        : { level: 'info' }
      : false,
    bodyLimit: 10 * 1024 * 1024,
    genReqId: () => Math.random().toString(36).slice(2, 10),
    trustProxy: opts.trustProxy ?? false,
  });

  await app.register(cookie);
  app.decorateRequest('actor', null);
  app.decorateRequest('csrf', null);

  // Chống DNS rebinding: Host phải là localhost hoặc tên miền khai báo; Origin (nếu có) cùng host.
  const allowedHosts = new Set([...LOCAL_HOSTS, ...(ctx.opts.server?.allowedHosts ?? []).map((h) => h.toLowerCase())]);
  const lanMode = !ctx.opts.server && process.env.SP_ALLOW_LAN === '1';
  app.addHook('onRequest', async (req, reply) => {
    const host = (req.headers.host ?? '').toLowerCase();
    const hostname = host.replace(/:\d+$/, '');
    if (!lanMode && !allowedHosts.has(hostname)) {
      return reply.code(421).send({ code: 'BAD_HOST', message: translate(reqLang(req), 'Host không hợp lệ') });
    }
    const origin = req.headers.origin;
    if (origin && origin !== 'null') {
      try {
        if (new URL(origin).host.toLowerCase() !== host) return reply.code(403).send({ code: 'BAD_ORIGIN', message: translate(reqLang(req), 'Origin không hợp lệ') });
      } catch {
        return reply.code(403).send({ code: 'BAD_ORIGIN', message: translate(reqLang(req), 'Origin không hợp lệ') });
      }
    }
  });

  app.addHook('onSend', async (req, reply, payload) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'no-referrer');
    reply.header('X-Frame-Options', 'SAMEORIGIN');
    if (ctx.opts.server?.secureCookie) reply.header('Strict-Transport-Security', 'max-age=31536000');
    if (!req.url.startsWith('/api/')) {
      reply.header(
        'Content-Security-Policy',
        "default-src 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'",
      );
    } else {
      reply.header('Cache-Control', 'no-store');
    }
    return payload;
  });

  app.addHook('preHandler', async (req: FastifyRequest) => {
    const url = req.url.split('?')[0]!;
    if (!url.startsWith('/api/')) return;
    if (url.startsWith(LAUNCHER_PREFIX)) {
      const t = req.headers['x-launcher-token'];
      if (!ctx.opts.launcherToken || t !== ctx.opts.launcherToken) throw new AppError(401, 'UNAUTHORIZED', 'Launcher token không hợp lệ');
      return;
    }
    const s = resolveSession(ctx, req.cookies[SESSION_COOKIE]);
    if (s) {
      req.actor = { ...s.actor, ip: req.ip };
      req.csrf = s.csrf;
    }
    if (PUBLIC.has(url)) return;
    if (!s) throw new AppError(401, 'UNAUTHORIZED', 'Bạn chưa đăng nhập hoặc phiên đã hết hạn');
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers['x-csrf-token'] !== s.csrf) {
      throw new AppError(403, 'CSRF', 'Phiên làm việc không hợp lệ, vui lòng tải lại trang');
    }
  });

  app.setErrorHandler((err: any, req, reply) => {
    const lang = reqLang(req);
    const tm = (m: string) => translateMessage(lang, m);
    if (err instanceof AppError) return reply.code(err.status).send({ code: err.code, message: tm(err.message), details: err.details, requestId: req.id });
    if (err instanceof ZodError) {
      return reply.code(422).send({
        code: 'VALIDATION',
        message: translate(lang, 'Dữ liệu không hợp lệ') + ': ' + err.issues.map((i) => `${i.path.join('.') || 'body'}: ${tm(i.message)}`).join('; '),
        details: err.issues,
        requestId: req.id,
      });
    }
    if (err.statusCode && err.statusCode < 500) return reply.code(err.statusCode).send({ code: err.code ?? 'BAD_REQUEST', message: err.message, requestId: req.id });
    const msg = String(err?.message ?? '');
    if (/SQLITE_BUSY|database is locked/i.test(msg)) return reply.code(503).send({ code: 'DB_BUSY', message: 'Cơ sở dữ liệu đang bận, vui lòng thử lại', requestId: req.id });
    req.log.error(err);
    return reply.code(500).send({ code: 'INTERNAL', message: translate(lang, 'Lỗi hệ thống. Mã tra cứu: {id}', { id: req.id }), requestId: req.id });
  });

  await registerRoutes(app, ctx);

  const webDir = ctx.opts.webDir;
  if (webDir && fs.existsSync(path.join(webDir, 'index.html'))) {
    await app.register(fastifyStatic, { root: webDir, prefix: '/', wildcard: false, index: ['index.html'] });
    const indexHtml = fs.readFileSync(path.join(webDir, 'index.html'));
    app.setNotFoundHandler((req, reply) => {
      if (req.method === 'GET' && !req.url.startsWith('/api/') && !req.url.startsWith('/assets/')) return reply.type('text/html; charset=utf-8').send(indexHtml);
      return reply.code(404).send({ code: 'NOT_FOUND', message: translate(reqLang(req), 'Không tìm thấy') });
    });
  } else {
    app.setNotFoundHandler((req, reply) => reply.code(404).send({ code: 'NOT_FOUND', message: translate(reqLang(req), 'Không tìm thấy') }));
  }
  return app;
}
