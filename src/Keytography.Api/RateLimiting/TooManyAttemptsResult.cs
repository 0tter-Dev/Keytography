using System.Globalization;
using Microsoft.AspNetCore.Mvc;

namespace Keytography.Api.RateLimiting;

/// <summary>
/// <c>429</c> do limite de tentativas: <c>Retry-After</c> em segundos e um problema generico, igual para
/// conta existente e inexistente e sem dizer qual limite estourou.
/// </summary>
public sealed class TooManyAttemptsResult(TimeSpan retryAfter) : IResult
{
    public Task ExecuteAsync(HttpContext httpContext) => WriteAsync(httpContext, retryAfter);

    public static Task WriteAsync(HttpContext context, TimeSpan retryAfter)
    {
        var seconds = Math.Max(1, (int)Math.Ceiling(retryAfter.TotalSeconds));
        var response = context.Response;
        response.StatusCode = StatusCodes.Status429TooManyRequests;
        response.Headers.RetryAfter = seconds.ToString(CultureInfo.InvariantCulture);
        return response.WriteAsJsonAsync(
            new ProblemDetails { Status = StatusCodes.Status429TooManyRequests, Title = "Muitas tentativas. Tente novamente em alguns minutos." },
            options: null,
            contentType: "application/problem+json");
    }
}
