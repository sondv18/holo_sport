// SPDX-License-Identifier: GPL-3.0-or-later

export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export const badRequest = (message: string, details?: unknown) => new AppError(422, 'VALIDATION', message, details);
export const notFound = (what = 'Bản ghi') => new AppError(404, 'NOT_FOUND', `${what} không tồn tại`);
export const conflict = (code: string, message: string, details?: unknown) => new AppError(409, code, message, details);
export const forbidden = (message = 'Bạn không có quyền thực hiện thao tác này') => new AppError(403, 'FORBIDDEN', message);
export const unauthorized = () => new AppError(401, 'UNAUTHORIZED', 'Bạn chưa đăng nhập hoặc phiên đã hết hạn');
