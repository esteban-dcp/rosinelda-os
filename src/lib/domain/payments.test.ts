import { describe, expect, it } from 'vitest';
import { DomainError } from './errors';
import { canCloseSale, confirmTransfer, payCard, payCash, payTransfer } from './payments';

function code(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    return e instanceof DomainError ? e.code : `OTRO:${String(e)}`;
  }
  return undefined;
}

describe('payCash', () => {
  it('pago exacto: cambio 0', () => {
    expect(payCash(1150, 1150)).toEqual({ status: 'aprobado', changeCents: 0 });
  });
  it('calcula el cambio', () => {
    expect(payCash(1150, 2000)).toEqual({ status: 'aprobado', changeCents: 850 });
  });
  it('total 0 (100 % de descuento) es válido', () => {
    expect(payCash(0, 0)).toEqual({ status: 'aprobado', changeCents: 0 });
  });
  it('efectivo insuficiente por 1 centavo', () => {
    expect(code(() => payCash(1150, 1149))).toBe('EFECTIVO_INSUFICIENTE');
  });
  it('montos inválidos', () => {
    expect(code(() => payCash(1150, -1))).toBe('MONTO_INVALIDO');
    expect(code(() => payCash(1150, 10.5))).toBe('MONTO_INVALIDO');
    expect(code(() => payCash(-5, 100))).toBe('MONTO_INVALIDO');
    expect(code(() => payCash(10.5, 100))).toBe('MONTO_INVALIDO');
    expect(code(() => payCash(100, NaN))).toBe('MONTO_INVALIDO');
  });
});

describe('payCard', () => {
  it('aprueba por defecto', () => {
    expect(payCard(500, '4242')).toEqual({ status: 'aprobado' });
  });
  it('rechaza 0000 por defecto con razón', () => {
    expect(payCard(500, '0000')).toEqual({
      status: 'rechazado',
      reason: 'Tarjeta rechazada (regla de prueba)',
    });
  });
  it('lista de rechazo personalizada reemplaza la de por defecto', () => {
    expect(payCard(500, '1111', ['1111']).status).toBe('rechazado');
    expect(payCard(500, '0000', ['1111']).status).toBe('aprobado');
  });
  it('lista vacía: todo se aprueba', () => {
    expect(payCard(500, '0000', []).status).toBe('aprobado');
  });
  it.each(['', '123', '12345', 'abcd', '12 4', '4111111111111111', ' 1234', '12.4', '１２３４'])(
    'TARJETA_INVALIDA para %j',
    (last4) => {
      expect(code(() => payCard(500, last4))).toBe('TARJETA_INVALIDA');
    },
  );
  it('el mensaje de error nunca repite el número recibido', () => {
    const pan = '4111111111111111';
    try {
      payCard(500, pan);
      throw new Error('debió fallar');
    } catch (e) {
      expect((e as Error).message).not.toContain(pan);
      expect((e as Error).message).not.toContain('4111');
    }
  });
  it('total inválido', () => {
    expect(code(() => payCard(-1, '4242'))).toBe('MONTO_INVALIDO');
  });
});

describe('payTransfer / confirmTransfer', () => {
  it('queda pendiente con la referencia', () => {
    expect(payTransfer(500, 'TRX-12345')).toEqual({ status: 'pendiente', reference: 'TRX-12345' });
  });
  it('recorta espacios externos', () => {
    expect(payTransfer(500, '  ABCD1234  ').reference).toBe('ABCD1234');
  });
  it('acepta 4 y 40 caracteres', () => {
    expect(payTransfer(500, 'abcd').reference).toBe('abcd');
    expect(payTransfer(500, 'a'.repeat(40)).reference).toHaveLength(40);
  });
  it.each(['', '   ', 'abc', 'a'.repeat(41), 'ab cd', 'ab_cd', 'ab/cd', 'réf-1234'])(
    'REFERENCIA_INVALIDA para %j',
    (ref) => {
      expect(code(() => payTransfer(500, ref))).toBe('REFERENCIA_INVALIDA');
    },
  );
  it('total inválido', () => {
    expect(code(() => payTransfer(1.5, 'ABCD1234'))).toBe('MONTO_INVALIDO');
  });
  it('confirmTransfer aprueba con referencia válida', () => {
    expect(confirmTransfer('TRX-12345')).toEqual({ status: 'aprobado', reference: 'TRX-12345' });
  });
  it('confirmTransfer exige referencia válida', () => {
    expect(code(() => confirmTransfer('x'))).toBe('REFERENCIA_INVALIDA');
  });
});

describe('canCloseSale', () => {
  it('solo cierra con aprobado', () => {
    expect(canCloseSale('aprobado')).toBe(true);
    expect(canCloseSale('pendiente')).toBe(false);
    expect(canCloseSale('rechazado')).toBe(false);
  });
  it('flujo de transferencia: pendiente no cierra, confirmada sí', () => {
    const pending = payTransfer(500, 'TRX-12345');
    expect(canCloseSale(pending.status)).toBe(false);
    expect(canCloseSale(confirmTransfer(pending.reference).status)).toBe(true);
  });
});
