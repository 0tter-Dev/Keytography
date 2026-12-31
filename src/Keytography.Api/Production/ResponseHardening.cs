namespace Keytography.Api.Production;

/// <summary>
/// Cabecalhos de seguranca em toda resposta e <c>Cache-Control: no-store</c> nas familias que carregam
/// tokens e senhas (<c>/auth</c>, <c>/vault</c>, <c>/passwords</c>). Vale em todos os ambientes.
/// Os cabecalhos sao postos em <c>OnStarting</c>, entao tambem saem na resposta de erro.
/// </summary>
public static class ResponseHardening
{
    private static readonly string[] SensitivePrefixes = ["/auth", "/vault", "/passwords"];

    public static IApplicationBuilder UseResponseHardening(this IApplicationBuilder app) =>
        app.Use((context, next) =>
        {
            context.Response.OnStarting(static state =>
            {
                var httpContext = (HttpContext)state;
                var headers = httpContext.Response.Headers;

                headers.XContentTypeOptions = "nosniff";
                headers["Referrer-Policy"] = "no-referrer";
                headers.ContentSecurityPolicy = "default-src 'none'; frame-ancestors 'none'";

                if (IsSensitive(httpContext.Request.Path))
                {
                    headers.CacheControl = "no-store";
                }

                return Task.CompletedTask;
            }, context);

            return next(context);
        });

    private static bool IsSensitive(PathString path) =>
        SensitivePrefixes.Any(prefix => path.StartsWithSegments(prefix, StringComparison.OrdinalIgnoreCase));
}
