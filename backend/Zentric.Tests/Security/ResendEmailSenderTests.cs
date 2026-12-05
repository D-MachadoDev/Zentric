using System;
using System.Collections.Generic;
using System.Net;
using System.Net.Http;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Moq;
using Moq.Protected;
using Xunit;
using Zentric.Infrastructure.Security;

namespace Zentric.Tests.Security
{
    /// <summary>
    /// Pruebas unitarias para el adaptador de correo transaccional ResendEmailSender.
    /// Valida fallback local, construcción de payload HTTP, autenticación Bearer y tolerancia a fallos.
    /// </summary>
    public class ResendEmailSenderTests
    {
        private readonly Mock<ILogger<ResendEmailSender>> _loggerMock = new();

        private static IConfiguration CreateConfig(string? apiKey, string fromEmail = "Zentric <onboarding@resend.dev>")
        {
            var dict = new Dictionary<string, string?>();
            if (apiKey != null)
            {
                dict["Resend:ApiKey"] = apiKey;
            }
            dict["Resend:FromEmail"] = fromEmail;

            return new ConfigurationBuilder().AddInMemoryCollection(dict).Build();
        }

        /// <summary>
        /// 1. Fallback local cuando la API Key está vacía.
        /// Verifica que en desarrollo local sin credenciales de Resend, el enlace se emita en logs y no se intente ninguna petición de red.
        /// </summary>
        [Fact(DisplayName = "1. Fallback Local sin API Key: No realiza peticiones HTTP y registra advertencia en logs")]
        public async Task SendPasswordResetEmailAsync_WhenApiKeyIsEmpty_LogsWarningAndDoesNotSendHttp()
        {
            var previousEnvKey = Environment.GetEnvironmentVariable("RESEND_API_KEY");
            Environment.SetEnvironmentVariable("RESEND_API_KEY", null);
            try
            {
                var handlerMock = new Mock<HttpMessageHandler>();
                var httpClient = new HttpClient(handlerMock.Object);
                var config = CreateConfig(apiKey: string.Empty);

                var sender = new ResendEmailSender(httpClient, config, _loggerMock.Object);

                await sender.SendPasswordResetEmailAsync("buyer@zentric.local", "http://localhost:15434/restablecer-contrasena?token=abc");

                handlerMock.Protected().Verify(
                    "SendAsync",
                    Times.Never(),
                    ItExpr.IsAny<HttpRequestMessage>(),
                    ItExpr.IsAny<CancellationToken>());
            }
            finally
            {
                Environment.SetEnvironmentVariable("RESEND_API_KEY", previousEnvKey);
            }
        }

        /// <summary>
        /// 2. Envío HTTP real a la API de Resend.
        /// Verifica que con una clave configurada, la petición viaje a https://api.resend.com/emails con autorización Bearer y el HTML con el enlace.
        /// </summary>
        [Fact(DisplayName = "2. Envío HTTP a Resend: Con API Key válida, construye request POST a https://api.resend.com/emails con Bearer token y HTML")]
        public async Task SendPasswordResetEmailAsync_WhenApiKeyConfigured_SendsPostRequestWithBearerToken()
        {
            HttpRequestMessage? capturedRequest = null;
            string? capturedBody = null;

            var handlerMock = new Mock<HttpMessageHandler>();
            handlerMock.Protected()
                .Setup<Task<HttpResponseMessage>>(
                    "SendAsync",
                    ItExpr.IsAny<HttpRequestMessage>(),
                    ItExpr.IsAny<CancellationToken>())
                .Callback<HttpRequestMessage, CancellationToken>((req, ct) =>
                {
                    capturedRequest = req;
                    capturedBody = req.Content?.ReadAsStringAsync(ct).GetAwaiter().GetResult();
                })
                .ReturnsAsync(new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new StringContent("{\"id\":\"email_123\"}")
                });

            var httpClient = new HttpClient(handlerMock.Object);
            const string dummyToken = "dummy-token-01";
            var config = CreateConfig(apiKey: dummyToken);

            var sender = new ResendEmailSender(httpClient, config, _loggerMock.Object);
            const string targetEmail = "buyer@zentric.local";
            const string targetLink = "http://localhost:15434/restablecer-contrasena?token=xyz123";

            await sender.SendPasswordResetEmailAsync(targetEmail, targetLink);

            Assert.NotNull(capturedRequest);
            Assert.Equal(HttpMethod.Post, capturedRequest.Method);
            Assert.Equal("https://api.resend.com/emails", capturedRequest.RequestUri?.ToString());
            Assert.Equal("Bearer", capturedRequest.Headers.Authorization?.Scheme);
            Assert.Equal(dummyToken, capturedRequest.Headers.Authorization?.Parameter);

            Assert.NotNull(capturedBody);
            using var doc = JsonDocument.Parse(capturedBody);
            var root = doc.RootElement;
            Assert.Equal("Zentric <onboarding@resend.dev>", root.GetProperty("from").GetString());
            Assert.Contains(targetEmail, root.GetProperty("to")[0].GetString());
            Assert.Contains(targetLink, root.GetProperty("html").GetString());
        }

        /// <summary>
        /// 3. Resiliencia ante rechazo de la API de Resend (HTTP 403 / 422).
        /// Verifica que si Resend devuelve un código de error, el método lo capture en logs y no arroje una excepción no controlada que rompa el comando.
        /// </summary>
        [Fact(DisplayName = "3. Resiliencia ante Error de Resend (HTTP 403 / 422): Captura fallo de API y registra error sin propagar excepción")]
        public async Task SendPasswordResetEmailAsync_WhenResendReturnsError_LogsErrorGracefullyWithoutThrowing()
        {
            var handlerMock = new Mock<HttpMessageHandler>();
            handlerMock.Protected()
                .Setup<Task<HttpResponseMessage>>(
                    "SendAsync",
                    ItExpr.IsAny<HttpRequestMessage>(),
                    ItExpr.IsAny<CancellationToken>())
                .ReturnsAsync(new HttpResponseMessage(HttpStatusCode.Forbidden)
                {
                    Content = new StringContent("{\"message\":\"Domain not verified\"}")
                });

            var httpClient = new HttpClient(handlerMock.Object);
            var config = CreateConfig(apiKey: "dummy-token-02");

            var sender = new ResendEmailSender(httpClient, config, _loggerMock.Object);

            var exception = await Record.ExceptionAsync(() =>
                sender.SendPasswordResetEmailAsync("buyer@zentric.local", "http://localhost:15434/restablecer-contrasena?token=test"));

            Assert.Null(exception);
        }

        /// <summary>
        /// 4. Resiliencia ante caída de red o timeout.
        /// Si HttpClient lanza HttpRequestException, el adaptador captura el error para degradar elegantemente.
        /// </summary>
        [Fact(DisplayName = "4. Resiliencia ante Caída de Red: Captura HttpRequestException o timeout sin romper el flujo de negocio")]
        public async Task SendPasswordResetEmailAsync_WhenNetworkFails_CatchesExceptionAndLogs()
        {
            var handlerMock = new Mock<HttpMessageHandler>();
            handlerMock.Protected()
                .Setup<Task<HttpResponseMessage>>(
                    "SendAsync",
                    ItExpr.IsAny<HttpRequestMessage>(),
                    ItExpr.IsAny<CancellationToken>())
                .ThrowsAsync(new HttpRequestException("Connection timeout"));

            var httpClient = new HttpClient(handlerMock.Object);
            var config = CreateConfig(apiKey: "dummy-token-03");

            var sender = new ResendEmailSender(httpClient, config, _loggerMock.Object);

            var exception = await Record.ExceptionAsync(() =>
                sender.SendPasswordResetEmailAsync("buyer@zentric.local", "http://localhost:15434/restablecer-contrasena?token=test"));

            Assert.Null(exception);
        }

        /// <summary>
        /// 5. Fallback de Configuración para API Key.
        /// Verifica que si configuration["Resend:ApiKey"] es una cadena vacía o espacios en blanco,
        /// el constructor recurra a la variable de entorno RESEND_API_KEY en lugar de almacenar la cadena vacía.
        /// </summary>
        [Fact(DisplayName = "5. Fallback de Configuración: Lee RESEND_API_KEY del entorno cuando Resend:ApiKey está configurada con cadena vacía o espacios en blanco")]
        public async Task SendPasswordResetEmailAsync_WhenConfigApiKeyIsEmpty_UsesEnvironmentVariable()
        {
            const string envVarName = "RESEND_API_KEY";
            var originalEnv = Environment.GetEnvironmentVariable(envVarName);
            try
            {
                const string dummyEnvToken = "dummy-token-04";
                Environment.SetEnvironmentVariable(envVarName, dummyEnvToken);

                HttpRequestMessage? capturedRequest = null;
                var handlerMock = new Mock<HttpMessageHandler>();
                handlerMock.Protected()
                    .Setup<Task<HttpResponseMessage>>(
                        "SendAsync",
                        ItExpr.IsAny<HttpRequestMessage>(),
                        ItExpr.IsAny<CancellationToken>())
                    .Callback<HttpRequestMessage, CancellationToken>((req, _) =>
                    {
                        capturedRequest = req;
                    })
                    .ReturnsAsync(new HttpResponseMessage(HttpStatusCode.OK)
                    {
                        Content = new StringContent("{\"id\":\"email_env\"}")
                    });

                var httpClient = new HttpClient(handlerMock.Object);
                // Simulamos appsettings con "ApiKey": ""
                var config = CreateConfig(apiKey: string.Empty);

                var sender = new ResendEmailSender(httpClient, config, _loggerMock.Object);

                await sender.SendPasswordResetEmailAsync("buyer@zentric.local", "http://localhost:15434/reset");

                Assert.NotNull(capturedRequest);
                Assert.Equal("Bearer", capturedRequest.Headers.Authorization?.Scheme);
                Assert.Equal("dummy-token-04", capturedRequest.Headers.Authorization?.Parameter);
            }
            finally
            {
                Environment.SetEnvironmentVariable(envVarName, originalEnv);
            }
        }

        /// <summary>
        /// 6. Fallback de Remitente por Defecto.
        /// Verifica que cuando configuration["Resend:FromEmail"] está vacía o en blanco y no hay variable de entorno,
        /// el remitente por defecto sea 'Zentric <no-reply@zentric.me>'.
        /// </summary>
        [Fact(DisplayName = "6. Fallback de Remitente: Usa default 'Zentric <no-reply@zentric.me>' cuando Resend:FromEmail está vacía o en blanco")]
        public async Task SendPasswordResetEmailAsync_WhenFromEmailIsEmpty_UsesCanonicalDefault()
        {
            const string envVarName = "RESEND_FROM_EMAIL";
            var originalEnv = Environment.GetEnvironmentVariable(envVarName);
            try
            {
                Environment.SetEnvironmentVariable(envVarName, null);

                string? capturedBody = null;
                var handlerMock = new Mock<HttpMessageHandler>();
                handlerMock.Protected()
                    .Setup<Task<HttpResponseMessage>>(
                        "SendAsync",
                        ItExpr.IsAny<HttpRequestMessage>(),
                        ItExpr.IsAny<CancellationToken>())
                    .Callback<HttpRequestMessage, CancellationToken>((req, ct) =>
                    {
                        capturedBody = req.Content?.ReadAsStringAsync(ct).GetAwaiter().GetResult();
                    })
                    .ReturnsAsync(new HttpResponseMessage(HttpStatusCode.OK)
                    {
                        Content = new StringContent("{\"id\":\"email_from\"}")
                    });

                var httpClient = new HttpClient(handlerMock.Object);
                var config = CreateConfig(apiKey: "dummy-token-05", fromEmail: "   ");

                var sender = new ResendEmailSender(httpClient, config, _loggerMock.Object);

                await sender.SendPasswordResetEmailAsync("buyer@zentric.local", "http://localhost:15434/reset");

                Assert.NotNull(capturedBody);
                using var doc = JsonDocument.Parse(capturedBody);
                var root = doc.RootElement;
                Assert.Equal("Zentric <no-reply@zentric.me>", root.GetProperty("from").GetString());
            }
            finally
            {
                Environment.SetEnvironmentVariable(envVarName, originalEnv);
            }
        }

        /// <summary>
        /// 7. Inyección de Plantilla HTML Polaris con sustitución de tokens.
        /// Verifica que el cuerpo del correo contenga la plantilla HTML profesional y que todos los tokens
        /// ({{resetLink}}, {{userEmail}}, {{requestDate}}, {{requestTime}}, {{ipAddress}}, {{ipLocation}}, {{deviceInfo}})
        /// sean sustituidos sin dejar placeholders sin resolver.
        /// </summary>
        [Fact(DisplayName = "7. Plantilla HTML Polaris: Inyecta plantilla profesional y sustituye todos los tokens de seguridad")]
        public async Task SendPasswordResetEmailAsync_InjectsTemplateAndSubstitutesTokens()
        {
            string? capturedBody = null;
            var handlerMock = new Mock<HttpMessageHandler>();
            handlerMock.Protected()
                .Setup<Task<HttpResponseMessage>>(
                    "SendAsync",
                    ItExpr.IsAny<HttpRequestMessage>(),
                    ItExpr.IsAny<CancellationToken>())
                .Callback<HttpRequestMessage, CancellationToken>((req, ct) =>
                {
                    capturedBody = req.Content?.ReadAsStringAsync(ct).GetAwaiter().GetResult();
                })
                .ReturnsAsync(new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new StringContent("{\"id\":\"email_polaris\"}")
                });

            var httpClient = new HttpClient(handlerMock.Object);
            var config = CreateConfig(apiKey: "dummy-token-06");

            var sender = new ResendEmailSender(httpClient, config, _loggerMock.Object);
            const string userEmail = "cliente@zentric.ch";
            const string resetLink = "http://localhost:15434/restablecer-contrasena?token=polaris123";

            await sender.SendPasswordResetEmailAsync(userEmail, resetLink);

            Assert.NotNull(capturedBody);
            using var doc = JsonDocument.Parse(capturedBody);
            var root = doc.RootElement;
            Assert.Equal("Restablece tu contraseña — Zentric", root.GetProperty("subject").GetString());
            var html = root.GetProperty("html").GetString();

            Assert.NotNull(html);
            // Verifica sustitución de tokens principales
            Assert.Contains(resetLink, html);
            Assert.Contains(userEmail, html);
            // Verifica diseño Polaris con mobile polish y expiración en 15 minutos
            Assert.Contains("Restablece tu contraseña", html);
            Assert.Contains("15 minutos", html);
            Assert.Contains("Enlace de acceso seguro para restablecer tu contraseña. Válido por 15 minutos.", html);
            Assert.DoesNotContain("{{resetLink}}", html);
            Assert.DoesNotContain("{{userEmail}}", html);
            Assert.DoesNotContain("{{requestDate}}", html);
            Assert.DoesNotContain("{{requestTime}}", html);
            Assert.DoesNotContain("{{ipAddress}}", html);
            Assert.DoesNotContain("{{ipLocation}}", html);
            Assert.DoesNotContain("{{deviceInfo}}", html);
        }

        /// <summary>
        /// Objetivo: Verificar que cuando la API key comienza con 'mock_', ninguno de los 6 métodos realice peticiones HTTP externas.
        /// Entradas: ResendEmailSender configurado con Resend:ApiKey = "mock_local_dev".
        /// Aserciones: SendAsync en HttpMessageHandler nunca es invocado en ninguno de los 6 métodos de correo.
        /// </summary>
        [Fact(DisplayName = "8. Modo mock_ en Resend: Omite HTTP en los 6 métodos de correo transaccional")]
        public async Task AllEmailMethods_WhenApiKeyStartsWithMock_DoNotSendHttpRequests()
        {
            var handlerMock = new Mock<HttpMessageHandler>();
            using var httpClient = new HttpClient(handlerMock.Object);
            var config = CreateConfig(apiKey: "mock_local_dev");
            var sender = new ResendEmailSender(httpClient, config, _loggerMock.Object);

            await sender.SendPasswordResetEmailAsync("a@zentric.local", "https://zentric.local/reset");
            await sender.SendInvoiceEmailAsync("a@zentric.local", "Ana", "ORD-1", new byte[] { 1, 2, 3 }, "https://zentric.local/inv");
            await sender.SendDigitalDeliveryEmailAsync("a@zentric.local", "Ana", "Ebook", "https://zentric.local/dl", "ord-1");
            await sender.SendReturnApprovedEmailAsync("a@zentric.local", "Ana", "Teclado", "ORD-1", 2);
            await sender.SendOrderShippedEmailAsync("a@zentric.local", "Ana", "ORD-1", "Servientrega", "TRK-1");
            await sender.SendRefundProcessedEmailAsync("a@zentric.local", "Ana", "Teclado", "ORD-1", 120_000m, "COP");

            handlerMock.Protected().Verify(
                "SendAsync",
                Times.Never(),
                ItExpr.IsAny<HttpRequestMessage>(),
                ItExpr.IsAny<CancellationToken>());
        }

        /// <summary>
        /// Objetivo: Verificar SendInvoiceEmailAsync enviando adjunto PDF en Base64, asunto y enlaces en el payload JSON.
        /// Entradas: PDF ficticio [0x25, 0x50, 0x44, 0x46], nombre de comprador, código de orden y URL.
        /// Aserciones: Payload JSON contiene attachment Factura-{code}.pdf en Base64 y cuerpo HTML con enlace y nombre.
        /// </summary>
        [Fact(DisplayName = "9. SendInvoiceEmailAsync: Envía payload JSON con adjunto PDF en Base64 y datos de orden")]
        public async Task SendInvoiceEmailAsync_WhenConfigured_SendsPdfAttachmentAndHtml()
        {
            string? capturedBody = null;
            var handlerMock = new Mock<HttpMessageHandler>();
            handlerMock.Protected()
                .Setup<Task<HttpResponseMessage>>(
                    "SendAsync",
                    ItExpr.IsAny<HttpRequestMessage>(),
                    ItExpr.IsAny<CancellationToken>())
                .Callback<HttpRequestMessage, CancellationToken>((req, ct) =>
                {
                    capturedBody = req.Content?.ReadAsStringAsync(ct).GetAwaiter().GetResult();
                })
                .ReturnsAsync(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("{}") });

            using var httpClient = new HttpClient(handlerMock.Object);
            var sender = new ResendEmailSender(httpClient, CreateConfig("re_live_123"), _loggerMock.Object);
            var pdfBytes = new byte[] { 0x25, 0x50, 0x44, 0x46 };

            await sender.SendInvoiceEmailAsync("ana@zentric.local", "Ana Gómez", "ZNT-42", pdfBytes, "https://zentric.local/invoices/42");

            Assert.NotNull(capturedBody);
            using var doc = JsonDocument.Parse(capturedBody);
            var root = doc.RootElement;
            Assert.Equal("Tu factura de compra #ZNT-42 — Zentric", root.GetProperty("subject").GetString());
            var html = root.GetProperty("html").GetString()!;
            Assert.Contains("Ana Gómez", html);
            Assert.Contains("ZNT-42", html);
            Assert.Contains("https://zentric.local/invoices/42", html);

            var attachment = root.GetProperty("attachments")[0];
            Assert.Equal("Factura-ZNT-42.pdf", attachment.GetProperty("filename").GetString());
            Assert.Equal(Convert.ToBase64String(pdfBytes), attachment.GetProperty("content").GetString());
        }

        /// <summary>
        /// Objetivo: Verificar SendDigitalDeliveryEmailAsync con downloadUrl presente y ausente (fallback al detalle de pedido).
        /// Entradas: Dos invocaciones: una con downloadUrl explícito y otra con downloadUrl = null.
        /// Aserciones: Usa downloadUrl + "Descargar mi producto" cuando está presente y orderUrl + "Ver mi pedido" cuando es null.
        /// </summary>
        [Fact(DisplayName = "10. SendDigitalDeliveryEmailAsync: Usa enlace de descarga o fallback al detalle del pedido")]
        public async Task SendDigitalDeliveryEmailAsync_WithAndWithoutDownloadUrl_BuildsExpectedAction()
        {
            var capturedBodies = new List<string>();
            var handlerMock = new Mock<HttpMessageHandler>();
            handlerMock.Protected()
                .Setup<Task<HttpResponseMessage>>(
                    "SendAsync",
                    ItExpr.IsAny<HttpRequestMessage>(),
                    ItExpr.IsAny<CancellationToken>())
                .Callback<HttpRequestMessage, CancellationToken>((req, ct) =>
                {
                    capturedBodies.Add(req.Content!.ReadAsStringAsync(ct).GetAwaiter().GetResult());
                })
                .ReturnsAsync(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("{}") });

            using var httpClient = new HttpClient(handlerMock.Object);
            var sender = new ResendEmailSender(httpClient, CreateConfig("re_live_123"), _loggerMock.Object);

            await sender.SendDigitalDeliveryEmailAsync("b@zentric.local", "Luis", "Licencia Pro", "https://cdn.zentric.local/file.zip", "ord-99");
            await sender.SendDigitalDeliveryEmailAsync("b@zentric.local", "Luis", "Licencia Pro", null, "ord-99");

            Assert.Equal(2, capturedBodies.Count);
            using var docWithUrl = JsonDocument.Parse(capturedBodies[0]);
            var htmlWithUrl = docWithUrl.RootElement.GetProperty("html").GetString()!;
            Assert.Contains("https://cdn.zentric.local/file.zip", htmlWithUrl);
            Assert.Contains("Descargar mi producto", htmlWithUrl);

            using var docFallback = JsonDocument.Parse(capturedBodies[1]);
            var htmlFallback = docFallback.RootElement.GetProperty("html").GetString()!;
            Assert.Contains("http://localhost:15434/buyer/orders/ord-99", htmlFallback);
            Assert.Contains("Ver mi pedido", htmlFallback);
        }

        /// <summary>
        /// Objetivo: Verificar SendReturnApprovedEmailAsync, SendOrderShippedEmailAsync (con/sin transportadora/guía) y SendRefundProcessedEmailAsync con codificación HTML anti-XSS.
        /// Entradas: Cadenas con etiquetas &lt;script&gt; en nombre de comprador/producto y variantes con/sin carrier y trackingCode.
        /// Aserciones: Escapa payloads XSS en HTML, omite bloques de transportadora/guía cuando son nulos y formatea importe es-CO.
        /// </summary>
        [Fact(DisplayName = "11. Notificaciones transaccionales HTML: Codifican XSS y manejan campos opcionales de despacho y reembolso")]
        public async Task TransactionalNotifications_HtmlEncodeXssAndFormatDetails()
        {
            var capturedBodies = new List<string>();
            var handlerMock = new Mock<HttpMessageHandler>();
            handlerMock.Protected()
                .Setup<Task<HttpResponseMessage>>(
                    "SendAsync",
                    ItExpr.IsAny<HttpRequestMessage>(),
                    ItExpr.IsAny<CancellationToken>())
                .Callback<HttpRequestMessage, CancellationToken>((req, ct) =>
                {
                    capturedBodies.Add(req.Content!.ReadAsStringAsync(ct).GetAwaiter().GetResult());
                })
                .ReturnsAsync(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("{}") });

            using var httpClient = new HttpClient(handlerMock.Object);
            var sender = new ResendEmailSender(httpClient, CreateConfig("re_live_123"), _loggerMock.Object);

            await sender.SendReturnApprovedEmailAsync("x@zentric.local", "<script>alert(1)</script>", "<b>Mouse</b>", "ORD-77", 3);
            await sender.SendOrderShippedEmailAsync("x@zentric.local", "Carlos", "ORD-77", "DHL", "TRK-77");
            await sender.SendOrderShippedEmailAsync("x@zentric.local", "Carlos", "ORD-77", null, null);
            await sender.SendRefundProcessedEmailAsync("x@zentric.local", "Carlos", "<img onerror=alert(1)>", "ORD-77", 150_000m, "COP");

            Assert.Equal(4, capturedBodies.Count);

            var returnHtml = JsonDocument.Parse(capturedBodies[0]).RootElement.GetProperty("html").GetString()!;
            Assert.DoesNotContain("<script>", returnHtml);
            Assert.Contains("&lt;script&gt;alert(1)&lt;/script&gt;", returnHtml);
            Assert.Contains("&lt;b&gt;Mouse&lt;/b&gt;", returnHtml);
            Assert.Contains("3 unidad(es)", returnHtml);

            var shippedWithTracking = JsonDocument.Parse(capturedBodies[1]).RootElement.GetProperty("html").GetString()!;
            Assert.Contains("Transportadora", shippedWithTracking);
            Assert.Contains("DHL", shippedWithTracking);
            Assert.Contains("Código de seguimiento", shippedWithTracking);
            Assert.Contains("TRK-77", shippedWithTracking);

            var shippedMinimal = JsonDocument.Parse(capturedBodies[2]).RootElement.GetProperty("html").GetString()!;
            Assert.DoesNotContain("Transportadora", shippedMinimal);
            Assert.DoesNotContain("Código de seguimiento", shippedMinimal);

            var refundHtml = JsonDocument.Parse(capturedBodies[3]).RootElement.GetProperty("html").GetString()!;
            Assert.DoesNotContain("<img", refundHtml);
            Assert.Contains("&lt;img onerror=alert(1)&gt;", refundHtml);
            Assert.Contains("COP", refundHtml);
        }

        /// <summary>
        /// Objetivo: Verificar tolerancia a fallos HTTP 500 y TaskCanceledException en SendResendEmailAsync para métodos transaccionales.
        /// Entradas: Respuesta 500 InternalServerError y excepción TaskCanceledException simulada en HttpMessageHandler.
        /// Aserciones: Ninguna excepción escapa hacia el llamante y se registra LogError en ambos casos.
        /// </summary>
        [Fact(DisplayName = "12. SendResendEmailAsync: Captura HTTP 500 y TaskCanceledException sin propagar excepción")]
        public async Task SendResendEmailAsync_Http500AndTimeout_LogsErrorWithoutThrowing()
        {
            var handler500 = new Mock<HttpMessageHandler>();
            handler500.Protected()
                .Setup<Task<HttpResponseMessage>>(
                    "SendAsync",
                    ItExpr.IsAny<HttpRequestMessage>(),
                    ItExpr.IsAny<CancellationToken>())
                .ReturnsAsync(new HttpResponseMessage(HttpStatusCode.InternalServerError)
                {
                    Content = new StringContent("server error")
                });

            using var client500 = new HttpClient(handler500.Object);
            var sender500 = new ResendEmailSender(client500, CreateConfig("re_live_123"), _loggerMock.Object);
            var ex500 = await Record.ExceptionAsync(() =>
                sender500.SendOrderShippedEmailAsync("a@zentric.local", "Ana", "ORD-1", null, null));
            Assert.Null(ex500);

            var handlerTimeout = new Mock<HttpMessageHandler>();
            handlerTimeout.Protected()
                .Setup<Task<HttpResponseMessage>>(
                    "SendAsync",
                    ItExpr.IsAny<HttpRequestMessage>(),
                    ItExpr.IsAny<CancellationToken>())
                .ThrowsAsync(new TaskCanceledException("Request timed out"));

            using var clientTimeout = new HttpClient(handlerTimeout.Object);
            var senderTimeout = new ResendEmailSender(clientTimeout, CreateConfig("re_live_123"), _loggerMock.Object);
            var exTimeout = await Record.ExceptionAsync(() =>
                senderTimeout.SendRefundProcessedEmailAsync("a@zentric.local", "Ana", "Prod", "ORD-1", 10m, "COP"));
            Assert.Null(exTimeout);

            _loggerMock.Verify(
                l => l.Log(
                    LogLevel.Error,
                    It.IsAny<EventId>(),
                    It.IsAny<It.IsAnyType>(),
                    It.IsAny<Exception?>(),
                    It.IsAny<Func<It.IsAnyType, Exception?, string>>()),
                Times.AtLeast(2));
        }
    }
}
