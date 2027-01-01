using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Mvc;

namespace Keytography.Api.RateLimiting;

/// <summary>Teto de corpo de um endpoint (marca posta por <see cref="AuthRateLimitingExtensions.LimitAttempts"/>).</summary>
public sealed record RequestBodyLimitMetadata(long MaxBytes);

public static class RequestBodyLimit
{
    /// <summary>
    /// Recusa com <c>413</c> o corpo acima do teto do endpoint: o fluxo do corpo falha assim que a leitura passa do teto
    /// (com ou sem <c>Content-Length</c>) e o framework responde <c>413</c> a essa falha, sem corpo; este middleware
    /// completa a resposta com o mesmo <c>application/problem+json</c> do contrato. So age em endpoints marcados;
    /// o resto segue o limite padrao do servidor.
    /// </summary>
    public static IApplicationBuilder UseRequestBodyLimit(this IApplicationBuilder app) =>
        app.Use(async (context, next) =>
        {
            var limit = context.GetEndpoint()?.Metadata.GetMetadata<RequestBodyLimitMetadata>();
            if (limit is null)
            {
                await next(context);
                return;
            }

            // Em servidores que oferecem a feature (Kestrel), ela recusa antes de ler; o fluxo abaixo vale em qualquer servidor.
            var feature = context.Features.Get<IHttpMaxRequestBodySizeFeature>();
            if (feature is { IsReadOnly: false })
            {
                feature.MaxRequestBodySize = limit.MaxBytes;
            }

            context.Request.Body = new LimitedReadStream(context.Request.Body, limit.MaxBytes);
            await next(context);

            if (context.Response.StatusCode == StatusCodes.Status413PayloadTooLarge && !context.Response.HasStarted)
            {
                await context.Response.WriteAsJsonAsync(
                    new ProblemDetails { Status = StatusCodes.Status413PayloadTooLarge, Title = "Corpo da requisição grande demais." },
                    options: null,
                    contentType: "application/problem+json");
            }
        });

    private sealed class LimitedReadStream(Stream inner, long maxBytes) : Stream
    {
        private long _read;

        public override bool CanRead => true;
        public override bool CanSeek => false;
        public override bool CanWrite => false;
        public override long Length => throw new NotSupportedException();

        public override long Position
        {
            get => throw new NotSupportedException();
            set => throw new NotSupportedException();
        }

        public override int Read(byte[] buffer, int offset, int count) => Count(inner.Read(buffer, offset, count));

        public override async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default) =>
            Count(await inner.ReadAsync(buffer, cancellationToken));

        public override async Task<int> ReadAsync(byte[] buffer, int offset, int count, CancellationToken cancellationToken) =>
            Count(await inner.ReadAsync(buffer.AsMemory(offset, count), cancellationToken));

        public override void Flush()
        {
        }

        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();

        public override void SetLength(long value) => throw new NotSupportedException();

        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();

        private int Count(int read)
        {
            _read += read;
            if (_read > maxBytes)
            {
                throw new BadHttpRequestException("Corpo da requisição grande demais.", StatusCodes.Status413PayloadTooLarge);
            }

            return read;
        }
    }
}
