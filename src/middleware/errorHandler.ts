import type { ErrorRequestHandler } from 'express';

export const errorHandler: ErrorRequestHandler = (error, req, res, _next) => {
  console.error("Internal Server Error:", error);

  const rawMessage = error instanceof Error ? error.message : '';
  if (/permission was denied/i.test(rawMessage) && /UPDATE/i.test(rawMessage)) {
    res.status(403).json({
      error: 'DB_PERMISSION_DENIED',
      message: 'El usuario SQL del sistema no tiene permiso para guardar cambios en la orden de compra. Debe otorgarse permiso UPDATE en las tablas de OC.'
    });
    return;
  }

  res.status(500).json({
    error: 'INTERNAL_ERROR',
    message: rawMessage || 'Error interno'
  });
};
