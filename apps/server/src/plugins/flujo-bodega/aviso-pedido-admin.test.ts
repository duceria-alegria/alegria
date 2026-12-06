import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { etiquetaMetodoPago, formatearFechaMexico, parseDestinatarios } from './aviso-pedido-admin';

describe('parseDestinatarios', () => {
    it('un solo correo pasa igual', () => {
        assert.deepEqual(parseDestinatarios('admin@example.com'), ['admin@example.com']);
    });

    it('separa varios correos y quita espacios', () => {
        assert.deepEqual(parseDestinatarios('a@example.com,b@example.com'), [
            'a@example.com',
            'b@example.com',
        ]);
        assert.deepEqual(parseDestinatarios('  a@example.com ,  b@example.com  '), [
            'a@example.com',
            'b@example.com',
        ]);
    });

    it('tolera partes vacías', () => {
        assert.deepEqual(parseDestinatarios('a@example.com,, ,b@example.com,'), [
            'a@example.com',
            'b@example.com',
        ]);
        assert.deepEqual(parseDestinatarios(''), []);
        assert.deepEqual(parseDestinatarios('   '), []);
    });

    it('quita duplicados sin cambiar el orden', () => {
        assert.deepEqual(
            parseDestinatarios('b@example.com,a@example.com,b@example.com,a@example.com'),
            ['b@example.com', 'a@example.com'],
        );
    });

    it('ignora lo que no tiene forma de correo', () => {
        assert.deepEqual(
            parseDestinatarios('admin@example.com,sin-arroba,con espacios@dominio.com,@sin-local.com,sin-dominio@,a@b'),
            ['admin@example.com'],
        );
    });

    it('sin la variable no hay destinatarios', () => {
        assert.deepEqual(parseDestinatarios(undefined), []);
    });
});

describe('etiquetaMetodoPago', () => {
    it('el pago acordado lleva etiqueta fija, ignore el nombre del catálogo', () => {
        assert.equal(etiquetaMetodoPago('pago-acordado', 'Pedido (pago por acordar)'), 'Pago por acordar');
        assert.equal(etiquetaMetodoPago('pago-acordado'), 'Pago por acordar');
    });

    it('los demás usan su nombre, o el código si no se encontró', () => {
        assert.equal(etiquetaMetodoPago('transferencia-bancaria', 'Transferencia bancaria'), 'Transferencia bancaria');
        assert.equal(etiquetaMetodoPago('otro-metodo'), 'otro-metodo');
        assert.equal(etiquetaMetodoPago('otro-metodo', null), 'otro-metodo');
    });
});

describe('formatearFechaMexico', () => {
    it('muestra la fecha en hora de México (UTC-6, sin horario de verano)', () => {
        assert.equal(
            formatearFechaMexico(new Date('2026-01-15T18:30:00.000Z')),
            '15/01/2026, 12:30',
        );
    });

    it('cruza el día cuando en UTC ya es mañana', () => {
        assert.equal(
            formatearFechaMexico(new Date('2026-01-15T04:30:00.000Z')),
            '14/01/2026, 22:30',
        );
    });
});
