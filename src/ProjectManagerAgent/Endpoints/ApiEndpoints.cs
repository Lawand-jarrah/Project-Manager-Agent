using System.ClientModel;
using ProjectManagerAgent.Agent;
using ProjectManagerAgent.Models;
using ProjectManagerAgent.Services;

namespace ProjectManagerAgent.Endpoints;

public record ChatRequest(string? Message);
public record ChatResponse(string Reply, IReadOnlyList<ToolCallInfo> ToolCalls, IReadOnlyList<TaskItem> Tasks);
public record VoiceResponse(string Transcript, string Reply, string? Audio, IReadOnlyList<ToolCallInfo> ToolCalls, IReadOnlyList<TaskItem> Tasks);

public static class ApiEndpoints
{
    public const string SessionHeader = "X-Session-Id";
    private const long MaxAudioBytes = 25 * 1024 * 1024;
    private static readonly string[] AudioExtensions = [".webm", ".mp4", ".m4a", ".mp3", ".wav", ".ogg"];

    public static void MapApi(this WebApplication app)
    {
        var api = app.MapGroup("/api");

        api.MapPost("/session", (SessionStore sessions) => Results.Ok(new { sessionId = sessions.Create().Id }));

        api.MapGet("/tasks", (TaskStore store) => store.All());

        api.MapPost("/tasks/{id:int}/toggle", (int id, TaskStore store) =>
        {
            try
            {
                store.ToggleComplete(id);
                return Results.Ok(store.All());
            }
            catch (ArgumentException)
            {
                return Results.NotFound(new { error = "Task not found." });
            }
        });

        api.MapPost("/chat", async (ChatRequest request, HttpRequest http, SessionStore sessions, AgentService agent, TaskStore store, ILogger<Program> log, CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(request.Message))
            {
                return Results.BadRequest(new { error = "message is required." });
            }

            var session = sessions.Get(http.Headers[SessionHeader]);
            if (session == null)
            {
                return Results.NotFound(new { error = "Session not found." });
            }

            try
            {
                var result = await agent.RunAsync(session, request.Message, ct);
                return Results.Ok(new ChatResponse(result.Reply, result.ToolCalls, store.All()));
            }
            catch (Exception ex) when (IsServiceFailure(ex))
            {
                return ServiceFailure(ex, log);
            }
        });

        api.MapPost("/voice", async (HttpRequest http, SessionStore sessions, AgentService agent, SpeechService speech, TaskStore store, ILogger<Program> log, CancellationToken ct) =>
        {
            var session = sessions.Get(http.Headers[SessionHeader]);
            if (session == null)
            {
                return Results.NotFound(new { error = "Session not found." });
            }

            if (!http.HasFormContentType)
            {
                return Results.BadRequest(new { error = "Send the audio as multipart form data." });
            }

            var form = await http.ReadFormAsync(ct);
            var file = form.Files["audio"];
            if (file == null || file.Length == 0)
            {
                return Results.BadRequest(new { error = "No audio was received." });
            }
            if (file.Length > MaxAudioBytes)
            {
                return Results.Json(new { error = "The recording is too long." }, statusCode: StatusCodes.Status413PayloadTooLarge);
            }

            var extension = Path.GetExtension(file.FileName).ToLowerInvariant();
            if (!AudioExtensions.Contains(extension))
            {
                return Results.BadRequest(new { error = "Unsupported audio format." });
            }

            try
            {
                string transcript;
                await using (var stream = file.OpenReadStream())
                {
                    transcript = await speech.TranscribeAsync(stream, "speech" + extension, ct);
                }

                if (transcript.Length == 0)
                {
                    return Results.Ok(new VoiceResponse("", "I did not catch that. Please try again.", null, [], store.All()));
                }

                var result = await agent.RunAsync(session, transcript, ct);
                var audio = await speech.SynthesizeAsync(result.Reply, ct);

                return Results.Ok(new VoiceResponse(transcript, result.Reply, Convert.ToBase64String(audio), result.ToolCalls, store.All()));
            }
            catch (Exception ex) when (IsServiceFailure(ex))
            {
                return ServiceFailure(ex, log);
            }
        });
    }

    private static bool IsServiceFailure(Exception ex) => ex is ClientResultException or HttpRequestException;
    private static IResult ServiceFailure(Exception ex, ILogger log)
    {
        var status = (ex as ClientResultException)?.Status;
        log.LogError("The AI:API service call failed ({ExceptionType}, status {Status}).", ex.GetType().Name, status);
        var hint = status is 401 ? "Check OPENAI_API_KEY." : "";
        return Results.Json(new { error = $"The AI:API service failed.{hint}" }, statusCode: StatusCodes.Status502BadGateway);
    }
}