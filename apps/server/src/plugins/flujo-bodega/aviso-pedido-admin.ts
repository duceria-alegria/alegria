import {
    EntityHydrator,
    Injector,
    OrderStateTransitionEvent,
    PaymentMethod,
    TransactionalConnection,
} from '@vendure/core';
import { EmailEventListener, orderConfirmationHandler } from '@vendure/email-plugin';
import { cargarDatosPedido, esPedidoNuevo } from './correo-pedido';

/** Código del método de pago que se cobra fuera de la tienda (lo crea la administración). */
const CODIGO_PAGO_ACORDADO = 'pago-acordado';
/** Cómo se muestra ese método en el aviso (su nombre en el catálogo no es descriptivo). */
const ETIQUETA_PAGO_ACORDADO = 'Pago por acordar';

/** La tienda marca la recolección con un método de envío `pickup` o `pickup-*` (ver `pickup.ts`). */
const PATRON_RECOGIDA = /^pickup(-|$)/;

/** La BD guarda UTC; en el aviso la fecha va en hora de México. */
const ZONA_MEXICO = 'America/Mexico_City';

/** Forma mínima de correo: algo, arroba, algo, punto, algo, sin espacios. */
const PATRON_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Separa los destinatarios de `ORDER_NOTIFY_EMAIL` (uno o varios correos separados por coma).
 * Tolera espacios, partes vacías y duplicados; ignora lo que no tenga forma de correo.
 */
export function parseDestinatarios(valor?: string): string[] {
    if (!valor) {
        return [];
    }
    const vistos = new Set<string>();
    const destinatarios: string[] = [];
    for (const parte of valor.split(',')) {
        const correo = parte.trim();
        if (!PATRON_CORREO.test(correo) || vistos.has(correo)) {
            continue;
        }
        vistos.add(correo);
        destinatarios.push(correo);
    }
    return destinatarios;
}

/**
 * Cómo se muestra un método de pago en el aviso: el pago acordado lleva etiqueta fija (su nombre
 * en el catálogo no es descriptivo); los demás usan su nombre, o el código si no se encontró.
 */
export function etiquetaMetodoPago(codigo: string, nombre?: string | null): string {
    if (codigo === CODIGO_PAGO_ACORDADO) {
        return ETIQUETA_PAGO_ACORDADO;
    }
    return nombre ?? codigo;
}

/** Fecha del pedido en hora de México, p. ej. `06/12/2026, 14:30`. */
export function formatearFechaMexico(fecha: Date): string {
    return new Intl.DateTimeFormat('es-MX', {
        timeZone: ZONA_MEXICO,
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
    }).format(fecha);
}

/** Nombre del método con el que se pagó el pedido, para mostrarlo en el aviso. */
async function nombreMetodoPago(
    event: OrderStateTransitionEvent,
    injector: Injector,
): Promise<string | undefined> {
    const pagos = event.order.payments ?? [];
    const pago = pagos.find(p => p.state === 'Authorized' || p.state === 'Settled') ?? pagos[0];
    const codigo = pago?.method;
    if (!codigo) {
        return undefined;
    }
    if (codigo === CODIGO_PAGO_ACORDADO) {
        return ETIQUETA_PAGO_ACORDADO;
    }
    const connection = injector.get(TransactionalConnection);
    const metodo = await connection
        .getRepository(event.ctx, PaymentMethod)
        .findOne({ where: { code: codigo }, relations: { translations: true } });
    // El nombre no es columna de payment_method: vive en sus traducciones.
    const nombre =
        metodo?.translations.find(t => t.languageCode === event.ctx.languageCode)?.name ??
        metodo?.translations[0]?.name;
    return etiquetaMetodoPago(codigo, nombre);
}

/**
 * Aviso de pedido nuevo para administración. Mismo disparador que la confirmación al cliente
 * (ver `esPedidoNuevo`), pero llega a los correos de `ORDER_NOTIFY_EMAIL` en vez de al cliente.
 * Sin la variable (o sin ningún correo válido) no envía nada.
 *
 * Es solo informativo: el EmailPlugin lo manda por la cola de correos, así que si falla no
 * afecta al pedido ni a la confirmación del cliente.
 */
export function avisoPedidoAdminHandler(valorEnv?: string) {
    const destinatarios = parseDestinatarios(valorEnv);
    const handler = new EmailEventListener('order-admin-notification')
        .on(OrderStateTransitionEvent)
        .filter(event => destinatarios.length > 0 && esPedidoNuevo(event))
        .loadData(async ({ event, injector }) => {
            const datos = await cargarDatosPedido({ event, injector });
            const entityHydrator = injector.get(EntityHydrator);
            await entityHydrator.hydrate(event.ctx, event.order, { relations: ['payments'] });
            const recogeEnTienda = datos.shippingLines.some(linea =>
                PATRON_RECOGIDA.test(linea.shippingMethod?.code ?? ''),
            );
            return {
                ...datos,
                recogeEnTienda,
                metodoPago: await nombreMetodoPago(event, injector),
                fechaPedido: formatearFechaMexico(
                    new Date(event.order.orderPlacedAt ?? event.order.createdAt),
                ),
            };
        })
        .setRecipient(() => destinatarios.join(', '))
        .setFrom('{{ fromAddress }}')
        .setSubject('Pedido nuevo #{{ order.code }} — {{ order.customer.firstName }} {{ order.customer.lastName }}')
        .setTemplateVars(event => ({
            order: event.order,
            shippingLines: event.data.shippingLines,
            recogeEnTienda: event.data.recogeEnTienda,
            metodoPago: event.data.metodoPago,
            fechaPedido: event.data.fechaPedido,
        }));

    // Reutiliza el evento de ejemplo del original para la vista previa de plantillas del plugin de correo.
    const eventoDeEjemplo = orderConfirmationHandler.mockEvent;
    if (eventoDeEjemplo) {
        handler.setMockEvent(eventoDeEjemplo);
    }
    return handler;
}
