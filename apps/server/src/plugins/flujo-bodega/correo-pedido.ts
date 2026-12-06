import { EntityHydrator, Injector, OrderStateTransitionEvent } from '@vendure/core';
import { shippingLinesWithMethod, transformOrderLineAssetUrls } from '@vendure/email-plugin';

/**
 * El pedido se acaba de hacer: pasó de `ArrangingPayment` a `PaymentAuthorized` o `PaymentSettled`
 * y tiene cliente. Lo comparten la confirmación al cliente y el aviso de administración, así que
 * ambos salen una sola vez por pedido, con el mismo disparador.
 */
export function esPedidoNuevo(event: OrderStateTransitionEvent): boolean {
    return (
        event.fromState === 'ArrangingPayment' &&
        (event.toState === 'PaymentAuthorized' || event.toState === 'PaymentSettled') &&
        !!event.order.customer
    );
}

/**
 * Hidrata lo que necesitan los correos del pedido: imágenes de las líneas y métodos de envío.
 * Devuelve las líneas de envío con su método para usarlas como variables de la plantilla.
 */
export async function cargarDatosPedido({
    event,
    injector,
}: {
    event: OrderStateTransitionEvent;
    injector: Injector;
}) {
    const entityHydrator = injector.get(EntityHydrator);
    await entityHydrator.hydrate(event.ctx, event.order, {
        relations: ['lines.featuredAsset', 'shippingLines.shippingMethod'],
    });
    transformOrderLineAssetUrls(event.ctx, event.order, injector);
    const shippingLines = shippingLinesWithMethod(event.order);
    return { shippingLines };
}
