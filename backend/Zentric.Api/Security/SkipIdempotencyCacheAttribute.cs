using System;

namespace Zentric.Api.Security
{
    /// <summary>
    /// Marca un endpoint que aplica su propia idempotencia y no debe pasar por la caché genérica
    /// de respuestas de <see cref="IdempotencyMiddleware"/>.
    /// </summary>
    /// <remarks>
    /// El middleware reenvía la petición directamente al endpoint aunque traiga
    /// <c>Idempotency-Key</c>, de modo que las validaciones de comprador, pedido y operación del
    /// handler se ejecutan antes de cualquier respuesta almacenada. Un pago cacheado por clave
    /// sola podría reproducir el 200 de otro comprador o de otro pedido.
    /// </remarks>
    [AttributeUsage(AttributeTargets.Method | AttributeTargets.Class, AllowMultiple = false, Inherited = true)]
    public sealed class SkipIdempotencyCacheAttribute : Attribute
    {
    }
}
